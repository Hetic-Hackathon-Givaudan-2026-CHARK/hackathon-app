// Libellés de l'interface (repris des wireframes) et synthèse de l'écran 3,
// calculée dans le navigateur. Chaque libellé passe par t() au moment où il
// s'affiche, dans la langue choisie (ADR 0025).
import { locale, N_, t } from './i18n';
import type {
  Adjustments,
  OrderStatus,
  Qualification,
  Sensory,
  Status,
  StyleKey,
  Universe,
  UnmetReason,
} from './api';

// Tables en français, partagées avec CHARK Intelligence (interne, en
// français) : le parcours client les traduit à l'affichage
export const UNIVERSE_LABELS: Record<Universe, string> = {
  flavor: N_('Arômes alimentaires'),
  fragrance: N_('Parfums'),
};

export const STATUS_LABELS: Record<Status, string> = {
  draft: N_('Brouillon'),
  brief_validated: N_('Brief validé'),
  sample_preparing: N_('Échantillon en préparation'),
  shipped: N_('Expédié'),
  testing: N_('Test en cours'),
  validated: N_('Version validée'),
  ordered: N_('Commandé'),
  expert_requested: N_('Expert demandé'),
};

export const universeLabel = (universe: Universe): string =>
  t(UNIVERSE_LABELS[universe]);

export const statusLabel = (status: Status): string => t(STATUS_LABELS[status]);

export const profileLabel = (universe: Universe): string =>
  universe === 'flavor' ? t('Profil aromatique') : t('Profil olfactif');

// Le statut d'une référence, en tag sur sa carte quand il limite
// l'échantillon ou la commande : « Disponible » ne s'affiche pas (#66)
export const productStatusTag = (
  status: 'restricted' | 'development',
): string =>
  status === 'restricted' ? t('Diffusion restreinte') : t('En développement');

// La frise de l'écran 4, dans l'ordre, avec le texte d'une étape à venir
export const timelineSteps = (): {
  status: Status;
  label: string;
  waiting: string;
}[] => [
  {
    status: 'brief_validated',
    label: t('Brief validé'),
    waiting: t('À venir'),
  },
  {
    status: 'sample_preparing',
    label: t('Échantillon en préparation'),
    waiting: t('Après commande'),
  },
  { status: 'shipped', label: t('Expédié'), waiting: t('À venir') },
  {
    status: 'testing',
    label: t('Test en cours'),
    waiting: t('Après réception'),
  },
  {
    status: 'validated',
    label: t('Version validée'),
    waiting: t('Après votre avis'),
  },
  {
    status: 'ordered',
    label: t('Commandé'),
    waiting: t('Après validation'),
  },
];

// Politique de la FAQ Data : V1 à V3 incluses, 350 € à partir de la V4
export const FREE_VERSIONS = 3;
export const VERSION_FEE_EUR = 350;

// Les deux univers du premier écran (ADR 0010 et 0018). Les noms de
// divisions Givaudan restent en anglais.
export const universeCards = (): {
  universe: Universe;
  eyebrow: string;
  division: string;
  text: string;
  image: string;
}[] => [
  {
    universe: 'flavor',
    eyebrow: t('Arômes · Alimentaire et boissons'),
    division: divisionOf('flavor'),
    text: t('Un arôme pour votre boisson, votre snack ou votre recette.'),
    image: '/img/taste-wellbeing.jpg',
  },
  {
    universe: 'fragrance',
    eyebrow: t('Parfums · Beauté et maison'),
    division: divisionOf('fragrance'),
    text: t(
      "Une senteur pour vos cosmétiques, vos savons ou vos produits d'entretien.",
    ),
    image: '/img/fragrance-beauty.jpg',
  },
];

// Le nom de la division Givaudan d'un univers, en anglais (badge, #76)
export const divisionOf = (universe: Universe): string =>
  universe === 'flavor' ? 'Taste & Wellbeing' : 'Fragrance & Beauty';

