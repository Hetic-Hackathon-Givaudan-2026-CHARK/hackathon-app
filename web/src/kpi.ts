// Filtres et KPI du tableau de bord CHARK Intelligence (ADR 0020 et 0021).
// Module pur : exactement les formules du contrat commun Data ↔ Tech
// (docs/contrats/analytics-contrat.md), appliquées aux lignes projects_fact
// après filtres. Un taux dont le dénominateur vaut 0 vaut null, jamais 0.

export type Universe = 'flavor' | 'fragrance';

export type UnmetReason =
  'no_match' | 'allergen' | 'certification' | 'application' | 'status';

// Une ligne projects_fact, telle que le schéma ProjectFact de l'équipe Data
// la décrit (docs/contrats/data-api.openapi.json). Ses lignes synthétiques
// peuvent avoir un client, une application, un statut ou un brief absents
// (signalés dans data_quality_flags). La date et l'univers, eux, sont garantis
// par l'API (isFact, api/src/snapshots.ts).
export type FactRow = {
  project_id: string;
  source: 'synthetic' | 'app';
  is_synthetic: boolean;
  client_id: string | null;
  created_at: string;
  universe: Universe;
  application: string | null;
  family_requested: string | null;
  status: string | null;
  brief: string | null;
  has_compatible_reference: boolean;
  unmet_reason: UnmetReason | null;
  recommendation_confirmed_at: string | null;
  sample_requested_at: string | null;
  expert_requested: boolean;
  time_to_sample_hours: number | null;
  sample_feedback_decision: 'validate' | 'modify' | null;
  sample_feedback_score: number | null;
  data_quality_flags: string[];
  excluded_from_kpi: boolean;
};

export type Filters = {
  // Jours inclus (AAAA-MM-JJ, UTC), sur created_at
  period?: { from?: string | null; to?: string | null } | null;
  universe?: Universe | null;
  application?: string | null;
  family?: string | null;
  status?: string | null;
};

export const FUNNEL_STAGES = [
  'initiated',
  'compatible_reference',
  'recommendation_confirmed',
  'sample_requested',
  'sample_validated',
] as const;

export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export type Kpis = {
  north_star: number | null;
  proposal_to_sample: number | null;
  median_time_to_sample_hours: number | null;
  no_compatible_reference_rate: number | null;
  sample_validation_rate: number | null;
  funnel: { stage: FunnelStage; count: number }[];
  unmet_heatmap: {
    universe: Universe;
    application: string | null;
    family_requested: string | null;
    count: number;
  }[];
  families_requested: {
    universe: Universe;
    family_requested: string | null;
    count: number;
  }[];
};

const DAY = 24 * 60 * 60 * 1000;
const dayStart = (date: string) => Date.parse(`${date}T00:00:00Z`);
const time = (iso: string) => Date.parse(iso);

// Les choix d'un filtre : les valeurs présentes dans les lignes, sans doublon
// ni valeur absente, triées. Une ligne sans application reste visible sans
// filtre ; on ne propose simplement pas de la filtrer sur une valeur vide.
export function choicesOf(
  rows: FactRow[],
  field: 'application' | 'family_requested' | 'status',
): string[] {
  const values = rows.flatMap((row) => {
    const value = row[field];
    return typeof value === 'string' && value !== '' ? [value] : [];
  });
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'fr'));
}

export function applyFilters(
  rows: FactRow[],
  filters: Filters = {},
): FactRow[] {
  const from = filters.period?.from ? dayStart(filters.period.from) : -Infinity;
  // Le jour de fin est inclus : on s'arrête au début du jour suivant
  const to = filters.period?.to ? dayStart(filters.period.to) + DAY : Infinity;
  return rows.filter((row) => {
    const created = time(row.created_at);
    return (
      created >= from &&
      created < to &&
      (!filters.universe || row.universe === filters.universe) &&
      (!filters.application || row.application === filters.application) &&
      (!filters.family || row.family_requested === filters.family) &&
      (!filters.status || row.status === filters.status)
    );
  });
}

export const rate = (numerator: number, denominator: number): number | null =>
  denominator === 0 ? null : numerator / denominator;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Confirmée avant la demande d'échantillon, sans assistance humaine
export const autonomousSuccess = (row: FactRow): boolean =>
  row.recommendation_confirmed_at !== null &&
  row.sample_requested_at !== null &&
  time(row.recommendation_confirmed_at) <= time(row.sample_requested_at) &&
  !row.expert_requested;

