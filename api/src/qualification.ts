// Qualification du projet et offre d'échantillon (ADR 0016).
//
// Le client répond au premier marché, au volume et au lancement (ADR 0016),
// et aux questions du pack Data (ADR 0030), enregistrées sous la clé de leur
// question. L'API en déduit, avec des règles lisibles, si l'échantillon de la
// référence choisie est offert, facturé (déduit de la première commande) ou
// s'il faut d'abord un expert. Les seuils sont des hypothèses à caler sur les
// données réelles de Givaudan.
import type { Universe } from './catalogue.js';
import { packAnswerValues } from './conversation.js';
import { db } from './db.js';
import { countryName, type Lang } from './i18n.js';

export const MARKETS = [
  'France',
  'Belgique',
  'Allemagne',
  'Italie',
  'Pays-Bas',
  'Espagne',
  'other',
] as const;

// Seuils tirés des réassorts du jeu de données Data : 18 à 60 kg pour une PME,
// 120 à 180 kg pour un grand compte
const VOLUMES = ['lt20', '20to100', 'gt100', 'unknown'] as const;
const LAUNCHES = ['lt6m', '6to12m', 'none'] as const;

// La contrainte prioritaire de l'ADR 0016 n'est plus posée (ADR 0030 : les
// questions du pack la remplacent) ; celle d'un projet plus ancien reste lue
const CONSTRAINTS: Record<Universe, readonly string[]> = {
  flavor: ['no_sugar', 'stability', 'low_acidity', 'none'],
  fragrance: ['allergens', 'longevity', 'none'],
};

export type Qualification = {
  market?: (typeof MARKETS)[number];
  volume?: (typeof VOLUMES)[number];
  launch?: (typeof LAUNCHES)[number];
  constraint?: string;
  // Réponses aux questions du pack Data (ADR 0030) : procede, allergenes…
  [packKey: string]: string | undefined;
};

export type SampleOffer = {
  decision: 'free' | 'paid' | 'expert';
  reasons: string[];
};

// Les réponses exigées pour valider le brief
const REQUIRED = ['market', 'volume', 'launch'] as const;

// Réponses partielles acceptées ; une clé ou une valeur inconnue invalide tout
export function parseQualification(
  value: unknown,
  universe: Universe,
): Qualification | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const allowed: Record<string, readonly string[]> = {
    market: MARKETS,
    volume: VOLUMES,
    launch: LAUNCHES,
    constraint: CONSTRAINTS[universe],
  };
  const pack = packAnswerValues();
  for (const [key, answer] of Object.entries(value)) {
    const known = allowed[key]
      ? allowed[key].includes(answer as string)
      : Boolean(pack.get(key)?.has(answer as string));
    if (!known) return undefined;
  }
  return value as Qualification;
}

export const isComplete = (q: Qualification | null | undefined): boolean =>
  Boolean(q) && REQUIRED.every((key) => q![key] !== undefined);

// Au-delà, les échantillons suivants sont facturés (hypothèse à caler)
export const FREE_SAMPLES_PER_90_DAYS = 3;

const VOLUME_POINTS: Record<string, number> = {
  gt100: 2,
  '20to100': 1,
  lt20: 0,
  unknown: 0,
};

const LAUNCH_POINTS: Record<string, number> = { lt6m: 2, '6to12m': 1, none: 0 };

// Les raisons de l'offre, dites au client dans sa langue (ADR 0025). Les
// marchés de la fiche, écrits en français, sont traduits ; la note de statut
// reste telle quelle.
type OfferTexts = {
  onMarket: (market: string) => string;
  notAllowed: (where: string, markets: string) => string;
  restricted: (note?: string | null) => string;
  allowed: (where: string) => string;
  development: string;
  volume: Record<string, string>;
  launch: Record<string, string>;
  account: string;
  paid: string;
  quota: (count: number) => string;
};