// « Besoin d'inspiration ? » : un libellé court, et le brief complet qu'il
// insère, dans la langue du client
export const examples = (
  universe: Universe,
): { label: string; brief: string }[] =>
  universe === 'flavor'
    ? [
        {
          label: t('Un shake protéiné vanille-caramel'),
          brief: t(
            'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
          ),
        },
        {
          label: t('Une boisson énergisante au gingembre'),
          brief: t(
            'Une boisson fonctionnelle aux agrumes avec une pointe de gingembre, très rafraîchissante',
          ),
        },
        {
          label: t('Un yaourt à la fraise'),
          brief: t('Un yaourt à la fraise au goût naturel, frais et fruité'),
        },
      ]
    : [
        {
          label: t('Une senteur premium pour un savon'),
          brief: t(
            'Une senteur premium, douce et légèrement musquée, pour des savons artisanaux',
          ),
        },
        {
          label: t('Un parfum boisé'),
          brief: t('Un parfum boisé élégant, pas trop sec, pour un gel douche'),
        },
        {
          label: t('Une lessive écologique'),
          brief: t(
            'Une lessive écologique au parfum de linge propre qui dure longtemps',
          ),
        },
      ];

// La première question de l'assistant : le produit final, ajouté au brief
// envoyé au classement (« Autre » n'ajoute rien). La valeur reste en
// français : l'API la compare aux applications du catalogue (ADR 0020).
export const PRODUCT_TYPES: Record<Universe, string[]> = {
  flavor: [
    N_('Boisson protéinée'),
    N_('Boisson sans sucre'),
    N_('Produit laitier'),
    N_('Biscuit ou confiserie'),
    N_('Autre'),
  ],
  fragrance: [
    N_('Savon ou gel douche'),
    N_('Lessive ou entretien'),
    N_('Bougie ou parfum d’ambiance'),
    N_('Soin du visage'),
    N_('Autre'),
  ],
};

export const productTypes = (
  universe: Universe,
): { value: string; label: string }[] =>
  PRODUCT_TYPES[universe].map((value) => ({ value, label: t(value) }));

// La scène des propositions (ADR 0018) : une forme et une couleur par note du
// profil de la référence, sans pourcentage inventé
const NOTE_COLORS: [RegExp, string, string][] = [
  [/vanill/, '#2b1d14', '#6e4a32'],
  [/caramel|tonka|ambre|amber/, '#7a4012', '#f6d3a1'],
  [/chocolat|cacao|noisette|café/, '#3b2416', '#a4744a'],
  [/lait|crème|crem|musc|coco|monoï|biscuit/, '#c9bfae', '#ffffff'],
  [
    /citron|yuzu|bergamote|mandarine|agrume|zeste|pamplemousse/,
    '#c9a10f',
    '#fff3a6',
  ],
  [/mangue|pêche|abricot|passion|orange|oranger/, '#c76a1c', '#ffd39a'],
  [/fraise|framboise|cerise|cassis|fruits rouges|rouge/, '#8f1d2c', '#f29aa6'],
  [/menthe|thé|matcha|vert|gingembre|feuille/, '#3e6b2e', '#cfe8b8'],
  [/rose|pivoine|fleur|floral|jasmin/, '#a0456a', '#f6cadb'],
  [/santal|cèdre|bois|vétiver|fumé/, '#5a3b23', '#c79a6b'],
  [/lavande|aromatique/, '#5b4a8f', '#d8cdf2'],
  [/marin|sel|algue|aquatique/, '#2f5f7a', '#bfe1ef'],
  [/pomme/, '#5c8a2a', '#e0f2b6'],
];

const SHAPES = [
  'border-radius: 999px; width: 46px; height: 150px; transform: rotate(-18deg)',
  'border-radius: 50% 50% 50% 8%; width: 120px; height: 120px; transform: rotate(-45deg)',
  'border-radius: 50%; width: 96px; height: 96px',
  'border-radius: 24%; width: 78px; height: 78px; transform: rotate(12deg)',
];

