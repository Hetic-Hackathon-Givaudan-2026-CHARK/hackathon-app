// Génère db/init/002-seed.sql à partir des CSV de l'équipe Data (ADR 0008) :
// mêmes identifiants CL-…, PR-… des deux côtés.
//
//   git clone https://github.com/Hetic-Hackathon-Givaudan-2026-CHARK/equipe10 .scratch/equipe10
//   npm run db:generate-seed -w api [-- chemin/vers/data/raw]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  defaultProposition,
  type Product,
  type ProductStatus,
  STATUS_LABELS,
  type Universe,
} from '../src/catalogue.js';

const root = resolve(import.meta.dirname, '../..');
const csvDir = resolve(root, process.argv[2] ?? '.scratch/equipe10/data/raw');

// Lecteur CSV minimal : virgules, guillemets doubles, pas de saut de ligne
// dans un champ (suffisant pour les fichiers de l'équipe Data)
function readCsv(name: string): Record<string, string>[] {
  const lines = readFileSync(resolve(csvDir, name), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  const rows = lines.map((line) => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted && char === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === ',' && !quoted) {
        cells.push(cell);
        cell = '';
      } else {
        cell += char;
      }
    }
    cells.push(cell);
    return cells;
  });
  const [header, ...body] = rows;
  return body.map((cells) =>
    Object.fromEntries(header.map((key, i) => [key, cells[i] ?? ''])),
  );
}

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
// Une liste vide doit être typée : ARRAY[] seul est refusé par PostgreSQL
const array = (values: string[]) =>
  values.length === 0
    ? `'{}'::text[]`
    : `ARRAY[${values.map(text).join(', ')}]`;
const json = (value: unknown) => `${text(JSON.stringify(value))}::jsonb`;

// --- Clients : les comptes de démo sont ajoutés ici (ADR 0011) ---
const DEMO_ACCOUNTS: Record<string, { account: string; name: string }> = {
  'CL-002': { account: 'lea', name: 'Léa' },
  'CL-001': { account: 'marc', name: 'Marc' },
};

const clients = readCsv('clients.csv').map((row) => {
  const demo = DEMO_ACCOUNTS[row.client_id];
  return `  (${[
    text(row.client_id),
    text(row.company_name),
    text(row.segment),
    text(row.country),
    text(row.industry),
    text(row.language),
    text(row.account_level),
    demo ? text(demo.account) : 'NULL',
    demo ? text(demo.name) : 'NULL',
  ].join(', ')})`;
});

// --- Produits : `domain` (Arôme, Fragrance) devient `universe`, le statut
// du catalogue (« restreint (revue réglementaire en cours…) ») devient un code
// et une précision, les badges viennent du statut et des certifications ---
const UNIVERSES: Record<string, Universe> = {
  arôme: 'flavor',
  fragrance: 'fragrance',
};

const STATUSES: [RegExp, ProductStatus][] = [
  [/^disponible/i, 'approved'],
  [/^restreint/i, 'restricted'],
  [/^en développement/i, 'development'],
];

const list = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '' && item.toLowerCase() !== 'aucune');

const number = (value: string) =>
  value.trim() === '' ? 'NULL' : String(Number(value.replace(',', '.')));

const catalogue = readCsv('products.csv').map((row) => {
  const universe = UNIVERSES[row.domain.trim().toLowerCase()];
  if (!universe) {
    throw new Error(`Univers inconnu pour ${row.product_id} : ${row.domain}`);
  }
  const match = STATUSES.find(([pattern]) => pattern.test(row.status));
  if (!match) {
    throw new Error(`Statut inconnu pour ${row.product_id} : ${row.status}`);
  }
  const status = match[1];
  // « restreint (vente limitée à la France…) » : la parenthèse précise le statut
  const statusNote = row.status.match(/\((.*)\)\s*$/)?.[1] ?? null;
  const certifications = list(row.certifications);
  const product: Product = {
    id: row.product_id,
    reference: row.reference,
    name: row.name,
    universe,
    family: row.family,
    profile: row.profile,
    application: row.applications,
    badges: [STATUS_LABELS[status], ...certifications],
    status,
  };
  return { product, row, certifications, statusNote };
});

