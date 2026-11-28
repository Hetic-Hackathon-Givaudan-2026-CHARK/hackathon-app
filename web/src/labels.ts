// Libellés de l'interface (repris des wireframes) et synthèse de l'écran 3,
// calculée dans le navigateur
import type {
  Adjustments,
  OrderStatus,
  Qualification,
  Status,
  Universe,
} from './api';

export const UNIVERSE_LABELS: Record<Universe, string> = {
  flavor: 'Arômes alimentaires',
  fragrance: 'Parfums',
};

export const PROFILE_LABELS: Record<Universe, string> = {
  flavor: 'Profil aromatique',
  fragrance: 'Profil olfactif',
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

// « Pour vous inspirer » : un libellé court, et le brief complet qu'il insère
export const EXAMPLES: { label: string; brief: string }[] = [
  {
    label: 'Une boisson protéinée vanille',
    brief:
      'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
  },
  {
    label: 'Une boisson aux agrumes',
    brief:
      'Une boisson fonctionnelle aux agrumes avec une pointe de gingembre, très rafraîchissante',
  },
  {
    label: 'Un savon tout en douceur',
    brief:
      'Une senteur premium, douce et légèrement musquée, pour des savons artisanaux',
  },
  {
    label: 'Un parfum boisé',
    brief: 'Un parfum boisé élégant, pas trop sec, pour un gel douche',
  },
];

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
  // Une date seule (AAAA-MM-JJ) est lue à midi pour éviter un décalage de fuseau
  DATE.format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));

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
