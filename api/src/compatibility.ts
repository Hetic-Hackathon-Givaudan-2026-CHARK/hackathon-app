// Compatibilité des références proposées avec le besoin du client (ADR 0020).
// Module pur. Il s'applique après le classement (ranking.ts), qu'il ne
// modifie pas, et reste à part du radar sensoriel (ADR 0019).
//
// Cinq critères : univers, application, allergènes, certifications, statut.
// Un critère sans exigence du client est conforme.
import type { Product, Universe } from './catalogue.js';
import type { Lang } from './i18n.js';
import { normalize } from './lexicon.js';
import { applicationsIn } from './pack.js';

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

// Les textes des critères dans chaque langue (ADR 0025). Les applications de
// la fiche sont traduites par le pack Data (ADR 0031) ; les autres valeurs
// tirées de la fiche (allergènes, note de statut) restent en français.
type Texts = {
  labels: Record<CriterionKey, string>;
  unspecified: string;
  designedFor: (wanted: string, application: string) => string;
  notFor: (application: string, wanted: string) => string;
  notDeclared: string;
  noRequirement: (shown: string) => string;
  askedAllergens: (asked: string, shown: string) => string;
  noCertification: string;
  certified: (required: string, shown: string) => string;
  missing: (required: string, missing: string) => string;
  sameUniverse: string;
  otherUniverse: string;
  restricted: (note?: string | null) => string;
  development: string;
  available: string;
  // Les exigences d'allergènes, dites au client
  asked: Record<string, string>;
  // Les produits de la conversation (labels.ts du front)
  products: Record<string, string>;
};