// Les visuels 3D de l'équipe produit (ADR 0029, #81 puis #107), dans
// web/public/img/ingredients : la première ligne qui reconnaît la note
// l'emporte. Une note sans visuel garde sa forme.
const NOTE_VISUALS: [RegExp, string][] = [
  [/vanill/, 'vanille'],
  [/miel/, 'miel'],
  [/café|expresso|espresso|moka/, 'cafe'],
  [/chocolat|cacao/, 'chocolat'],
  [/pralin|noisette|pâte à tartiner|gianduja/, 'pate-a-tartiner'],
  [/yaourt|yog/, 'yaourt'],
  [/crèm|crem/, 'creme'],
  [/\blait|lact/, 'lait'],
  [/menthe/, 'menthe'],
  [/cannelle/, 'cannelle'],
  [/coco|monoï|monoi/, 'coco'],
  [/banane/, 'banane'],
  // #107 : un visuel par ingrédient principal des références qui n'en
  // avaient pas. « Citron vert » passe avant « citron », et « thé matcha »
  // avant « thé vert ».
  [/mangue|passion/, 'mangue-passion'],
  [/pêche|abricot/, 'peche-abricot'],
  [/fraise/, 'fraise'],
  [/cerise/, 'cerise'],
  [/amande/, 'amande'],
  [/beurre/, 'beurre'],
  [/fleur de sel|^sel$/, 'fleur-de-sel'],
  [/citron vert/, 'citron-vert'],
  [/yuzu|citron/, 'citron-yuzu'],
  [/bergamote|mandarine|pamplemousse|agrume/, 'agrumes'],
  [/matcha/, 'matcha'],
  [/thé vert/, 'the-vert'],
  [/protéine/, 'proteine'],
  [/fumé|grillé|barbecue/, 'fumee'],
  [/rose|pivoine/, 'rose'],
  [/fleur d.oranger|néroli/, 'fleur-oranger'],
  [/lavande/, 'lavande'],
  [/coton|linge/, 'linge'],
  [/marin|algue/, 'marin'],
  [/ambre/, 'ambre'],
  [/vétiver/, 'vetiver'],
  [/santal|cèdre|bois/, 'santal'],
];

export type SceneNote = {
  name: string;
  style: string;
  // La couleur seule, pour une petite pastille (catalogue, #94)
  background: string;
  image?: string;
};

