// Commandes et réassorts (ADR 0017), aux règles de la FAQ du service Data :
// - quantité au moins égale au minimum de la fiche ;
// - prix catalogue au kilo hors transport, remise de 5 % dès 500 kg et de
//   10 % dès 1 000 kg ;
// - délai = fabrication (fiche, en jours ouvrés) + 5 jours ouvrés de transport ;
// - une référence en développement n'est pas commandable.
// Chaque requête filtre par client (ADR 0011). Le front n'envoie jamais de
// prix : tout est recalculé ici.
import { Router, type Response } from 'express';
import type { Universe } from './catalogue.js';
import { db } from './db.js';
import { clientOf } from './session.js';

const TRANSPORT_DAYS = 5;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type ProductRow = {
  id: string;
  reference: string;
  name: string;
  universe: Universe;
  status: string;
  markets: string[];
  price_eur_kg: string | null;
  moq_kg: string | null;
  lead_time_days: number | null;
};

export const discountFor = (quantityKg: number) =>
  quantityKg >= 1000 ? 10 : quantityKg >= 500 ? 5 : 0;

// Ajoute des jours ouvrés (du lundi au vendredi) à une date
export function addWorkingDays(from: Date, days: number): Date {
  const date = new Date(from);
  let left = days;
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) left--;
  }
  return date;
}

type OrderInput = {
  productId: string;
  quantityKg: number;
  market: string;
  projectId?: string;
};

function parseOrder(body: unknown): OrderInput | string {
  const { productId, quantityKg, market, projectId } = (body ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof productId !== 'string') return 'Référence manquante';
  if (typeof quantityKg !== 'number' || !(quantityKg > 0)) {
    return 'Quantité attendue : un nombre de kilos supérieur à 0';
  }
  if (typeof market !== 'string' || !market)
    return 'Pays de livraison manquant';
  if (
    projectId !== undefined &&
    (typeof projectId !== 'string' || !UUID.test(projectId))
  ) {
    return 'Projet inconnu';
  }
  return {
    productId,
    quantityKg: Math.round(quantityKg * 100) / 100,
    market,
    projectId: projectId as string | undefined,
  };
}

type Checked =
  | { ok: true; product: ProductRow; quote: ReturnType<typeof quoteFor> }
  | { ok: false; status: 400 | 404; error: string };

function quoteFor(product: ProductRow, input: OrderInput, today = new Date()) {
  const unitPrice = Number(product.price_eur_kg);
  const discountPct = discountFor(input.quantityKg);
  const amount =
    Math.round(input.quantityKg * unitPrice * (100 - discountPct)) / 100;
  const delivery = addWorkingDays(
    today,
    (product.lead_time_days ?? 0) + TRANSPORT_DAYS,
  );
  return {
    productId: product.id,
    quantityKg: input.quantityKg,
    unitPriceEurKg: unitPrice,
    discountPct,
    amountEur: amount,
    moqKg: Number(product.moq_kg ?? 0),
    estimatedDelivery: delivery.toISOString().slice(0, 10),
  };
}

// Les règles de l'ADR 0017, avec le message à afficher au client
async function check(clientId: string, input: OrderInput): Promise<Checked> {
  const { rows } = await db.query<ProductRow>(
    `SELECT id, reference, name, universe, status, markets, price_eur_kg,
            moq_kg, lead_time_days
     FROM products WHERE id = $1`,
    [input.productId],
  );
  const product = rows[0];
  if (!product) return { ok: false, status: 404, error: 'Référence inconnue' };
  if (product.status === 'development') {
    return {
      ok: false,
      status: 400,
      error:
        'Référence en développement : seuls des échantillons sont possibles pour le moment',
    };
  }

  if (input.projectId) {
    const project = await db.query(
      `SELECT status, selected_product_id FROM projects
       WHERE id = $1 AND client_id = $2`,
      [input.projectId, clientId],
    );
    if (!project.rows[0]) {
      return { ok: false, status: 404, error: 'Projet inconnu pour ce client' };
    }
    if (project.rows[0].status !== 'validated') {
      return {
        ok: false,
        status: 400,
        error: 'Validez une version de l’échantillon avant de commander',
      };
    }
    if (project.rows[0].selected_product_id !== product.id) {
      return {
        ok: false,
        status: 400,
        error: 'Cette référence n’est pas celle du projet',
      };
    }
  } else if (product.status !== 'approved') {
    // Hors projet : une référence disponible, ou déjà commandée (réassort)
    const previous = await db.query(
      'SELECT 1 FROM orders WHERE client_id = $1 AND product_id = $2 LIMIT 1',
      [clientId, product.id],
    );
    if (previous.rows.length === 0) {
      return {
        ok: false,
        status: 400,
        error:
          'Cette référence se commande à partir d’un projet validé avec un expert',
      };
    }
  }

  if (product.price_eur_kg === null) {
    return {
      ok: false,
      status: 400,
      error: 'Prix non disponible : un conseiller vous envoie un devis',
    };
  }
  if (!product.markets.includes(input.market)) {
    return {
      ok: false,
      status: 400,
      error: `Référence non autorisée pour une livraison en ${input.market} (marchés : ${product.markets.join(', ')})`,
    };
  }
  const moq = Number(product.moq_kg ?? 0);
  if (input.quantityKg < moq) {
    return {
      ok: false,
      status: 400,
      error: `Commande minimale : ${moq} kg`,
    };
  }
  return { ok: true, product, quote: quoteFor(product, input) };
}