const TEXTS: Record<Lang, Texts> = {
  fr: {
    labels: {
      universe: 'Univers',
      application: 'Application',
      allergens: 'Allergènes',
      certifications: 'Certifications',
      status: 'Statut',
    },
    unspecified: 'Produit non précisé : critère non exigé',
    designedFor: (wanted, application) =>
      `Prévue pour ${wanted.toLowerCase()} (${application})`,
    notFor: (application, wanted) =>
      `Conçue pour ${application}, pas pour ${wanted.toLowerCase()}`,
    notDeclared: 'non renseignés',
    noRequirement: (shown) => `Aucune exigence (${shown})`,
    askedAllergens: (asked, shown) =>
      `Demandé : ${asked} ; la fiche déclare ${shown}`,
    noCertification: 'aucune',
    certified: (required, shown) =>
      `Demandé : ${required} ; certifiée ${shown}`,
    missing: (required, missing) =>
      `Demandé : ${required} ; il manque ${missing}`,
    sameUniverse: 'Même univers que votre projet',
    otherUniverse: 'Autre univers que votre projet',
    restricted: (note) => `Diffusion restreinte${note ? ` : ${note}` : ''}`,
    development:
      'En développement : échantillon possible, commande pas encore ouverte',
    available: 'Disponible',
    asked: {},
    products: {},
  },
  en: {
    labels: {
      universe: 'Universe',
      application: 'Application',
      allergens: 'Allergens',
      certifications: 'Certifications',
      status: 'Status',
    },
    unspecified: 'Product not specified: criterion not required',
    designedFor: (wanted, application) =>
      `Intended for ${wanted.toLowerCase()} (${application})`,
    notFor: (application, wanted) =>
      `Designed for ${application}, not for ${wanted.toLowerCase()}`,
    notDeclared: 'not specified',
    noRequirement: (shown) => `No requirement (${shown})`,
    askedAllergens: (asked, shown) =>
      `Requested: ${asked}; the sheet declares ${shown}`,
    noCertification: 'none',
    certified: (required, shown) =>
      `Requested: ${required}; certified ${shown}`,
    missing: (required, missing) =>
      `Requested: ${required}; missing ${missing}`,
    sameUniverse: 'Same universe as your project',
    otherUniverse: 'Different universe from your project',
    restricted: (note) => `Restricted distribution${note ? `: ${note}` : ''}`,
    development: 'In development: samples possible, ordering not open yet',
    available: 'Available',
    asked: {
      'sans allergène': 'allergen-free',
      'peaux sensibles': 'sensitive skin',
      'sans lait': 'dairy-free',
      'sans fruits à coque': 'nut-free',
      'sans gluten': 'gluten-free',
      'peu d’allergènes à déclarer': 'few allergens to declare',
    },
    products: {
      'Boisson protéinée': 'Protein drink',
      'Boisson sans sucre': 'Sugar-free drink',
      'Produit laitier': 'Dairy product',
      'Biscuit ou confiserie': 'Biscuit or confectionery',
      'Savon ou gel douche': 'Soap or shower gel',
      'Lessive ou entretien': 'Laundry or cleaning',
      'Bougie ou parfum d’ambiance': 'Candle or home fragrance',
      'Soin du visage': 'Face care',
    },
  },
  de: {
    labels: {
      universe: 'Bereich',
      application: 'Anwendung',
      allergens: 'Allergene',
      certifications: 'Zertifizierungen',
      status: 'Status',
    },
    unspecified: 'Produkt nicht angegeben: Kriterium nicht verlangt',
    designedFor: (wanted, application) =>
      `Vorgesehen für ${wanted} (${application})`,
    notFor: (application, wanted) =>
      `Entwickelt für ${application}, nicht für ${wanted}`,
    notDeclared: 'nicht angegeben',
    noRequirement: (shown) => `Keine Anforderung (${shown})`,
    askedAllergens: (asked, shown) =>
      `Verlangt: ${asked}; das Datenblatt deklariert ${shown}`,
    noCertification: 'keine',
    certified: (required, shown) =>
      `Verlangt: ${required}; zertifiziert ${shown}`,
    missing: (required, missing) =>
      `Verlangt: ${required}; es fehlt ${missing}`,
    sameUniverse: 'Gleicher Bereich wie Ihr Projekt',
    otherUniverse: 'Anderer Bereich als Ihr Projekt',
    restricted: (note) => `Eingeschränkter Vertrieb${note ? `: ${note}` : ''}`,
    development: 'In Entwicklung: Muster möglich, Bestellung noch nicht offen',
    available: 'Verfügbar',
    asked: {
      'sans allergène': 'allergenfrei',
      'peaux sensibles': 'empfindliche Haut',
      'sans lait': 'ohne Milch',
      'sans fruits à coque': 'ohne Schalenfrüchte',
      'sans gluten': 'glutenfrei',
      'peu d’allergènes à déclarer': 'wenige deklarationspflichtige Allergene',
    },
    products: {
      'Boisson protéinée': 'Proteingetränk',
      'Boisson sans sucre': 'Zuckerfreies Getränk',
      'Produit laitier': 'Milchprodukt',
      'Biscuit ou confiserie': 'Keks oder Süßware',
      'Savon ou gel douche': 'Seife oder Duschgel',
      'Lessive ou entretien': 'Waschmittel oder Reinigung',
      'Bougie ou parfum d’ambiance': 'Kerze oder Raumduft',
      'Soin du visage': 'Gesichtspflege',
    },
  },
};

// --- Applications : les produits de la conversation (labels.ts du front),
// les mots du client qui les désignent, et ceux du catalogue qui les
// couvrent. Textes sans accents. ---
type ApplicationFamily = { label: string; client: RegExp; catalogue: RegExp };

