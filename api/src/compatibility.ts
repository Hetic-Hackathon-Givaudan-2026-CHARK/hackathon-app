// Compatibilité des références proposées avec le besoin du client (ADR 0020).
// Module pur. Il s'applique après le classement (ranking.ts), qu'il ne
// modifie pas, et reste à part du radar sensoriel (ADR 0019).
//
// Cinq critères : univers, application, allergènes, certifications, statut.
// Un critère sans exigence du client est conforme.
import type { Product, Universe } from './catalogue.js';
import { normalize } from './lexicon.js';

export type CriterionKey =
  'universe' | 'application' | 'allergens' | 'certifications' | 'status';

export type Criterion = {
  key: CriterionKey;
  label: string;
  ok: boolean;
  detail: string;
};

export type Compatibility = { compatible: boolean; criteria: Criterion[] };

export type UnmetReason =
  'no_match' | 'allergen' | 'certification' | 'application' | 'status';

export type ProjectCompatibility = {
  hasCompatibleReference: boolean;
  unmetReason?: UnmetReason;
};

// Le besoin, tel que le projet le connaît
export type Need = {
  universe: Universe;
  brief: string;
  // Produit donné dans la conversation (« Boisson protéinée »…)
  application?: string | null;
  qualification?: { constraint?: string } | null;
};

const LABELS: Record<CriterionKey, string> = {
  universe: 'Univers',
  application: 'Application',
  allergens: 'Allergènes',
  certifications: 'Certifications',
  status: 'Statut',
};

// --- Applications : les produits de la conversation (labels.ts du front),
// les mots du client qui les désignent, et ceux du catalogue qui les
// couvrent. Textes sans accents. ---
type ApplicationFamily = { label: string; client: RegExp; catalogue: RegExp };

export const APPLICATIONS: Record<Universe, ApplicationFamily[]> = {
  flavor: [
    {
      label: 'Boisson protéinée',
      client: /protein|\bshake|sportif/,
      catalogue: /protein|\bshake/,
    },
    {
      label: 'Boisson sans sucre',
      client:
        /(boisson|soda|eau|limonade)[^.]*(sans sucre|zero)|zero sucre|\bsoda|eau (aromatis|petillant)/,
      catalogue:
        /sans sucre|\bsoda|eau (aromatis|petillant)|boisson (energetique|fonctionnelle)|kombucha/,
    },
    {
      label: 'Produit laitier',
      client: /yaourt|skyr|laitier|\blait\b|fromage|dessert lact|creme dessert/,
      catalogue: /yaourt|lact|creme dessert|\bglace\b|fromage/,
    },
    {
      label: 'Biscuit ou confiserie',
      client: /biscuit|cookie|confiserie|bonbon|gateau|\bbarres?\b|chewing/,
      catalogue: /biscuit|confiserie|\bbarre|chewing|bonbon/,
    },
  ],
  fragrance: [
    {
      label: 'Savon ou gel douche',
      client: /savon|gel douche|douche|\bbain\b/,
      catalogue: /savon|gel douche/,
    },
    {
      label: 'Lessive ou entretien',
      client:
        /lessive|adoucissant|entretien|nettoyant|vaisselle|\blinge\b|menager/,
      catalogue: /lessive|adoucissant|nettoyant|vaisselle|menager/,
    },
    {
      label: 'Bougie ou parfum d’ambiance',
      client: /bougie|ambiance|diffuseur|interieur/,
      catalogue: /bougie|parfum d.ambiance|diffuseur/,
    },
    {
      label: 'Soin du visage',
      client:
        /visage|serum|creme (de jour|de nuit|hydratante)|peaux? sensibles?/,
      catalogue: /visage|soins? peaux|lingette/,
    },
  ],
};

// Le produit du client : celui de la conversation, sinon celui que le brief
// nomme. `inferred` signale une déduction (data_quality_flags de l'export).
export function applicationOf(
  need: Need,
):
  { label: string; family?: ApplicationFamily; inferred: boolean } | undefined {
  const given = need.application?.trim();
  const families = APPLICATIONS[need.universe];
  if (given && normalize(given) !== 'autre') {
    const plain = normalize(given);
    const family =
      families.find((item) => normalize(item.label) === plain) ??
      families.find((item) => item.client.test(plain));
    return { label: given, family, inferred: false };
  }
  const brief = normalize(need.brief);
  const family = families.find((item) => item.client.test(brief));
  return family ? { label: family.label, family, inferred: true } : undefined;
}

