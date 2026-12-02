// Libellés de l'interface (repris des wireframes) et synthèse de l'écran 3,
// calculée dans le navigateur
import type {
  Adjustments,
  OrderStatus,
  Qualification,
  Status,
  Universe,
  UnmetReason,
} from './api';

export const UNIVERSE_LABELS: Record<Universe, string> = {
  flavor: 'Arômes alimentaires',
  fragrance: 'Parfums',
};

export const PROFILE_LABELS: Record<Universe, string> = {
  flavor: 'Profil aromatique',
  fragrance: 'Profil olfactif',
};

// Le statut d'une référence, en tag sur sa carte quand il limite
// l'échantillon ou la commande : « Disponible » ne s'affiche pas (#66)
export const PRODUCT_STATUS_TAGS: Record<'restricted' | 'development', string> =
  {
    restricted: 'Diffusion restreinte',
    development: 'En développement',
  };

export const STATUS_LABELS: Record<Status, string> = {
  draft: 'Brouillon',
  brief_validated: 'Brief validé',
  sample_preparing: 'Échantillon en préparation',
  shipped: 'Expédié',
  testing: 'Test en cours',
  validated: 'Version validée',
  ordered: 'Commandé',
  expert_requested: 'Expert demandé',
};

// La frise de l'écran 4, dans l'ordre, avec le texte d'une étape à venir
export const TIMELINE: { status: Status; label: string; waiting: string }[] = [
  { status: 'brief_validated', label: 'Brief validé', waiting: 'À venir' },
  {
    status: 'sample_preparing',
    label: 'Échantillon en préparation',
    waiting: 'Après commande',
  },
  { status: 'shipped', label: 'Expédié', waiting: 'À venir' },
  { status: 'testing', label: 'Test en cours', waiting: 'Après réception' },
  {
    status: 'validated',
    label: 'Version validée',
    waiting: 'Après votre avis',
  },
  { status: 'ordered', label: 'Commandé', waiting: 'Après validation' },
];

// Politique de la FAQ Data : V1 à V3 incluses, 350 € à partir de la V4
export const FREE_VERSIONS = 3;
export const VERSION_FEE_EUR = 350;

// Les deux univers du premier écran (ADR 0010 et 0018). Les noms de
// divisions Givaudan restent en anglais.
export const UNIVERSE_CARDS: {
  universe: Universe;
  eyebrow: string;
  division: string;
  text: string;
  image: string;
}[] = [
  {
    universe: 'flavor',
    eyebrow: 'Arômes · Alimentaire et boissons',
    division: 'Taste & Wellbeing',
    text: 'Un arôme pour votre boisson, votre snack ou votre recette.',
    image: '/img/taste-wellbeing.jpg',
  },
  {
    universe: 'fragrance',
    eyebrow: 'Parfums · Beauté et maison',
    division: 'Fragrance & Beauty',
    text: "Une senteur pour vos cosmétiques, vos savons ou vos produits d'entretien.",
    image: '/img/fragrance-beauty.jpg',
  },
];

// « Besoin d'inspiration ? » : un libellé court, et le brief complet qu'il insère
export const EXAMPLES: Record<Universe, { label: string; brief: string }[]> = {
  flavor: [
    {
      label: 'Un shake protéiné vanille-caramel',
      brief:
        'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
    },
    {
      label: 'Une boisson énergisante au gingembre',
      brief:
        'Une boisson fonctionnelle aux agrumes avec une pointe de gingembre, très rafraîchissante',
    },
    {
      label: 'Un yaourt à la fraise',
      brief: 'Un yaourt à la fraise au goût naturel, frais et fruité',
    },
    {
      label: 'Une eau pétillante zéro sucre',
      brief: 'Une eau pétillante aux agrumes, sans sucre, acidulée et légère',
    },
  ],
  fragrance: [
    {
      label: 'Une senteur premium pour un savon',
      brief:
        'Une senteur premium, douce et légèrement musquée, pour des savons artisanaux',
    },
    {
      label: 'Un parfum boisé',
      brief: 'Un parfum boisé élégant, pas trop sec, pour un gel douche',
    },
    {
      label: 'Une lessive écologique',
      brief:
        'Une lessive écologique au parfum de linge propre qui dure longtemps',
    },
    {
      label: 'Un soin pour peaux sensibles',
      brief: 'Une crème visage pour peaux sensibles, parfum très léger',
    },
  ],
};