const products = catalogue.map(
  ({ product, row, certifications, statusNote }) =>
    `  (${[
      text(product.id),
      text(product.reference),
      text(product.name),
      text(product.universe),
      text(product.family),
      text(product.profile),
      text(product.application),
      text(row.intensity),
      text(row.naturalness),
      array(certifications),
      text(row.allergens),
      text(row.stability),
      text(row.dosage),
      number(row.price_eur_kg),
      number(row.moq_kg),
      number(row.lead_time_days),
      array(list(row.markets)),
      text(product.status!),
      statusNote ? text(statusNote) : 'NULL',
      array(product.badges),
    ].join(', ')})`,
);

// --- Projets de démo : des noms différents par compte, dont des brouillons.
// Ils reprennent les projets du jeu de données Data quand il y en a un
// (PJ-001 pour NutriPeak, PJ-004 pour Maison Éclat) ---
type DemoProject = {
  id: string;
  clientId: string;
  name: string;
  universe: Universe;
  brief: string;
  // [référence, % de match, « Pourquoi cette référence ? »]
  propositions: [string, number, string][];
  selected?: string;
  adjustments?: Record<string, string>;
  // Les 4 réponses de l'écran 3 (ADR 0016), dès que le brief est validé
  qualification?: Record<string, string>;
  sampleTerms?: 'free' | 'paid';
  // Versions d'échantillon déjà notées [note, commentaire, décision] ; la
  // version en cours, sans avis, est ajoutée dès qu'un échantillon est commandé
  versions?: [number, string, 'validate' | 'modify'][];
  status: string;
  deliveryInDays?: number;
  updatedDaysAgo: number;
};