// Racines communes, pour un produit libre que le lexique ne connaît pas
const stems = (text: string) =>
  new Set(
    normalize(text)
      .split(/[^a-z]+/)
      .filter((word) => word.length >= 5)
      .map((word) => word.slice(0, 5)),
  );

function applicationCriterion(product: Product, need: Need): Criterion {
  const wanted = applicationOf(need);
  const label = LABELS.application;
  if (!wanted) {
    return {
      key: 'application',
      label,
      ok: true,
      detail: 'Produit non précisé : critère non exigé',
    };
  }
  const catalogue = normalize(product.application ?? '');
  const ok = wanted.family
    ? wanted.family.catalogue.test(catalogue)
    : [...stems(wanted.label)].some((stem) => stems(catalogue).has(stem));
  return {
    key: 'application',
    label,
    ok,
    detail: ok
      ? `Prévue pour ${wanted.label.toLowerCase()} (${product.application})`
      : `Conçue pour ${product.application}, pas pour ${wanted.label.toLowerCase()}`,
  };
}

// --- Allergènes ---

type AllergenRule = { asked: string; forbidden: RegExp | 'any'; max?: number };

// Exigences du brief et des réponses. « Sans allergène » : rien à déclarer.
// « Peu d'allergènes » (réponse des parfums) ou « peaux sensibles » : un seul
// au plus. Les autres interdisent une famille d'allergènes.
const ALLERGEN_WORDS: { pattern: RegExp; rule: AllergenRule }[] = [
  {
    pattern: /sans allergenes?|aucun allergene|zero allergene|hypoallergenique/,
    rule: { asked: 'sans allergène', forbidden: 'any', max: 0 },
  },
  {
    pattern: /peaux? sensibles?/,
    rule: { asked: 'peaux sensibles', forbidden: 'any', max: 1 },
  },
  {
    pattern: /sans (lactose|lait|produits? laitiers?)|vegan|vegetalien/,
    rule: { asked: 'sans lait', forbidden: /\blait|lact/ },
  },
  {
    pattern: /sans (fruits? a coque|noix|noisettes?|amandes?|arachides?)/,
    rule: {
      asked: 'sans fruits à coque',
      forbidden: /fruits? a coque|\bnoix|noisette|amande|arachide/,
    },
  },
  {
    pattern: /sans gluten/,
    rule: {
      asked: 'sans gluten',
      forbidden: /gluten|\bble\b|avoine|orge|seigle/,
    },
  },
];

const QUALIFICATION_ALLERGENS: Record<string, AllergenRule> = {
  allergens: { asked: 'peu d’allergènes à déclarer', forbidden: 'any', max: 1 },
};

export function allergenRules(need: Need): AllergenRule[] {
  const brief = normalize(need.brief);
  const rules = ALLERGEN_WORDS.filter(({ pattern }) => pattern.test(brief)).map(
    ({ rule }) => rule,
  );
  const answer = QUALIFICATION_ALLERGENS[need.qualification?.constraint ?? ''];
  if (answer) rules.push(answer);
  return rules;
}

// Les allergènes déclarés par la fiche (« aucun » ou une liste)
function declared(product: Product): string[] {
  const text = normalize(product.allergens ?? '');
  if (!text || text.startsWith('aucun')) return [];
  return text
    .replace(/\([^)]*\)/g, (inside) => inside.replace(/,/g, ' '))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function allergenCriterion(product: Product, need: Need): Criterion {
  const rules = allergenRules(need);
  const label = LABELS.allergens;
  const list = declared(product);
  const shown = product.allergens ?? 'non renseignés';
  if (rules.length === 0) {
    return {
      key: 'allergens',
      label,
      ok: true,
      detail: `Aucune exigence (${shown})`,
    };
  }
  const failed = rules.find((rule) =>
    rule.forbidden === 'any'
      ? list.length > (rule.max ?? 0)
      : list.some((item) => (rule.forbidden as RegExp).test(item)),
  );
  return {
    key: 'allergens',
    label,
    ok: !failed,
    detail: failed
      ? `Demandé : ${failed.asked} ; la fiche déclare ${shown}`
      : `Demandé : ${rules.map((rule) => rule.asked).join(', ')} ; la fiche déclare ${shown}`,
  };
}