// La première question de l'assistant : le produit final, ajouté au brief
// envoyé au classement (« Autre » n'ajoute rien)
export const PRODUCT_TYPES: Record<Universe, string[]> = {
  flavor: [
    'Boisson protéinée',
    'Boisson sans sucre',
    'Produit laitier',
    'Biscuit ou confiserie',
    'Autre',
  ],
  fragrance: [
    'Savon ou gel douche',
    'Lessive ou entretien',
    'Bougie ou parfum d’ambiance',
    'Soin du visage',
    'Autre',
  ],
};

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

export function sceneNotes(profile: string): { name: string; style: string }[] {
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
      return {
        name: name.charAt(0).toUpperCase() + name.slice(1),
        style: `${SHAPES[index % SHAPES.length]}; background: radial-gradient(circle at 35% 30%, ${light} 0%, ${dark} 100%)`,
      };
    });
}

type Level = { value: string; label: string; line: string };
export type Setting = {
  key: keyof Adjustments;
  title: string;
  ends: [string, string];
  levels: [Level, Level, Level];
};

// Les 3 réglages de l'écran 3, 3 niveaux chacun (schéma Adjustments). Ils sont
// indépendants : ce sont des orientations pour l'aromaticien ou le parfumeur,
// pas des dosages, donc rien à répartir ni de total à atteindre (ADR 0016).
// Les clés sont communes ; les mots changent avec l'univers (ADR 0010).
const NATURALNESS: Setting = {
  key: 'naturalness',
  title: 'Naturalité',
  ends: ['Sans préférence', 'Prioritaire'],
  levels: [
    {
      value: 'none',
      label: 'Sans préférence',
      line: 'Pas de préférence sur la naturalité',
    },
    {
      value: 'moderate',
      label: 'Modérée',
      line: 'Une préférence modérée pour la naturalité',
    },
    {
      value: 'high',
      label: 'Élevée',
      line: 'Une forte préférence pour la naturalité',
    },
  ],
};

const SETTINGS: Record<Universe, Setting[]> = {
  flavor: [
    {
      key: 'temperature',
      title: 'Frais / Gourmand',
      ends: ['Frais', 'Gourmand'],
      levels: [
        {
          value: 'fresh',
          label: 'Plutôt frais',
          line: 'Un goût plutôt frais et désaltérant',
        },
        { value: 'balanced', label: 'Équilibré', line: 'Un goût équilibré' },
        {
          value: 'warm',
          label: 'Plutôt gourmand',
          line: 'Un goût plutôt gourmand (vanille, caramel, biscuit)',
        },
      ],
    },
    {
      key: 'sweetness',
      title: 'Sucrosité perçue',
      ends: ['Discrète', 'Prononcée'],
      levels: [
        {
          value: 'discreet',
          label: 'Discrète',
          line: 'Une sucrosité perçue discrète',
        },
        {
          value: 'moderate',
          label: 'Modérée',
          line: 'Une sucrosité perçue modérée',
        },
        {
          value: 'pronounced',
          label: 'Prononcée',
          line: 'Une sucrosité perçue prononcée',
        },
      ],
    },
    NATURALNESS,
  ],
  fragrance: [
    {
      key: 'temperature',
      title: 'Frais / Chaud',
      ends: ['Frais', 'Chaud'],
      levels: [
        {
          value: 'fresh',
          label: 'Plutôt frais',
          line: 'Une senteur plutôt fraîche',
        },
        {
          value: 'balanced',
          label: 'Équilibré',
          line: 'Une senteur équilibrée',
        },
        {
          value: 'warm',
          label: 'Plutôt chaud',
          line: 'Une senteur plutôt chaude (bois, ambre, vanille)',
        },
      ],
    },
    {
      key: 'sweetness',
      title: 'Intensité',
      ends: ['Discrète', 'Prononcée'],
      levels: [
        {
          value: 'discreet',
          label: 'Discrète',
          line: 'Un parfum discret, proche de la peau',
        },
        { value: 'moderate', label: 'Modérée', line: 'Un parfum modéré' },
        {
          value: 'pronounced',
          label: 'Prononcée',
          line: 'Un parfum prononcé, qui se remarque',
        },
      ],
    },
    NATURALNESS,
  ],
};

export const settingsFor = (universe: Universe): Setting[] =>
  SETTINGS[universe];