export const APPLICATIONS: Record<Universe, ApplicationFamily[]> = {
  flavor: [
    {
      label: 'Boisson protéinée',
      client: /protein|\bshake|sportif|eiwei(ss|ß)/,
      catalogue: /protein|\bshake/,
    },
    {
      label: 'Boisson sans sucre',
      client:
        /(boisson|soda|eau|limonade)[^.]*(sans sucre|zero)|zero sucre|\bsoda|eau (aromatis|petillant)|sugar[- ]free|zero sugar|sparkling water|soft drink|zuckerfrei|ohne zucker|sprudel/,
      catalogue:
        /sans sucre|\bsoda|eau (aromatis|petillant)|boisson (energetique|fonctionnelle)|kombucha/,
    },
    {
      label: 'Produit laitier',
      client:
        /yaourt|skyr|laitier|\blait\b|fromage|dessert lact|creme dessert|yog(h)?urt|dairy|\bmilk\b|cheese|joghurt|milch|\bkase\b|quark/,
      catalogue: /yaourt|lact|creme dessert|\bglace\b|fromage/,
    },
    {
      label: 'Biscuit ou confiserie',
      client:
        /biscuit|cookie|confiserie|bonbon|gateau|\bbarres?\b|chewing|confectioner|candy|\bcake|\bbars?\b|keks|gebaeck|geback|su(ss|ß)war|riegel|kuchen/,
      catalogue: /biscuit|confiserie|\bbarre|chewing|bonbon/,
    },
  ],
  fragrance: [
    {
      label: 'Savon ou gel douche',
      client:
        /savon|gel douche|douche|\bbain\b|\bsoap|shower|\bbath\b|seife|dusch/,
      catalogue: /savon|gel douche/,
    },
    {
      label: 'Lessive ou entretien',
      client:
        /lessive|adoucissant|entretien|nettoyant|vaisselle|\blinge\b|menager|detergent|laundry|softener|cleaning|cleaner|waschmittel|weichspuler|reiniger|spulmittel/,
      catalogue: /lessive|adoucissant|nettoyant|vaisselle|menager/,
    },
    {
      label: 'Bougie ou parfum d’ambiance',
      client:
        /bougie|ambiance|diffuseur|interieur|candle|home fragrance|diffuser|room spray|kerze|raumduft|diffusor/,
      catalogue: /bougie|parfum d.ambiance|diffuseur/,
    },
    {
      label: 'Soin du visage',
      client:
        /visage|serum|creme (de jour|de nuit|hydratante)|peaux? sensibles?|facial|face (cream|care)|day cream|night cream|moisturi|sensitive skin|gesicht|tagescreme|nachtcreme|empfindliche haut/,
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

function applicationCriterion(
  product: Product,
  need: Need,
  text: Texts,
  lang: Lang,
): Criterion {
  const wanted = applicationOf(need);
  const label = text.labels.application;
  if (!wanted) {
    return { key: 'application', label, ok: true, detail: text.unspecified };
  }
  const shownWanted = text.products[wanted.label] ?? wanted.label;
  const catalogue = normalize(product.application ?? '');
  const ok = wanted.family
    ? wanted.family.catalogue.test(catalogue)
    : [...stems(wanted.label)].some((stem) => stems(catalogue).has(stem));
  return {
    key: 'application',
    label,
    ok,
    // ADR 0031 : les applications de la fiche, traduites par le pack
    detail: ok
      ? text.designedFor(shownWanted, applicationsIn(product, lang))
      : text.notFor(applicationsIn(product, lang), shownWanted),
  };
}

// --- Allergènes ---

type AllergenRule = { asked: string; forbidden: RegExp | 'any'; max?: number };

// Exigences du brief et des réponses. « Sans allergène » : rien à déclarer.
// « Peu d'allergènes » (réponse des parfums) ou « peaux sensibles » : un seul
// au plus. Les autres interdisent une famille d'allergènes.
const ALLERGEN_WORDS: { pattern: RegExp; rule: AllergenRule }[] = [
  {
    pattern:
      /sans allergenes?|aucun allergene|zero allergene|hypoallergen|allergen[- ]free|allergenfrei/,
    rule: { asked: 'sans allergène', forbidden: 'any', max: 0 },
  },
  {
    pattern: /peaux? sensibles?|sensitive skin|empfindliche haut/,
    rule: { asked: 'peaux sensibles', forbidden: 'any', max: 1 },
  },
  {
    pattern:
      /sans (lactose|lait|produits? laitiers?)|vegan|vegetalien|dairy[- ]free|lactose[- ]free|laktosefrei|ohne (milch|laktose)/,
    rule: { asked: 'sans lait', forbidden: /\blait|lact/ },
  },
  {
    pattern:
      /sans (fruits? a coque|noix|noisettes?|amandes?|arachides?)|nut[- ]free|without nuts|ohne nusse|nussfrei/,
    rule: {
      asked: 'sans fruits à coque',
      forbidden: /fruits? a coque|\bnoix|noisette|amande|arachide/,
    },
  },
  {
    pattern: /sans gluten|gluten[- ]free|glutenfrei|ohne gluten/,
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

function allergenCriterion(
  product: Product,
  need: Need,
  text: Texts,
): Criterion {
  const rules = allergenRules(need);
  const label = text.labels.allergens;
  const list = declared(product);
  const shown = product.allergens ?? text.notDeclared;
  if (rules.length === 0) {
    return {
      key: 'allergens',
      label,
      ok: true,
      detail: text.noRequirement(shown),
    };
  }
  const asked = (rule: AllergenRule) => text.asked[rule.asked] ?? rule.asked;
  const failed = rules.find((rule) =>
    rule.forbidden === 'any'
      ? list.length > (rule.max ?? 0)
      : list.some((item) => (rule.forbidden as RegExp).test(item)),
  );
  return {
    key: 'allergens',
    label,
    ok: !failed,
    detail: text.askedAllergens(
      failed ? asked(failed) : rules.map(asked).join(', '),
      shown,
    ),
  };
}

// --- Certifications ---

const CERTIFICATION_WORDS: { pattern: RegExp; certification: string }[] = [
  { pattern: /\bvegan|vegetalien/, certification: 'vegan' },
  { pattern: /\bhalal\b/, certification: 'halal' },
  {
    pattern: /\b(casher|kasher|cacher|kosher|koscher)\b/,
    certification: 'casher',
  },
  { pattern: /\bbio\b|biologique|organic/, certification: 'bio' },
  { pattern: /ecolabel/, certification: 'ecolabel' },
];

export const requiredCertifications = (need: Need): string[] => {
  const brief = normalize(need.brief);
  return CERTIFICATION_WORDS.filter(({ pattern }) => pattern.test(brief)).map(
    ({ certification }) => certification,
  );
};

function certificationCriterion(
  product: Product,
  need: Need,
  text: Texts,
): Criterion {
  const required = requiredCertifications(need);
  const label = text.labels.certifications;
  const owned = normalize((product.certifications ?? []).join(' '));
  const shown = product.certifications?.length
    ? product.certifications.join(', ')
    : text.noCertification;
  if (required.length === 0) {
    return {
      key: 'certifications',
      label,
      ok: true,
      detail: text.noRequirement(shown),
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
        ? text.certified(required.join(', '), shown)
        : text.missing(required.join(', '), missing.join(', ')),
  };
}

// --- Évaluation ---

export function evaluate(
  product: Product,
  need: Need,
  lang: Lang = 'fr',
): Compatibility {
  const text = TEXTS[lang];
  const criteria: Criterion[] = [
    {
      key: 'universe',
      label: text.labels.universe,
      ok: product.universe === need.universe,
      detail:
        product.universe === need.universe
          ? text.sameUniverse
          : text.otherUniverse,
    },
    applicationCriterion(product, need, text, lang),
    allergenCriterion(product, need, text),
    certificationCriterion(product, need, text),
    {
      key: 'status',
      label: text.labels.status,
      ok: product.status !== 'restricted',
      detail:
        product.status === 'restricted'
          ? text.restricted(product.statusNote)
          : product.status === 'development'
            ? text.development
            : text.available,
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