export function sceneNotes(profile: string): SceneNote[] {
  // Un même visuel ne revient pas deux fois dans une scène (« noisette » et
  // « praliné ») : la seconde note garde sa forme
  const used = new Set<string>();
  return profile
    .split(',')
    .map((note) => note.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((name, index) => {
      const lower = name.toLowerCase();
      const [, dark, light] = NOTE_COLORS.find(([pattern]) =>
        pattern.test(lower),
      ) ?? [null, '#9c7034', '#ecd3a6'];
      const visual = NOTE_VISUALS.find(([pattern]) => pattern.test(lower))?.[1];
      const image = visual && !used.has(visual) ? visual : undefined;
      if (image) used.add(image);
      const background = `radial-gradient(circle at 35% 30%, ${light} 0%, ${dark} 100%)`;
      return {
        name: name.charAt(0).toUpperCase() + name.slice(1),
        style: `${SHAPES[index % SHAPES.length]}; background: ${background}`,
        background,
        ...(image && { image: `/img/ingredients/${image}.png` }),
      };
    });
}

type Level = { value: number; label: string; line: string };
export type Setting = {
  key: StyleKey;
  title: string;
  ends: [string, string];
  levels: Level[];
};

// Les 3 réglages de style de l'affinage, sur cinq crans (ADR 0036). Ils sont
// indépendants : ce sont des orientations pour l'aromaticien ou le parfumeur,
// pas des dosages, donc rien à répartir entre eux (ADR 0016). Les clés sont
// communes ; les mots changent avec l'univers (ADR 0010).
const levels = (labels: string[], lines: string[]): Level[] =>
  labels.map((label, index) => ({
    value: index + 1,
    label,
    line: lines[index],
  }));

// Les cinq crans d'une note ou d'une intensité (#106)
export const intensityLabels = (): string[] => [
  t('Très discrète'),
  t('Discrète'),
  t('Modérée'),
  t('Prononcée'),
  t('Intense'),
];

const naturalness = (): Setting => ({
  key: 'naturalness',
  title: t('Naturalité'),
  ends: [t('Sans préférence'), t('Prioritaire')],
  levels: levels(
    [
      t('Sans préférence'),
      t('Légère'),
      t('Modérée'),
      t('Forte'),
      t('Prioritaire'),
    ],
    [
      t('Pas de préférence sur la naturalité'),
      t('Une légère préférence pour la naturalité'),
      t('Une préférence modérée pour la naturalité'),
      t('Une forte préférence pour la naturalité'),
      t('La naturalité en priorité'),
    ],
  ),
});

export const settingsFor = (universe: Universe): Setting[] =>
  universe === 'flavor'
    ? [
        {
          key: 'temperature',
          title: t('Frais / Gourmand'),
          ends: [t('Frais'), t('Gourmand')],
          levels: levels(
            [
              t('Très frais'),
              t('Plutôt frais'),
              t('Équilibré'),
              t('Plutôt gourmand'),
              t('Très gourmand'),
            ],
            [
              t('Un goût très frais et désaltérant'),
              t('Un goût plutôt frais et désaltérant'),
              t('Un goût équilibré'),
              t('Un goût plutôt gourmand (vanille, caramel, biscuit)'),
              t('Un goût très gourmand (vanille, caramel, biscuit)'),
            ],
          ),
        },
        {
          key: 'sweetness',
          title: t('Sucrosité perçue'),
          ends: [t('Discrète'), t('Prononcée')],
          levels: levels(intensityLabels(), [
            t('Une sucrosité perçue très discrète'),
            t('Une sucrosité perçue discrète'),
            t('Une sucrosité perçue modérée'),
            t('Une sucrosité perçue prononcée'),
            t('Une sucrosité perçue intense'),
          ]),
        },
        naturalness(),
      ]
    : [
        {
          key: 'temperature',
          title: t('Frais / Chaud'),
          ends: [t('Frais'), t('Chaud')],
          levels: levels(
            [
              t('Très frais'),
              t('Plutôt frais'),
              t('Équilibré'),
              t('Plutôt chaud'),
              t('Très chaud'),
            ],
            [
              t('Une senteur très fraîche'),
              t('Une senteur plutôt fraîche'),
              t('Une senteur équilibrée'),
              t('Une senteur plutôt chaude (bois, ambre, vanille)'),
              t('Une senteur très chaude (bois, ambre, vanille)'),
            ],
          ),
        },
        {
          key: 'sweetness',
          title: t('Intensité'),
          ends: [t('Discrète'), t('Prononcée')],
          levels: levels(intensityLabels(), [
            t('Un parfum très discret, à peine perceptible'),
            t('Un parfum discret, proche de la peau'),
            t('Un parfum modéré'),
            t('Un parfum prononcé, qui se remarque'),
            t('Un parfum intense, qui porte loin'),
          ]),
        },
        naturalness(),
      ];

// Tous les réglages : les trois curseurs de style et les notes
export type AllAdjustments = Required<Pick<Adjustments, StyleKey>> & {
  notes: Record<string, number>;
};

// Le milieu : le cran 3 de chaque curseur
export const DEFAULT_ADJUSTMENTS: AllAdjustments = {
  temperature: 3,
  sweetness: 3,
  naturalness: 3,
  notes: {},
};

// ADR 0032 : sans réglage enregistré, chaque curseur part du cran de la
// référence choisie, que l'API calcule (start) ; chaque note, du cran que
// l'API donne (3, « comme dans la référence »)
export function startingAdjustments(sensory?: Sensory): Adjustments {
  const start: Adjustments = {};
  for (const axis of sensory?.axes ?? []) {
    if (axis.slider && axis.start) start[axis.slider] = axis.start;
  }
  if (sensory?.notes?.length) {
    start.notes = Object.fromEntries(
      sensory.notes.map(({ name, level }) => [name, level]),
    );
  }
  return start;
}

// Les réglages d'un projet : ceux que le client a enregistrés, sinon le
// départ de la référence, sinon le milieu
export const adjustmentsOf = (project: {
  sensory?: Sensory;
  adjustments?: Adjustments;
}): AllAdjustments => {
  const start = startingAdjustments(project.sensory);
  return {
    ...DEFAULT_ADJUSTMENTS,
    ...start,
    ...project.adjustments,
    notes: { ...start.notes, ...project.adjustments?.notes },
  };
};

// L'indice du cran (0 à 4) d'une valeur de 1 à 5
export const levelIndex = (setting: Setting, value: number): number =>
  Math.min(setting.levels.length - 1, Math.max(0, Math.round(value) - 1));

// ADR 0036 : la taille d'une sphère suit le poids relatif perçu de sa note,
// la part de son cran dans la somme des crans. Une note à la moyenne garde sa
// taille ; l'aire suit le poids.
export function noteScales(levels: number[]): number[] {
  const total = levels.reduce((sum, level) => sum + level, 0);
  if (total === 0) return levels.map(() => 1);
  return levels.map((level) =>
    Math.min(1.6, Math.max(0.6, Math.sqrt((level * levels.length) / total))),
  );
}

// Les questions de l'ADR 0016 encore posées. Elles décident de l'offre
// d'échantillon : marché autorisé, volume et échéance du projet. Les valeurs
// restent les mêmes dans toutes les langues ; seuls les libellés changent.
export type Question = {
  key: keyof Qualification;
  // Libellé court de la synthèse
  short: string;
  title: string;
  help: string;
  options: { value: string; label: string }[];
};

const marketQuestion = (): Question => ({
  key: 'market',
  short: t('Premier marché'),
  title: t('Où vendrez-vous ce produit en premier ?'),
  help: t("Chaque référence n'est autorisée que sur certains marchés."),
  options: [
    { value: 'France', label: t('France') },
    { value: 'Belgique', label: t('Belgique') },
    { value: 'Allemagne', label: t('Allemagne') },
    { value: 'Italie', label: t('Italie') },
    { value: 'Pays-Bas', label: t('Pays-Bas') },
    { value: 'Espagne', label: t('Espagne') },
    { value: 'other', label: t('Autre pays') },
  ],
});

const volumeQuestion = (universe: Universe): Question => ({
  key: 'volume',
  short: t('Volume annuel'),
  title:
    universe === 'flavor'
      ? t("Quel volume d'arôme par an, une fois votre produit lancé ?")
      : t('Quel volume de parfum par an, une fois votre produit lancé ?'),
  help: t(
    "Un ordre de grandeur suffit : il nous aide à préparer l'échantillon adapté.",
  ),
  options: [
    { value: 'lt20', label: t('Moins de 20 kg') },
    { value: '20to100', label: t('20 à 100 kg') },
    { value: 'gt100', label: t('Plus de 100 kg') },
    { value: 'unknown', label: t('Je ne sais pas encore') },
  ],
});

const launchQuestion = (): Question => ({
  key: 'launch',
  short: t('Lancement'),
  title: t('Quand pensez-vous lancer ?'),
  help: t('Votre échéance détermine la priorité de votre projet.'),
  options: [
    { value: 'lt6m', label: t('Dans moins de 6 mois') },
    { value: '6to12m', label: t('Dans 6 à 12 mois') },
    { value: 'none', label: t('Pas de date fixée') },
  ],
});

export const questionsFor = (universe: Universe): Question[] => [
  marketQuestion(),
  volumeQuestion(universe),
  launchQuestion(),
];

// La contrainte prioritaire de l'ADR 0016 n'est plus posée : les questions
// du pack Data la remplacent (ADR 0030). Elle reste lisible dans les projets
// plus anciens.
const constraintQuestion = (universe: Universe): Question =>
  universe === 'flavor'
    ? {
        key: 'constraint',
        short: t('Contrainte prioritaire'),
        title: t('Quelle contrainte compte le plus pour votre recette ?'),
        help: t("L'aromaticien la vérifie en priorité sur l'échantillon."),
        options: [
          { value: 'no_sugar', label: t('Sans sucre ajouté') },
          {
            value: 'stability',
            label: t('Stable dans ma base (protéines, chaleur, pH)'),
          },
          { value: 'low_acidity', label: t('Faible acidité') },
          { value: 'none', label: t('Aucune en particulier') },
        ],
      }
    : {
        key: 'constraint',
        short: t('Contrainte prioritaire'),
        title: t('Quelle contrainte compte le plus pour votre produit ?'),
        help: t("Le parfumeur la vérifie en priorité sur l'échantillon."),
        options: [
          { value: 'allergens', label: t("Peu d'allergènes à déclarer") },
          { value: 'longevity', label: t('Bonne tenue dans le produit') },
          { value: 'none', label: t('Aucune en particulier') },
        ],
      };

// Ce que la phrase du client dit déjà : l'assistant ne repose pas la question
// (critique du jury : « questions trop génériques »). Simple lecture de mots,
// sans LLM ni appel réseau ; le client corrige à l'étape Affinage.
// Les mots sont lus en français, en anglais et en allemand (ADR 0025).
const PRODUCT_WORDS: Record<Universe, [RegExp, string][]> = {
  flavor: [
    [/prot[ée]in|shake|sportif|eiwei(ss|ß)/, 'Boisson protéinée'],
    [
      /(boisson|soda|eau|limonade|drink|water|getr[äa]nk|wasser).*(sans sucre|z[ée]ro|sugar[- ]free|zuckerfrei|ohne zucker)|(sugar[- ]free|zuckerfrei).*(drink|water|soda|getr[äa]nk|wasser|limonade)/,
      'Boisson sans sucre',
    ],
    [
      /yaourt|skyr|lait(?!ier)|fromage|dessert lact|cr[èe]me dessert|yog(h)?urt|dairy|\bmilk|cheese|joghurt|milch|k[äa]se|quark/,
      'Produit laitier',
    ],
    [
      /biscuit|cookie|confiserie|bonbon|g[âa]teau|barre|confectioner|candy|\bcake|\bbars?\b|keks|geb[äa]ck|s[üu](ß|ss)war|riegel|kuchen/,
      'Biscuit ou confiserie',
    ],
  ],
  fragrance: [
    [
      /savon|gel douche|douche|bain|\bsoap|shower|\bbath|seife|dusch/,
      'Savon ou gel douche',
    ],
    [
      /lessive|adoucissant|entretien|nettoyant|vaisselle|linge|detergent|laundry|softener|cleaning|cleaner|waschmittel|weichsp[üu]ler|reiniger|sp[üu]lmittel|w[äa]sche/,
      'Lessive ou entretien',
    ],
    [
      /bougie|ambiance|diffuseur|brume d.int[ée]rieur|candle|home fragrance|diffuser|room spray|kerze|raumduft|diffusor/,
      'Bougie ou parfum d’ambiance',
    ],
    [
      /visage|s[ée]rum|cr[èe]me (de jour|de nuit|hydratante)|soin|facial|face (cream|care)|day cream|night cream|moisturi|gesicht|tagescreme|nachtcreme/,
      'Soin du visage',
    ],
  ],
};

const CONSTRAINT_WORDS: Record<Universe, [RegExp, string][]> = {
  flavor: [
    [
      /sans sucre|z[ée]ro sucre|0 ?% (de )?sucre|all[ée]g[ée] en sucre|sugar[- ]free|no (added )?sugar|zero sugar|low[- ]sugar|zuckerfrei|ohne zucker|zuckerreduziert/,
      'no_sugar',
    ],
    [/stab|uht|cuisson|chaleur|\bph\b|\bheat|baking|hitze|backen/, 'stability'],
    [
      /(peu|faible|sans|moins) d.acidit|pas trop acide|peu acide|low[- ]acid|less acid|not too acidic|wenig s[äa]ure|s[äa]urearm/,
      'low_acidity',
    ],
  ],
  fragrance: [
    [
      /allerg[èe]ne|hypoallerg|peau(x)? sensible|allergen|sensitive skin|empfindliche haut/,
      'allergens',
    ],
    [
      /tenue|longtemps|longue dur[ée]e|r[ée]manen|qui dure|long[- ]lasting|longevity|langanhaltend|haltbar/,
      'longevity',
    ],
  ],
};

const COUNTRY_WORDS: [RegExp, string][] = [
  [/\bfrance\b|fran[çc]ais|french|frankreich|franz[öo]sisch/, 'France'],
  [/belgique|belge|belgi(um|an|en|sch)/, 'Belgique'],
  [/allemagne|allemand|german|deutschland|deutsch/, 'Allemagne'],
  [/italie|italien|italy|italian/, 'Italie'],
  [
    /pays-bas|hollande|n[ée]erlandais|netherlands|dutch|holland|niederlande/,
    'Pays-Bas',
  ],
  [/espagne|espagnol|spain|spanish|spanien|spanisch/, 'Espagne'],
];

export type Understood = { productType?: string; answers: Qualification };

export function understand(universe: Universe, text: string): Understood {
  const said = text.toLowerCase();
  const first = (rules: [RegExp, string][]) =>
    rules.find(([pattern]) => pattern.test(said))?.[1];
  const answers: Qualification = {};

  const constraint = first(CONSTRAINT_WORDS[universe]);
  if (constraint) answers.constraint = constraint;
  const market = first(COUNTRY_WORDS);
  if (market) answers.market = market;

  // « 300 kg », « 2 tonnes », « 1,5 t » par an
  const volume =
    /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|t\b|tonnes?|tons?|tonnen)/.exec(said);
  if (volume) {
    const kg =
      Number(volume[1].replace(',', '.')) *
      (volume[2].startsWith('k') ? 1 : 1000);
    answers.volume = kg < 20 ? 'lt20' : kg <= 100 ? '20to100' : 'gt100';
  }

  // « dans 4 mois », « within 4 months », « in 4 Monaten »
  const months = /(\d+)\s*(mois|months?|monat)/.exec(said);
  if (months) {
    const count = Number(months[1]);
    if (count < 6) answers.launch = 'lt6m';
    else if (count <= 12) answers.launch = '6to12m';
  }

  return { productType: first(PRODUCT_WORDS[universe]), answers };
}