export const DEFAULT_ADJUSTMENTS: Required<Adjustments> = {
  temperature: 'balanced',
  sweetness: 'moderate',
  naturalness: 'moderate',
};

export const levelIndex = (setting: Setting, value: string): number =>
  Math.max(
    0,
    setting.levels.findIndex((level) => level.value === value),
  );

// Les 4 questions de l'écran 3 (ADR 0016). Elles décident de l'offre
// d'échantillon : marché autorisé, volume et échéance du projet.
export type Question = {
  key: keyof Qualification;
  // Libellé court de la synthèse
  short: string;
  title: string;
  help: string;
  options: { value: string; label: string }[];
};

const MARKET_QUESTION: Question = {
  key: 'market',
  short: 'Premier marché',
  title: 'Où vendrez-vous ce produit en premier ?',
  help: "Chaque référence n'est autorisée que sur certains marchés.",
  options: [
    { value: 'France', label: 'France' },
    { value: 'Belgique', label: 'Belgique' },
    { value: 'Allemagne', label: 'Allemagne' },
    { value: 'Italie', label: 'Italie' },
    { value: 'Pays-Bas', label: 'Pays-Bas' },
    { value: 'Espagne', label: 'Espagne' },
    { value: 'other', label: 'Autre pays' },
  ],
};

const volumeQuestion = (what: string): Question => ({
  key: 'volume',
  short: 'Volume annuel',
  title: `Quel volume ${what} par an, une fois votre produit lancé ?`,
  help: "Un ordre de grandeur suffit : il nous aide à préparer l'échantillon adapté.",
  options: [
    { value: 'lt20', label: 'Moins de 20 kg' },
    { value: '20to100', label: '20 à 100 kg' },
    { value: 'gt100', label: 'Plus de 100 kg' },
    { value: 'unknown', label: 'Je ne sais pas encore' },
  ],
});

const LAUNCH_QUESTION: Question = {
  key: 'launch',
  short: 'Lancement',
  title: 'Quand pensez-vous lancer ?',
  help: 'Votre échéance détermine la priorité de votre projet.',
  options: [
    { value: 'lt6m', label: 'Dans moins de 6 mois' },
    { value: '6to12m', label: 'Dans 6 à 12 mois' },
    { value: 'none', label: 'Pas de date fixée' },
  ],
};

const QUESTIONS: Record<Universe, Question[]> = {
  flavor: [
    MARKET_QUESTION,
    volumeQuestion("d'arôme"),
    LAUNCH_QUESTION,
    {
      key: 'constraint',
      short: 'Contrainte prioritaire',
      title: 'Quelle contrainte compte le plus pour votre recette ?',
      help: "L'aromaticien la vérifie en priorité sur l'échantillon.",
      options: [
        { value: 'no_sugar', label: 'Sans sucre ajouté' },
        {
          value: 'stability',
          label: 'Stable dans ma base (protéines, chaleur, pH)',
        },
        { value: 'low_acidity', label: 'Faible acidité' },
        { value: 'none', label: 'Aucune en particulier' },
      ],
    },
  ],
  fragrance: [
    MARKET_QUESTION,
    volumeQuestion('de parfum'),
    LAUNCH_QUESTION,
    {
      key: 'constraint',
      short: 'Contrainte prioritaire',
      title: 'Quelle contrainte compte le plus pour votre produit ?',
      help: "Le parfumeur la vérifie en priorité sur l'échantillon.",
      options: [
        { value: 'allergens', label: "Peu d'allergènes à déclarer" },
        { value: 'longevity', label: 'Bonne tenue dans le produit' },
        { value: 'none', label: 'Aucune en particulier' },
      ],
    },
  ],
};

export const questionsFor = (universe: Universe): Question[] =>
  QUESTIONS[universe];

