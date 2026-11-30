// Export des projets de l'application au format projects_fact, le contrat
// commun Data ↔ Tech (docs/contrats/analytics-contrat.md, ADR 0021). Une
// ligne par projet, à partir de projects, project_events et sample_versions.
// Le client est pseudonymisé (ADR 0020).
import type { Product, StoredProposition, Universe } from './catalogue.js';
import {
  applicationOf,
  evaluate,
  projectCompatibility,
  type UnmetReason,
} from './compatibility.js';
import { db } from './db.js';
import { normalize } from './lexicon.js';
import { loadCatalogue } from './propositions.js';
import { pseudonymize } from './pseudonym.js';
import type { Qualification } from './qualification.js';

export type ProjectFact = {
  project_id: string;
  source: 'synthetic' | 'app';
  is_synthetic: boolean;
  client_id: string;
  created_at: string;
  universe: Universe;
  application: string;
  family_requested: string | null;
  status: string;
  brief: string;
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

// La famille que le brief demande, parmi les familles du catalogue de
// l'univers. Textes sans accents ; la famille qui a le plus de mots gagne,
// et, à égalité, la première de la liste.
const FAMILY_WORDS: Record<Universe, [string, RegExp][]> = {
  flavor: [
    [
      'Gourmand',
      /gourmand|vanill|caramel|chocolat|cacao|biscuit|praline|noisette|amande|\bcafe\b|moka/g,
    ],
    ['Agrume', /agrume|citron|yuzu|pamplemousse|bergamote|\borange/g],
    [
      'Fruité',
      /fruit|mangue|fraise|framboise|peche|abricot|cerise|cassis|pomme|passion/g,
    ],
    ['Tropical', /tropical|\bcoco|ananas|exotique/g],
    ['Frais', /\bfrais\b|fraicheur|menthe|rafraich/g],
    ['Fonctionnel', /masqu|amertume|neutralis/g],
    ['Végétal', /vegetal|\bthe\b|avoine|cereale/g],
    ['Salé', /\bsalee?s?\b|fume|barbecue|fromage/g],
  ],
  fragrance: [
    ['Floral', /flora|fleur|\brose\b|pivoine|jasmin|muguet|oranger/g],
    ['Hespéridé', /agrume|citron|bergamote|mandarine|hesperid|pamplemousse/g],
    ['Boisé', /\bbois|santal|cedre|vetiver/g],
    ['Gourmand', /gourmand|vanill|tonka|caramel|amande|praline/g],
    ['Oriental', /oriental|ambre|epice|encens/g],
    ['Propre', /\bpropre\b|\blinge\b/g],
    ['Aquatique', /aquatique|\bmarine?s?\b|ocean|iode/g],
    ['Aromatique', /aromatique|lavande|romarin|\bthym/g],
    ['Solaire', /solaire|monoi|plage/g],
    ['Frais', /\bfrais\b|fraicheur/g],
    ['Fruité', /fruit|pomme|poire|peche|cassis|framboise/g],
  ],
};

export function familyRequested(
  universe: Universe,
  brief: string,
): string | null {
  const text = normalize(brief);
  let best: { family: string; count: number } | null = null;
  for (const [family, pattern] of FAMILY_WORDS[universe]) {
    const count = [...text.matchAll(pattern)].length;
    if (count > 0 && (!best || count > best.count)) best = { family, count };
  }
  return best?.family ?? null;
}

type FactRow = {
  id: string;
  client_id: string;
  created_at: Date;
  universe: Universe;
  application: string | null;
  brief: string;
  status: string;
  propositions: StoredProposition[];
  qualification: Qualification | null;
  recommendation_confirmed_at: Date | null;
  sample_event_at: Date | null;
  first_version_at: Date | null;
  expert_event: boolean;
  event_count: number;
  first_decision: 'validate' | 'modify' | null;
  first_score: number | null;
};

const HOUR = 60 * 60 * 1000;

export function toFact(
  row: FactRow,
  products: Map<string, Product>,
): ProjectFact {
  const flags: string[] = [];
  if (row.event_count === 0) flags.push('legacy_without_events');

  const need = {
    universe: row.universe,
    brief: row.brief,
    application: row.application,
    qualification: row.qualification,
  };
  const application = applicationOf(need);
  if (!application) flags.push('application_missing');
  else if (application.inferred) flags.push('application_inferred');

  const proposed = row.propositions.flatMap(({ productId }) => {
    const product = products.get(productId);
    return product ? [product] : [];
  });
  const compatibility = projectCompatibility(
    proposed.map((product) => evaluate(product, need)),
  );

  let family = familyRequested(row.universe, row.brief);
  if (!family && proposed[0]?.family) {
    // Le brief ne nomme aucune famille : celle de la première référence
    // proposée, c'est-à-dire la lecture du besoin par le classement
    family = proposed[0].family;
    flags.push('family_from_ranking');
  }

  // L'événement d'abord ; pour les projets antérieurs aux événements, la
  // commande de la V1
  let sampleAt = row.sample_event_at ?? row.first_version_at;
  if (!row.sample_event_at && row.first_version_at) {
    flags.push('sample_time_from_versions');
  }
  let hours: number | null = null;
  if (sampleAt) {
    const elapsed = sampleAt.getTime() - row.created_at.getTime();
    if (elapsed < 0) {
      flags.push('sample_before_creation');
      sampleAt = null;
    } else {
      hours = Math.round((elapsed / HOUR) * 100) / 100;
    }
  }

  return {
    project_id: row.id,
    source: 'app',
    is_synthetic: false,
    client_id: pseudonymize(row.client_id),
    created_at: row.created_at.toISOString(),
    universe: row.universe,
    application: application?.label ?? 'Non précisée',
    family_requested: family,
    status: row.status,
    brief: row.brief,
    has_compatible_reference: compatibility.hasCompatibleReference,
    unmet_reason: compatibility.unmetReason ?? null,
    recommendation_confirmed_at:
      row.recommendation_confirmed_at?.toISOString() ?? null,
    sample_requested_at: sampleAt?.toISOString() ?? null,
    expert_requested: row.expert_event || row.status === 'expert_requested',
    time_to_sample_hours: hours,
    sample_feedback_decision: row.first_decision,
    sample_feedback_score: row.first_score,
    data_quality_flags: flags,
    excluded_from_kpi: false,
  };
}

// Tous les projets de l'application, de tous les clients : réservé aux
// routes internes (ADR 0020)
export async function exportFacts(): Promise<ProjectFact[]> {
  const catalogues = new Map<Universe, Map<string, Product>>();
  for (const universe of ['flavor', 'fragrance'] as const) {
    const products = await loadCatalogue(universe);
    catalogues.set(universe, new Map(products.map((p) => [p.id, p])));
  }
  const { rows } = await db.query<FactRow>(
    `SELECT p.id, p.client_id, p.created_at, p.universe, p.application,
            p.brief, p.status, p.propositions, p.qualification,
            p.recommendation_confirmed_at,
            (SELECT min(e.at) FROM project_events e
              WHERE e.project_id = p.id AND e.type = 'sample_requested')
              AS sample_event_at,
            (SELECT min(v.ordered_at) FROM sample_versions v
              WHERE v.project_id = p.id) AS first_version_at,
            EXISTS (SELECT 1 FROM project_events e
              WHERE e.project_id = p.id AND e.type = 'expert_requested')
              AS expert_event,
            (SELECT count(*)::int FROM project_events e
              WHERE e.project_id = p.id) AS event_count,
            v1.decision AS first_decision, v1.score AS first_score
     FROM projects p
     LEFT JOIN sample_versions v1 ON v1.project_id = p.id AND v1.version = 1
     ORDER BY p.created_at`,
  );
  return rows.map((row) => toFact(row, catalogues.get(row.universe)!));
}
