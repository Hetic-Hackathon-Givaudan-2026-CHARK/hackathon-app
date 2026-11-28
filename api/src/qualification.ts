// Qualification du projet et offre d'échantillon (ADR 0016).
//
// Le client répond à 4 questions métier à l'écran 3. L'API en déduit, avec des
// règles lisibles, si l'échantillon de la référence choisie est offert, facturé
// (déduit de la première commande) ou s'il faut d'abord un expert. Les seuils
// sont des hypothèses à caler sur les données réelles de Givaudan.
import type { Universe } from './catalogue.js';
import { db } from './db.js';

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

// Une question propre à chaque univers, tirée des briefs et des alertes des
// matières premières (stabilité en boisson, allergènes à déclarer)
const CONSTRAINTS: Record<Universe, readonly string[]> = {
  flavor: ['no_sugar', 'stability', 'low_acidity', 'none'],
  fragrance: ['allergens', 'longevity', 'none'],
};

export type Qualification = {
  market?: (typeof MARKETS)[number];
  volume?: (typeof VOLUMES)[number];
  launch?: (typeof LAUNCHES)[number];
  constraint?: string;
};

export type SampleOffer = {
  decision: 'free' | 'paid' | 'expert';
  reasons: string[];
};

const KEYS = ['market', 'volume', 'launch', 'constraint'] as const;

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
  for (const [key, answer] of Object.entries(value)) {
    if (!allowed[key]?.includes(answer as string)) return undefined;
  }
  return value as Qualification;
}

export const isComplete = (q: Qualification | null | undefined): boolean =>
  Boolean(q) && KEYS.every((key) => q![key] !== undefined);

// Au-delà, les échantillons suivants sont facturés (hypothèse à caler)
export const FREE_SAMPLES_PER_90_DAYS = 3;

const VOLUME_POINTS: Record<string, [number, string]> = {
  gt100: [2, 'Volume annuel de plus de 100 kg'],
  '20to100': [1, 'Volume annuel de 20 à 100 kg'],
  lt20: [0, 'Volume annuel de moins de 20 kg'],
  unknown: [0, 'Volume annuel pas encore connu'],
};

const LAUNCH_POINTS: Record<string, [number, string]> = {
  lt6m: [2, 'Lancement prévu dans moins de 6 mois'],
  '6to12m': [1, 'Lancement prévu dans 6 à 12 mois'],
  none: [0, 'Pas encore de date de lancement'],
};

// « en France », « aux Pays-Bas », « sur votre marché »
const onMarket = (market: string) =>
  market === 'other'
    ? 'sur votre marché'
    : market === 'Pays-Bas'
      ? 'aux Pays-Bas'
      : `en ${market}`;

// Règles de l'ADR 0016, dans l'ordre : réglementaire et marché d'abord, puis
// le potentiel du projet, puis le quota d'échantillons offerts.
export function sampleOffer(input: {
  qualification: Qualification;
  product: { markets: string[]; status: string; statusNote?: string | null };
  accountLevel: string | null;
  freeSamplesLast90Days: number;
}): SampleOffer {
  const { qualification: q, product } = input;
  const market = q.market!;
  if (market === 'other' || !product.markets.includes(market)) {
    return {
      decision: 'expert',
      reasons: [
        `Cette référence n'est pas autorisée ${onMarket(market)} (marchés : ${product.markets.join(', ')}). Un expert vous propose une alternative autorisée.`,
      ],
    };
  }
  if (product.status === 'restricted') {
    return {
      decision: 'expert',
      reasons: [
        `Cette référence est en diffusion restreinte${product.statusNote ? ` (${product.statusNote})` : ''} : un expert confirme son éligibilité avant tout envoi.`,
      ],
    };
  }

  const [volumePoints, volumeReason] = VOLUME_POINTS[q.volume!];
  const [launchPoints, launchReason] = LAUNCH_POINTS[q.launch!];
  const account =
    input.accountLevel === 'premium' || input.accountLevel === 'strategic';
  const score = volumePoints + launchPoints + (account ? 1 : 0);
  const reasons = [
    `Référence autorisée ${onMarket(market)}`,
    ...(product.status === 'development'
      ? [
          'Référence en développement : échantillon possible, commande pas encore ouverte',
        ]
      : []),
    launchReason,
    volumeReason,
    ...(account ? ['Compte client suivi par Givaudan'] : []),
  ];

  if (score < 2) {
    return {
      decision: 'paid',
      reasons: [
        ...reasons,
        'Échantillon facturé, puis déduit de votre première commande',
      ],
    };
  }
  if (input.freeSamplesLast90Days >= FREE_SAMPLES_PER_90_DAYS) {
    return {
      decision: 'paid',
      reasons: [
        ...reasons,
        `${FREE_SAMPLES_PER_90_DAYS} échantillons offerts déjà reçus ces 90 derniers jours : celui-ci est facturé, puis déduit de votre première commande`,
      ],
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
  });
}