// --- Certifications ---

const CERTIFICATION_WORDS: { pattern: RegExp; certification: string }[] = [
  { pattern: /\bvegan|vegetalien/, certification: 'vegan' },
  { pattern: /\bhalal\b/, certification: 'halal' },
  { pattern: /\b(casher|kasher|cacher)\b/, certification: 'casher' },
  { pattern: /\bbio\b|biologique/, certification: 'bio' },
  { pattern: /ecolabel/, certification: 'ecolabel' },
];

export const requiredCertifications = (need: Need): string[] => {
  const brief = normalize(need.brief);
  return CERTIFICATION_WORDS.filter(({ pattern }) => pattern.test(brief)).map(
    ({ certification }) => certification,
  );
};

function certificationCriterion(product: Product, need: Need): Criterion {
  const required = requiredCertifications(need);
  const label = LABELS.certifications;
  const owned = normalize((product.certifications ?? []).join(' '));
  const shown = product.certifications?.length
    ? product.certifications.join(', ')
    : 'aucune';
  if (required.length === 0) {
    return {
      key: 'certifications',
      label,
      ok: true,
      detail: `Aucune exigence (${shown})`,
    };
  }
  const missing = required.filter(
    (certification) => !new RegExp(`\\b${certification}\\b`).test(owned),
  );
  return {
    key: 'certifications',
    label,
    ok: missing.length === 0,
    detail:
      missing.length === 0
        ? `Demandé : ${required.join(', ')} ; certifiée ${shown}`
        : `Demandé : ${required.join(', ')} ; il manque ${missing.join(', ')}`,
  };
}

// --- Évaluation ---

export function evaluate(product: Product, need: Need): Compatibility {
  const criteria: Criterion[] = [
    {
      key: 'universe',
      label: LABELS.universe,
      ok: product.universe === need.universe,
      detail:
        product.universe === need.universe
          ? 'Même univers que votre projet'
          : 'Autre univers que votre projet',
    },
    applicationCriterion(product, need),
    allergenCriterion(product, need),
    certificationCriterion(product, need),
    {
      key: 'status',
      label: LABELS.status,
      ok: product.status !== 'restricted',
      detail:
        product.status === 'restricted'
          ? `Diffusion restreinte${product.statusNote ? ` : ${product.statusNote}` : ''}`
          : product.status === 'development'
            ? 'En développement : échantillon possible, commande pas encore ouverte'
            : 'Disponible',
    },
  ];
  return { compatible: criteria.every((item) => item.ok), criteria };
}

const REASON_OF: Record<CriterionKey, UnmetReason> = {
  allergens: 'allergen',
  certifications: 'certification',
  application: 'application',
  status: 'status',
  universe: 'no_match',
};

// À égalité de références en échec, la raison la plus contraignante d'abord
const PRIORITY: UnmetReason[] = [
  'allergen',
  'certification',
  'application',
  'status',
  'no_match',
];

export const REASON_LABELS: Record<UnmetReason, string> = {
  no_match: 'aucune référence proposée',
  allergen: 'allergènes',
  certification: 'certifications',
  application: 'application',
  status: 'statut (diffusion restreinte)',
};

// Le besoin est-il couvert ? Sinon, le critère en échec sur le plus grand
// nombre de références proposées
export function projectCompatibility(
  evaluations: Compatibility[],
): ProjectCompatibility {
  if (evaluations.length === 0) {
    return { hasCompatibleReference: false, unmetReason: 'no_match' };
  }
  if (evaluations.some((item) => item.compatible)) {
    return { hasCompatibleReference: true };
  }
  const counts = new Map<UnmetReason, number>();
  for (const evaluation of evaluations) {
    for (const criterion of evaluation.criteria) {
      if (criterion.ok) continue;
      const reason = REASON_OF[criterion.key];
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
  }
  const unmetReason = [...PRIORITY].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0),
  )[0];
  return { hasCompatibleReference: false, unmetReason };
}