const ORDER_COLUMNS = `o.id, o.product_id, o.project_id, o.quantity_kg,
  o.unit_price_eur_kg, o.discount_pct, o.amount_eur, o.market, o.status,
  o.ordered_at, o.estimated_delivery::text AS estimated_delivery,
  p.reference, p.name, p.universe, p.moq_kg,
  (p.status = 'approved' OR (p.status = 'restricted' AND o.market = ANY (p.markets))) AS reorderable`;

type OrderRow = {
  id: string;
  product_id: string;
  project_id: string | null;
  quantity_kg: string;
  unit_price_eur_kg: string;
  discount_pct: number;
  amount_eur: string;
  market: string;
  status: string;
  ordered_at: Date;
  estimated_delivery: string | null;
  reference: string;
  name: string;
  universe: Universe;
  moq_kg: string | null;
  reorderable: boolean;
};

const toOrder = (row: OrderRow) => ({
  id: row.id,
  product: {
    id: row.product_id,
    reference: row.reference,
    name: row.name,
    universe: row.universe,
  },
  productId: row.product_id,
  quantityKg: Number(row.quantity_kg),
  unitPriceEurKg: Number(row.unit_price_eur_kg),
  discountPct: row.discount_pct,
  amountEur: Number(row.amount_eur),
  moqKg: Number(row.moq_kg ?? 0),
  market: row.market,
  ...(row.project_id && { projectId: row.project_id }),
  status: row.status,
  orderedAt: row.ordered_at.toISOString(),
  ...(row.estimated_delivery && { estimatedDelivery: row.estimated_delivery }),
  reorderable: row.reorderable,
});

const fail = (res: Response, status: number, error: string) =>
  res.status(status).json({ error });

export const orders = Router();

orders.get('/', async (_req, res) => {
  const { rows } = await db.query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM orders o JOIN products p ON p.id = o.product_id
     WHERE o.client_id = $1 ORDER BY o.ordered_at DESC`,
    [clientOf(res).id],
  );
  res.json(rows.map(toOrder));
});

orders.post('/quote', async (req, res) => {
  const input = parseOrder(req.body);
  if (typeof input === 'string') return fail(res, 400, input);
  const checked = await check(clientOf(res).id, input);
  if (!checked.ok) return fail(res, checked.status, checked.error);
  res.json(checked.quote);
});

orders.post('/', async (req, res) => {
  const clientId = clientOf(res).id;
  const input = parseOrder(req.body);
  if (typeof input === 'string') return fail(res, 400, input);
  const checked = await check(clientId, input);
  if (!checked.ok) return fail(res, checked.status, checked.error);
  const { quote } = checked;
  const { rows } = await db.query<OrderRow>(
    `WITH created AS (
       INSERT INTO orders
         (id, client_id, product_id, project_id, quantity_kg,
          unit_price_eur_kg, discount_pct, amount_eur, market,
          estimated_delivery)
       VALUES (
         'CMD-' || to_char(now(), 'YYYY') || '-' ||
           lpad(nextval('order_number')::text, 4, '0'),
         $1, $2, $3, $4, $5, $6, $7, $8, $9
       )
       RETURNING *
     ), ordered_project AS (
       UPDATE projects SET status = 'ordered', updated_at = now()
       WHERE id = $3 AND client_id = $1 AND status = 'validated'
     )
     SELECT ${ORDER_COLUMNS} FROM created o JOIN products p ON p.id = o.product_id`,
    [
      clientId,
      quote.productId,
      input.projectId ?? null,
      quote.quantityKg,
      quote.unitPriceEurKg,
      quote.discountPct,
      quote.amountEur,
      input.market,
      quote.estimatedDelivery,
    ],
  );
  res.status(201).json(toOrder(rows[0]));
});