const DEMO_PROJECTS: DemoProject[] = [
  // Léa, NutriPeak Foods (arômes)
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000201',
    clientId: 'CL-002',
    name: 'Shake mangue passion allégé en sucre',
    universe: 'flavor',
    brief:
      'Une version allégée en sucre de notre shake mangue-passion, peu acide, sans arrière-goût de protéine.',
    propositions: [
      [
        'PR-001',
        97,
        'Mangue mûre et fruit de la passion, conçue pour les boissons protéinées et stable de pH 3 à 7.',
      ],
      [
        'PR-014',
        84,
        "À associer à la mangue : ce masquant couvre l'arrière-goût de protéine que vous voulez éviter.",
      ],
      [
        'PR-006',
        66,
        'Une piste gourmande chocolat-noisette pour décliner le shake.',
      ],
    ],
    selected: 'PR-001',
    adjustments: {
      temperature: 'fresh',
      sweetness: 'moderate',
      naturalness: 'high',
    },
    qualification: {
      market: 'France',
      volume: 'gt100',
      launch: 'lt6m',
      constraint: 'low_acidity',
    },
    sampleTerms: 'free',
    // Retours réels de PJ-001 dans samples.csv (équipe Data)
    versions: [
      [
        5,
        'Trop acide en bouche et arrière-goût de protéine encore perceptible.',
        'modify',
      ],
      [
        7,
        "Acidité correcte et plus d'arrière-goût, mais la mangue manque d'intensité.",
        'modify',
      ],
    ],
    status: 'testing',
    deliveryInDays: -6,
    updatedDaysAgo: 2,
  },
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000202',
    clientId: 'CL-002',
    name: 'Boisson énergie fruits rouges zéro sucre',
    universe: 'flavor',
    brief:
      'Une boisson énergétique aux fruits rouges, goût franc, sans sucre ajouté.',
    propositions: [
      [
        'PR-005',
        94,
        'Pensée pour les boissons énergétiques et sans sucre : fraise, framboise et cassis bien marqués.',
      ],
      [
        'PR-013',
        72,
        'Une cerise plus ronde, si le cassis vous paraît trop vif.',
      ],
      [
        'PR-012',
        64,
        'Pour une variante agrume, déjà formulée pour les boissons sans sucre.',
      ],
    ],
    selected: 'PR-005',
    adjustments: {
      temperature: 'balanced',
      sweetness: 'discreet',
      naturalness: 'moderate',
    },
    qualification: {
      market: 'France',
      volume: '20to100',
      launch: '6to12m',
      constraint: 'no_sugar',
    },
    sampleTerms: 'free',
    status: 'sample_preparing',
    deliveryInDays: 9,
    updatedDaysAgo: 5,
  },
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000203',
    clientId: 'CL-002',
    name: 'Eau vitaminée citron gingembre (brouillon)',
    universe: 'flavor',
    brief:
      'Une eau vitaminée au citron avec une pointe de gingembre, très rafraîchissante.',
    propositions: [
      [
        'PR-002',
        95,
        'Zeste de citron et gingembre frais, pensé pour les eaux aromatisées : exactement le profil décrit.',
      ],
      [
        'PR-012',
        71,
        'Un citron-yuzu sans sucre, si vous voulez une fraîcheur plus acidulée.',
      ],
      ['PR-010', 58, 'Une piste menthe très fraîche, moins fruitée.'],
    ],
    status: 'draft',
    updatedDaysAgo: 9,
  },
  // Marc, Maison Éclat (parfums)
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000101',
    clientId: 'CL-001',
    name: 'Savon artisanal floral premium',
    universe: 'fragrance',
    brief:
      'Une senteur florale premium, propre et légèrement musquée, pour notre gamme de savons artisanaux.',
    propositions: [
      [
        'PR-017',
        97,
        'Le profil de vos savons actuels : rose, pivoine et un musc doux.',
      ],
      [
        'PR-020',
        74,
        'Une version plus chaude et gourmande pour une édition limitée.',
      ],
      [
        'PR-023',
        63,
        'Une lavande très naturelle, pour une ligne plus engagée.',
      ],
    ],
    selected: 'PR-017',
    adjustments: {
      temperature: 'balanced',
      sweetness: 'moderate',
      naturalness: 'high',
    },
    qualification: {
      market: 'France',
      volume: '20to100',
      launch: 'lt6m',
      constraint: 'allergens',
    },
    sampleTerms: 'free',
    status: 'shipped',
    deliveryInDays: 3,
    updatedDaysAgo: 1,
  },
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000102',
    clientId: 'CL-001',
    name: 'Coffret savons agrumes de Noël',
    universe: 'fragrance',
    brief:
      'Un parfum agrumes lumineux et festif pour un coffret de savons de fin d’année.',
    propositions: [
      [
        'PR-019',
        93,
        'Bergamote, citron et mandarine : un départ très lumineux, adapté au savon.',
      ],
      [
        'PR-020',
        71,
        "Une note d'amande et de vanille pour un coffret cocooning.",
      ],
      ['PR-017', 65, 'Un floral doux, dans la continuité de votre gamme.'],
    ],
    selected: 'PR-019',
    adjustments: {
      temperature: 'fresh',
      sweetness: 'discreet',
      naturalness: 'moderate',
    },
    qualification: {
      market: 'France',
      volume: 'lt20',
      launch: 'lt6m',
      constraint: 'none',
    },
    status: 'brief_validated',
    updatedDaysAgo: 4,
  },
  {
    id: '0b6f3a52-8c1d-4e7a-9f20-000000000103',
    clientId: 'CL-001',
    name: 'Gel douche boisé (brouillon)',
    universe: 'fragrance',
    brief:
      'Un gel douche au parfum boisé élégant, pas trop sec, pour une clientèle mixte.',
    propositions: [
      [
        'PR-018',
        92,
        'Santal, cèdre et ambre doux : un boisé élégant conçu pour le gel douche.',
      ],
      ['PR-019', 68, 'Pour alléger le boisé avec un départ agrumes.'],
      ['PR-030', 60, 'Une piste fruitée et plus fraîche.'],
    ],
    status: 'draft',
    updatedDaysAgo: 12,
  },
];

const byId = new Map(catalogue.map(({ product }) => [product.id, product]));

// Projets qui ont des versions d'échantillon
const SAMPLE_STATUSES = ['sample_preparing', 'shipped', 'testing'];

const projects = DEMO_PROJECTS.map((project) => {
  const propositions = project.propositions.map(([id, score, reason]) => {
    const product = byId.get(id);
    if (!product || product.universe !== project.universe) {
      throw new Error(`${project.name} : ${id} absent de l'univers`);
    }
    return defaultProposition(product, score, reason);
  });
  if (
    project.selected &&
    !project.propositions.some(([id]) => id === project.selected)
  ) {
    throw new Error(`${project.name} : référence choisie hors propositions`);
  }
  const updatedAt = `now() - interval '${project.updatedDaysAgo} days'`;
  // Un projet avec des versions d'échantillon est créé 2 jours avant sa V1
  // (voir `versions` plus bas : une version tous les 21 jours, la dernière il
  // y a une semaine). Sinon, la veille de sa dernière mise à jour.
  const sampled = SAMPLE_STATUSES.includes(project.status);
  const firstVersionDaysAgo = 7 + 21 * (project.versions?.length ?? 0);
  const createdAt = sampled
    ? `now() - interval '${firstVersionDaysAgo + 2} days'`
    : `${updatedAt} - interval '1 day'`;
  return `  (${[
    text(project.id),
    text(project.clientId),
    text(project.name),
    text(project.universe),
    text(project.brief),
    json(propositions),
    project.selected ? text(project.selected) : 'NULL',
    project.adjustments ? json(project.adjustments) : 'NULL',
    project.qualification ? json(project.qualification) : 'NULL',
    project.sampleTerms ? text(project.sampleTerms) : 'NULL',
    text(project.status),
    project.deliveryInDays === undefined
      ? 'NULL'
      : `CURRENT_DATE + ${project.deliveryInDays}`,
    createdAt,
    updatedAt,
  ].join(', ')})`;
});