const OFFER_TEXTS: Record<Lang, OfferTexts> = {
  fr: {
    // « en France », « aux Pays-Bas », « sur votre marché »
    onMarket: (market) =>
      market === 'other'
        ? 'sur votre marché'
        : market === 'Pays-Bas'
          ? 'aux Pays-Bas'
          : `en ${market}`,
    notAllowed: (where, markets) =>
      `Cette référence n'est pas autorisée ${where} (marchés : ${markets}). Un expert vous propose une alternative autorisée.`,
    restricted: (note) =>
      `Cette référence est en diffusion restreinte${note ? ` (${note})` : ''} : un expert confirme son éligibilité avant tout envoi.`,
    allowed: (where) => `Référence autorisée ${where}`,
    development:
      'Référence en développement : échantillon possible, commande pas encore ouverte',
    volume: {
      gt100: 'Volume annuel de plus de 100 kg',
      '20to100': 'Volume annuel de 20 à 100 kg',
      lt20: 'Volume annuel de moins de 20 kg',
      unknown: 'Volume annuel pas encore connu',
    },
    launch: {
      lt6m: 'Lancement prévu dans moins de 6 mois',
      '6to12m': 'Lancement prévu dans 6 à 12 mois',
      none: 'Pas encore de date de lancement',
    },
    account: 'Compte client suivi par Givaudan',
    paid: 'Échantillon facturé, puis déduit de votre première commande',
    quota: (count) =>
      `${count} échantillons offerts déjà reçus ces 90 derniers jours : celui-ci est facturé, puis déduit de votre première commande`,
  },
  en: {
    onMarket: (market) =>
      market === 'other'
        ? 'on your market'
        : market === 'Pays-Bas'
          ? 'in the Netherlands'
          : `in ${countryName(market, 'en')}`,
    notAllowed: (where, markets) =>
      `This reference is not authorised ${where} (markets: ${markets}). An expert will suggest an authorised alternative.`,
    restricted: (note) =>
      `This reference has a restricted distribution${note ? ` (${note})` : ''}: an expert confirms its eligibility before anything is sent.`,
    allowed: (where) => `Reference authorised ${where}`,
    development:
      'Reference in development: samples possible, ordering not open yet',
    volume: {
      gt100: 'Annual volume over 100 kg',
      '20to100': 'Annual volume of 20 to 100 kg',
      lt20: 'Annual volume under 20 kg',
      unknown: 'Annual volume not known yet',
    },
    launch: {
      lt6m: 'Launch planned within 6 months',
      '6to12m': 'Launch planned in 6 to 12 months',
      none: 'No launch date yet',
    },
    account: 'Client account followed by Givaudan',
    paid: 'Sample charged, then deducted from your first order',
    quota: (count) =>
      `${count} free samples already received in the last 90 days: this one is charged, then deducted from your first order`,
  },
  de: {
    onMarket: (market) =>
      market === 'other'
        ? 'auf Ihrem Markt'
        : market === 'Pays-Bas'
          ? 'in den Niederlanden'
          : `in ${countryName(market, 'de')}`,
    notAllowed: (where, markets) =>
      `Diese Referenz ist ${where} nicht zugelassen (Märkte: ${markets}). Ein Experte schlägt Ihnen eine zugelassene Alternative vor.`,
    restricted: (note) =>
      `Diese Referenz hat einen eingeschränkten Vertrieb${note ? ` (${note})` : ''}: Ein Experte bestätigt ihre Eignung vor jedem Versand.`,
    allowed: (where) => `Referenz ${where} zugelassen`,
    development:
      'Referenz in Entwicklung: Muster möglich, Bestellung noch nicht offen',
    volume: {
      gt100: 'Jahresvolumen über 100 kg',
      '20to100': 'Jahresvolumen von 20 bis 100 kg',
      lt20: 'Jahresvolumen unter 20 kg',
      unknown: 'Jahresvolumen noch nicht bekannt',
    },
    launch: {
      lt6m: 'Markteinführung in weniger als 6 Monaten geplant',
      '6to12m': 'Markteinführung in 6 bis 12 Monaten geplant',
      none: 'Noch kein Einführungsdatum',
    },
    account: 'Von Givaudan betreutes Kundenkonto',
    paid: 'Muster kostenpflichtig, dann von Ihrer ersten Bestellung abgezogen',
    quota: (count) =>
      `${count} kostenlose Muster in den letzten 90 Tagen bereits erhalten: Dieses ist kostenpflichtig und wird dann von Ihrer ersten Bestellung abgezogen`,
  },
};

// Règles de l'ADR 0016, dans l'ordre : réglementaire et marché d'abord, puis
// le potentiel du projet, puis le quota d'échantillons offerts.
export function sampleOffer(input: {
  qualification: Qualification;
  product: { markets: string[]; status: string; statusNote?: string | null };
  accountLevel: string | null;
  freeSamplesLast90Days: number;
  lang?: Lang;
}): SampleOffer {
  const { qualification: q, product } = input;
  const lang = input.lang ?? 'fr';
  const text = OFFER_TEXTS[lang];
  const market = q.market!;
  const where = text.onMarket(market);
  if (market === 'other' || !product.markets.includes(market)) {
    return {
      decision: 'expert',
      reasons: [
        text.notAllowed(
          where,
          product.markets.map((item) => countryName(item, lang)).join(', '),
        ),
      ],
    };
  }
  if (product.status === 'restricted') {
    return {
      decision: 'expert',
      reasons: [text.restricted(product.statusNote)],
    };
  }

  const account =
    input.accountLevel === 'premium' || input.accountLevel === 'strategic';
  const score =
    VOLUME_POINTS[q.volume!] + LAUNCH_POINTS[q.launch!] + (account ? 1 : 0);
  const reasons = [
    text.allowed(where),
    ...(product.status === 'development' ? [text.development] : []),
    text.launch[q.launch!],
    text.volume[q.volume!],
    ...(account ? [text.account] : []),
  ];

  if (score < 2) {
    return { decision: 'paid', reasons: [...reasons, text.paid] };
  }
  if (input.freeSamplesLast90Days >= FREE_SAMPLES_PER_90_DAYS) {
    return {
      decision: 'paid',
      reasons: [...reasons, text.quota(FREE_SAMPLES_PER_90_DAYS)],
    };
  }
  return { decision: 'free', reasons };
}

// Lit en base ce que la règle exige : marchés et statut de la référence,
// niveau de compte et échantillons offerts récents du client
export async function offerFor(
  clientId: string,
  productId: string,
  qualification: Qualification,
  excludeProjectId: string,
  lang: Lang = 'fr',
): Promise<SampleOffer | undefined> {
  const { rows } = await db.query(
    `SELECT p.markets, p.status, p.status_note, c.account_level,
       (SELECT count(*)::int FROM projects
        WHERE client_id = c.id AND sample_terms = 'free' AND id <> $3
          AND updated_at > now() - interval '90 days') AS free_samples
     FROM products p, clients c WHERE p.id = $1 AND c.id = $2`,
    [productId, clientId, excludeProjectId],
  );
  if (!rows[0]) return undefined;
  return sampleOffer({
    qualification,
    product: {
      markets: rows[0].markets,
      status: rows[0].status,
      statusNote: rows[0].status_note,
    },
    accountLevel: rows[0].account_level,
    freeSamplesLast90Days: rows[0].free_samples,
    lang,
  });
}