// Libellé d'une réponse de qualification, pour les récapitulatifs
export function qualificationLabel(
  universe: Universe,
  key: keyof Qualification,
  value: string | undefined,
): string | undefined {
  return [...questionsFor(universe), constraintQuestion(universe)]
    .find((question) => question.key === key)
    ?.options.find((option) => option.value === value)?.label;
}

// Synthèse en temps réel : une ligne par réglage, puis une par réponse, sans
// appel réseau
export const synthesisLines = (
  universe: Universe,
  adjustments: AllAdjustments,
  qualification: Qualification,
): string[] => [
  ...settingsFor(universe).map(
    (setting) =>
      setting.levels[levelIndex(setting, adjustments[setting.key])].line,
  ),
  ...notesLine(adjustments.notes),
  ...questionsFor(universe).flatMap((question) => {
    const answer = question.options.find(
      (option) => option.value === qualification[question.key],
    );
    return answer
      ? [t('{label} : {value}', { label: question.short, value: answer.label })]
      : [];
  }),
];

// ADR 0036 : l'équilibre des notes, dit seulement s'il s'écarte de la
// référence (une note qui n'est plus au cran 3)
function notesLine(notes: Record<string, number>): string[] {
  const entries = Object.entries(notes);
  if (entries.every(([, level]) => level === 3)) return [];
  const labels = intensityLabels();
  return [
    t('Équilibre des notes : {list}', {
      list: entries
        .map(
          ([name, level]) =>
            `${name} (${labels[Math.min(4, Math.max(0, level - 1))].toLowerCase()})`,
        )
        .join(', '),
    }),
  ];
}