// --- Commandes des comptes de démo, reprises du jeu Data (ADR 0017) ---
const ORDER_STATUSES: Record<string, string> = {
  Confirmée: 'confirmed',
  'En préparation': 'preparing',
  'En production': 'producing',
  Expédiée: 'shipped',
  Livrée: 'delivered',
  Annulée: 'cancelled',
};

const orders = readCsv('orders.csv')
  .filter((row) => DEMO_ACCOUNTS[row.client_id])
  .map((row) => {
    const status = ORDER_STATUSES[row.status];
    if (!status) throw new Error(`Statut de commande inconnu : ${row.status}`);
    const client = readCsv('clients.csv').find(
      (c) => c.client_id === row.client_id,
    )!;
    return `  (${[
      text(row.order_id),
      text(row.client_id),
      text(row.product_id),
      number(row.quantity_kg),
      number(row.unit_price_eur_kg),
      number(row.discount_pct),
      number(row.amount_eur),
      text(client.country),
      text(status),
      `${text(row.order_date)}::timestamptz`,
      row.delivery_date ? `${text(row.delivery_date)}::date` : 'NULL',
    ].join(', ')})`;
  });

// Une ligne par version : les versions notées, puis la version en cours
const versions = DEMO_PROJECTS.flatMap((project) => {
  if (!SAMPLE_STATUSES.includes(project.status)) return [];
  const rated = project.versions ?? [];
  const total = rated.length + 1;
  return Array.from({ length: total }, (_, index) => {
    const [score, comment, decision] = rated[index] ?? [];
    // Une version tous les 21 jours, la dernière il y a une semaine
    const daysAgo = 7 + 21 * (total - 1 - index);
    return `  (${[
      text(project.id),
      String(index + 1),
      `now() - interval '${daysAgo} days'`,
      index + 1 > 3 ? '350' : '0',
      score === undefined ? 'NULL' : String(score),
      comment === undefined ? 'NULL' : text(comment),
      decision === undefined ? 'NULL' : text(decision),
      score === undefined ? 'NULL' : `now() - interval '${daysAgo - 10} days'`,
    ].join(', ')})`;
  });
});

const sql = `-- Fichier généré par api/scripts/generate-seed.ts : ne pas modifier à la main.
-- Source : data/raw/*.csv du dépôt equipe10 (ADR 0008), données fictives.

INSERT INTO clients
  (id, company, segment, country, industry, language, account_level, account, contact_name)
VALUES
${clients.join(',\n')};

INSERT INTO products
  (id, reference, name, universe, family, profile, application, intensity,
   naturalness, certifications, allergens, stability, dosage, price_eur_kg,
   moq_kg, lead_time_days, markets, status, status_note, badges)
VALUES
${products.join(',\n')};

-- Projets de démo de Léa (CL-002) et de Marc (CL-001)
INSERT INTO projects
  (id, client_id, name, universe, brief, propositions, selected_product_id,
   adjustments, qualification, sample_terms, status, estimated_delivery,
   created_at, updated_at)
VALUES
${projects.join(',\n')};

-- Commandes de Léa et de Marc, reprises du jeu Data
INSERT INTO orders
  (id, client_id, product_id, quantity_kg, unit_price_eur_kg, discount_pct,
   amount_eur, market, status, ordered_at, estimated_delivery)
VALUES
${orders.join(',\n')};

-- Versions d'échantillon des projets de démo
INSERT INTO sample_versions
  (project_id, version, ordered_at, fee, score, comment, decision, answered_at)
VALUES
${versions.join(',\n')};
`;

const target = resolve(root, 'db/init/002-seed.sql');
writeFileSync(target, sql);
console.log(
  `${target} : ${clients.length} clients, ${products.length} produits, ${projects.length} projets, ${versions.length} versions d'échantillon, ${orders.length} commandes`,
);