// Ce que la phrase du client dit déjà : l'assistant ne repose pas la question
// (critique du jury : « questions trop génériques »). Simple lecture de mots,
// sans LLM ni appel réseau ; le client corrige à l'étape Affinage.
const PRODUCT_WORDS: Record<Universe, [RegExp, string][]> = {
  flavor: [
    [/prot[ée]in|shake|sportif/, 'Boisson protéinée'],
    [/(boisson|soda|eau|limonade).*(sans sucre|z[ée]ro)/, 'Boisson sans sucre'],
    [
      /yaourt|skyr|lait(?!ier)|fromage|dessert lact|cr[èe]me dessert/,
      'Produit laitier',
    ],
    [
      /biscuit|cookie|confiserie|bonbon|g[âa]teau|barre/,
      'Biscuit ou confiserie',
    ],
  ],
  fragrance: [
    [/savon|gel douche|douche|bain/, 'Savon ou gel douche'],
    [
      /lessive|adoucissant|entretien|nettoyant|vaisselle|linge/,
      'Lessive ou entretien',
    ],
    [
      /bougie|ambiance|diffuseur|brume d.int[ée]rieur/,
      'Bougie ou parfum d’ambiance',
    ],
    [
      /visage|s[ée]rum|cr[èe]me (de jour|de nuit|hydratante)|soin/,
      'Soin du visage',
    ],
  ],
};

const CONSTRAINT_WORDS: Record<Universe, [RegExp, string][]> = {
  flavor: [
    [
      /sans sucre|z[ée]ro sucre|0 ?% (de )?sucre|all[ée]g[ée] en sucre/,
      'no_sugar',
    ],
    [/stab|uht|cuisson|chaleur|\bph\b/, 'stability'],
    [
      /(peu|faible|sans|moins) d.acidit|pas trop acide|peu acide/,
      'low_acidity',
    ],
  ],
  fragrance: [
    [/allerg[èe]ne|hypoallerg|peau(x)? sensible/, 'allergens'],
    [/tenue|longtemps|longue dur[ée]e|r[ée]manen|qui dure/, 'longevity'],
  ],
};

const COUNTRY_WORDS: [RegExp, string][] = [
  [/\bfrance\b|fran[çc]ais/, 'France'],
  [/belgique|belge/, 'Belgique'],
  [/allemagne|allemand/, 'Allemagne'],
  [/italie|italien/, 'Italie'],
  [/pays-bas|hollande|n[ée]erlandais/, 'Pays-Bas'],
  [/espagne|espagnol/, 'Espagne'],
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
  const volume = /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|t\b|tonnes?)/.exec(said);
  if (volume) {
    const kg =
      Number(volume[1].replace(',', '.')) *
      (volume[2].startsWith('k') ? 1 : 1000);
    answers.volume = kg < 20 ? 'lt20' : kg <= 100 ? '20to100' : 'gt100';
  }

  // « dans 4 mois », « d'ici 9 mois »
  const months = /(\d+)\s*mois/.exec(said);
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
  return questionsFor(universe)
    .find((question) => question.key === key)
    ?.options.find((option) => option.value === value)?.label;
}

// Synthèse en temps réel : une ligne par réglage, puis une par réponse, sans
// appel réseau
export const synthesisLines = (
  universe: Universe,
  adjustments: Required<Adjustments>,
  qualification: Qualification,
): string[] => [
  ...settingsFor(universe).map(
    (setting) =>
      setting.levels[levelIndex(setting, adjustments[setting.key])].line,
  ),
  ...questionsFor(universe).flatMap((question) => {
    const answer = question.options.find(
      (option) => option.value === qualification[question.key],
    );
    return answer ? [`${question.short} : ${answer.label}`] : [];
  }),
];

const DATE = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
});

export const formatDate = (iso: string): string =>
  // Une date seule (AAAA-MM-JJ) est lue à midi pour éviter un décalage de
  // fuseau ; « 1 décembre » s'écrit « 1er décembre »
  DATE.format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)).replace(
    /^1 /,
    '1er ',
  );

const TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
});

// « 30 novembre à 14:02 »
export const formatDateTime = (iso: string): string =>
  `${formatDate(iso)} à ${TIME.format(new Date(iso))}`;

// Raison principale d'un besoin non couvert (ADR 0020), dite au client
export const UNMET_TEXT: Record<UnmetReason, string> = {
  allergen: 'les allergènes à déclarer ne respectent pas votre demande',
  certification: 'les certifications demandées manquent',
  application: 'elles ne sont pas conçues pour votre produit',
  status: 'elles sont en diffusion restreinte',
  no_match: 'aucune référence du catalogue ne répond à votre demande',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  confirmed: 'Confirmée',
  preparing: 'En préparation',
  producing: 'En production',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

const EUROS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});

export const formatEuros = (value: number): string => EUROS.format(value);

export const formatKg = (value: number): string =>
  `${new Intl.NumberFormat('fr-FR').format(value)} kg`;