// Dates et montants dans la langue choisie
export const formatDate = (iso: string): string => {
  // Une date seule (AAAA-MM-JJ) est lue à midi pour éviter un décalage de
  // fuseau ; en français, « 1 décembre » s'écrit « 1er décembre »
  const text = new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));
  return locale() === 'fr-FR' ? text.replace(/^1 /, '1er ') : text;
};

// « 30 novembre à 14:02 »
export const formatDateTime = (iso: string): string =>
  t('{date} à {time}', {
    date: formatDate(iso),
    time: new Intl.DateTimeFormat(locale(), {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso)),
  });

// Raison principale d'un besoin non couvert (ADR 0020), dite au client
export const unmetText = (reason: UnmetReason): string =>
  ({
    allergen: t('les allergènes à déclarer ne respectent pas votre demande'),
    certification: t('les certifications demandées manquent'),
    application: t('elles ne sont pas conçues pour votre produit'),
    status: t('elles sont en diffusion restreinte'),
    no_match: t('aucune référence du catalogue ne répond à votre demande'),
  })[reason];

export const orderStatusLabel = (status: OrderStatus): string =>
  ({
    confirmed: t('Confirmée'),
    preparing: t('En préparation'),
    producing: t('En production'),
    shipped: t('Expédiée'),
    delivered: t('Livrée'),
    cancelled: t('Annulée'),
  })[status];

export const formatEuros = (value: number): string =>
  new Intl.NumberFormat(locale(), {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(value);

export const formatKg = (value: number): string =>
  `${new Intl.NumberFormat(locale()).format(value)} kg`;