// Entonnoir cumulatif (contrat 1.0, validé avec l'équipe Data le 2026-12-01) :
// chaque étape exige la précédente, donc les effectifs ne peuvent que baisser.
const STAGE_CONDITION: Record<FunnelStage, (row: FactRow) => boolean> = {
  initiated: () => true,
  compatible_reference: (row) => row.has_compatible_reference,
  recommendation_confirmed: (row) => row.recommendation_confirmed_at !== null,
  sample_requested: (row) => row.sample_requested_at !== null,
  sample_validated: (row) => row.sample_feedback_decision === 'validate',
};

const STAGE_TEST = Object.fromEntries(
  FUNNEL_STAGES.map((stage, index) => [
    stage,
    (row: FactRow) =>
      FUNNEL_STAGES.slice(0, index + 1).every((step) =>
        STAGE_CONDITION[step](row),
      ),
  ]),
) as Record<FunnelStage, (row: FactRow) => boolean>;

function countBy<T extends Record<string, unknown>>(
  rows: FactRow[],
  key: (row: FactRow) => T,
): (T & { count: number })[] {
  const groups = new Map<string, T & { count: number }>();
  for (const row of rows) {
    const value = key(row);
    const id = JSON.stringify(value);
    const group = groups.get(id) ?? { ...value, count: 0 };
    group.count += 1;
    groups.set(id, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.count - a.count || JSON.stringify(a).localeCompare(JSON.stringify(b)),
  );
}

// Les KPI du contrat, sur les lignes non exclues
export function computeKpis(rows: FactRow[]): Kpis {
  const kept = rows.filter((row) => !row.excluded_from_kpi);
  const count = (test: (row: FactRow) => boolean) => kept.filter(test).length;
  const withFeedback = count((row) => row.sample_feedback_decision !== null);
  return {
    north_star: rate(count(autonomousSuccess), kept.length),
    proposal_to_sample: rate(
      count((row) => row.sample_requested_at !== null),
      count((row) => row.has_compatible_reference),
    ),
    median_time_to_sample_hours: median(
      kept
        .map((row) => row.time_to_sample_hours)
        .filter((hours): hours is number => hours !== null),
    ),
    no_compatible_reference_rate: rate(
      count((row) => !row.has_compatible_reference),
      kept.length,
    ),
    sample_validation_rate: rate(
      count((row) => row.sample_feedback_decision === 'validate'),
      withFeedback,
    ),
    funnel: FUNNEL_STAGES.map((stage) => ({
      stage,
      count: count(STAGE_TEST[stage]),
    })),
    unmet_heatmap: countBy(
      kept.filter((row) => !row.has_compatible_reference),
      (row) => ({
        universe: row.universe,
        application: row.application,
        family_requested: row.family_requested,
      }),
    ),
    families_requested: countBy(kept, (row) => ({
      universe: row.universe,
      family_requested: row.family_requested,
    })),
  };
}

// Numérateur et dénominateur de chaque taux, pour les afficher sous les cartes
export function ratioParts(rows: FactRow[]) {
  const kept = rows.filter((row) => !row.excluded_from_kpi);
  const count = (test: (row: FactRow) => boolean) => kept.filter(test).length;
  return {
    north_star: [count(autonomousSuccess), kept.length],
    proposal_to_sample: [
      count((row) => row.sample_requested_at !== null),
      count((row) => row.has_compatible_reference),
    ],
    no_compatible_reference_rate: [
      count((row) => !row.has_compatible_reference),
      kept.length,
    ],
    sample_validation_rate: [
      count((row) => row.sample_feedback_decision === 'validate'),
      count((row) => row.sample_feedback_decision !== null),
    ],
    median_time_to_sample_hours: [
      kept.filter((row) => row.time_to_sample_hours !== null).length,
      kept.length,
    ],
  } as const;
}

// Les KPI du pipeline et ceux recalculés ici concordent-ils ? Les tableaux
// sont comparés sans tenir compte de leur ordre ; les nombres à 1e-6 près.
export function sameKpis(a: Partial<Kpis>, b: Partial<Kpis>): string[] {
  const differences: string[] = [];
  for (const key of Object.keys(b) as (keyof Kpis)[]) {
    if (!(key in a)) continue;
    const left = a[key];
    const right = b[key];
    if (Array.isArray(left) && Array.isArray(right)) {
      // Mêmes clés dans le même ordre, quel que soit l'ordre d'origine
      const norm = (items: unknown[]) =>
        items
          .map((item) =>
            item && typeof item === 'object'
              ? JSON.stringify(item, Object.keys(item).sort())
              : JSON.stringify(item),
          )
          .sort();
      if (JSON.stringify(norm(left)) !== JSON.stringify(norm(right))) {
        differences.push(key);
      }
    } else if (typeof left === 'number' && typeof right === 'number') {
      if (Math.abs(left - right) > 1e-6) differences.push(key);
    } else if (left !== right) {
      differences.push(key);
    }
  }
  return differences;
}
