// Types du catalogue et des propositions, et le texte par défaut d'une
// proposition quand le LLM n'en a pas rédigé (seed, propositions figées).
import type { Lang } from './i18n.js';

export type Universe = 'fragrance' | 'flavor';

export const UNIVERSES: readonly Universe[] = ['fragrance', 'flavor'];

export type ProductStatus = 'approved' | 'restricted' | 'development';

export const STATUS_LABELS: Record<ProductStatus, string> = {
  approved: 'Disponible',
  restricted: 'Diffusion restreinte',
  development: 'En développement',
};

export type Product = {
  id: string;
  reference: string;
  name: string;
  universe: Universe;
  family: string;
  profile: string;
  // Applications recommandées, séparées par des virgules
  application: string;
  badges: string[];
  // Fiche catalogue du jeu de données Data (v2)
  status?: ProductStatus;
  statusNote?: string;
  naturalness?: string;
  // Intensité de la fiche (faible, moyenne, forte) : axe du radar (ADR 0019)
  intensity?: string;
  // Allergènes à déclarer, tels que la fiche les écrit : critère de
  // compatibilité, jamais sur le radar (ADR 0020)
  allergens?: string;
  certifications?: string[];
  // ADR 0036 : la fourchette de dosage de la fiche (« 0,10 à 0,20 % »)
  dosage?: string;
  priceEurKg?: number;
  moqKg?: number;
  leadTimeDays?: number;
  markets?: string[];
};

export type GlossaryEntry = { term: string; plain: string };

// Ce qui est stocké dans projects.propositions : le produit est relu dans le
// catalogue à chaque lecture, pour ne jamais servir une fiche périmée.
export type StoredProposition = {
  productId: string;
  matchScore: number;
  summary: string;
  profileHighlight: string;
  glossary: GlossaryEntry[];
  reason: string;
};

// Bloc « En clair » : une explication sans jargon par famille du catalogue,
// dans chaque langue (ADR 0025). La clé reste le nom français de la famille,
// tel que la fiche l'écrit.
const FAMILY_GLOSSARY: Record<Lang, Record<string, string>> = {
  fr: {
    Fruité: 'Des notes de fruits mûrs, juteuses et gourmandes.',
    Frais: "Une sensation vive et désaltérante, comme un zeste d'agrume.",
    Agrume:
      'Des notes de citron, de yuzu ou de pamplemousse, vives et acidulées.',
    Hespéridé:
      'Le mot des parfumeurs pour les agrumes : bergamote, citron, mandarine.',
    Gourmand:
      'Des notes qui rappellent la pâtisserie : vanille, amande, biscuit.',
    Floral: 'Des notes de fleurs, douces et élégantes.',
    Boisé: 'Des notes chaudes et sèches qui évoquent le bois.',
    Tropical: 'Des fruits exotiques : coco, ananas, mangue.',
    Fonctionnel:
      "Un arôme qui corrige un défaut de goût, comme l'amertume des protéines.",
    Végétal: 'Des notes de plantes et de céréales : thé, avoine.',
    Salé: 'Des notes salées et grillées, pour les produits apéritifs ou cuisinés.',
    Propre: "L'odeur du linge propre : fraîche, douce et légèrement musquée.",
    Aquatique: 'Des notes marines et iodées, qui évoquent le bord de mer.',
    Aromatique: 'Des plantes aromatiques : lavande, romarin, thym.',
    Solaire: 'Les notes des produits de plage : monoï, coco, fleurs blanches.',
    Oriental: 'Des notes chaudes et enveloppantes : ambre, vanille, épices.',
  },
  en: {
    Fruité: 'Notes of ripe fruit, juicy and indulgent.',
    Frais: 'A lively, thirst-quenching feel, like a twist of citrus.',
    Agrume: 'Notes of lemon, yuzu or grapefruit, lively and tangy.',
    Hespéridé: 'The perfumers’ word for citrus: bergamot, lemon, mandarin.',
    Gourmand: 'Notes that recall pastries: vanilla, almond, biscuit.',
    Floral: 'Notes of flowers, soft and elegant.',
    Boisé: 'Warm, dry notes that evoke wood.',
    Tropical: 'Exotic fruit: coconut, pineapple, mango.',
    Fonctionnel:
      'A flavour that corrects an off-taste, such as the bitterness of proteins.',
    Végétal: 'Notes of plants and cereals: tea, oats.',
    Salé: 'Salty, toasted notes, for snacks and cooked products.',
    Propre: 'The smell of clean laundry: fresh, soft and slightly musky.',
    Aquatique: 'Marine, iodine notes that evoke the seaside.',
    Aromatique: 'Aromatic herbs: lavender, rosemary, thyme.',
    Solaire: 'The notes of beach products: monoi, coconut, white flowers.',
    Oriental: 'Warm, enveloping notes: amber, vanilla, spices.',
  },
  de: {
    Fruité: 'Noten reifer Früchte, saftig und genussvoll.',
    Frais: 'Ein lebhaftes, erfrischendes Gefühl, wie ein Hauch Zitrusschale.',
    Agrume: 'Noten von Zitrone, Yuzu oder Grapefruit, lebhaft und spritzig.',
    Hespéridé:
      'Das Wort der Parfümeure für Zitrusdüfte: Bergamotte, Zitrone, Mandarine.',
    Gourmand: 'Noten, die an Gebäck erinnern: Vanille, Mandel, Keks.',
    Floral: 'Blumige Noten, sanft und elegant.',
    Boisé: 'Warme, trockene Noten, die an Holz erinnern.',
    Tropical: 'Exotische Früchte: Kokos, Ananas, Mango.',
    Fonctionnel:
      'Ein Aroma, das einen Fehlgeschmack ausgleicht, etwa die Bitterkeit von Proteinen.',
    Végétal: 'Noten von Pflanzen und Getreide: Tee, Hafer.',
    Salé: 'Salzige, geröstete Noten für Snacks und Fertiggerichte.',
    Propre: 'Der Duft frischer Wäsche: frisch, sanft und leicht moschusartig.',
    Aquatique: 'Marine, jodige Noten, die an das Meer erinnern.',
    Aromatique: 'Aromatische Kräuter: Lavendel, Rosmarin, Thymian.',
    Solaire: 'Die Noten von Strandprodukten: Monoi, Kokos, weiße Blüten.',
    Oriental: 'Warme, umhüllende Noten: Amber, Vanille, Gewürze.',
  },
};

const BADGE_GLOSSARY: Record<Lang, Record<string, string>> = {
  fr: {
    Disponible: "Référence disponible à l'échantillonnage et à la commande.",
    'Diffusion restreinte':
      "Référence réservée à certains marchés : un expert confirme l'éligibilité.",
    'En développement':
      'Référence encore en mise au point : échantillon possible, commande pas encore ouverte.',
  },
  en: {
    Disponible: 'Reference available for sampling and ordering.',
    'Diffusion restreinte':
      'Reference reserved for certain markets: an expert confirms eligibility.',
    'En développement':
      'Reference still being developed: samples possible, ordering not open yet.',
  },
  de: {
    Disponible: 'Referenz für Muster und Bestellung verfügbar.',
    'Diffusion restreinte':
      'Referenz nur für bestimmte Märkte: Ein Experte bestätigt die Eignung.',
    'En développement':
      'Referenz noch in Entwicklung: Muster möglich, Bestellung noch nicht offen.',
  },
};

// Le glossaire d'une fiche, recalculé à chaque lecture dans la langue de la
// requête : la famille, puis le statut. Le terme reste le mot de la fiche.
export function glossaryOf(product: Product, lang: Lang = 'fr') {
  const glossary: GlossaryEntry[] = [];
  const family = FAMILY_GLOSSARY[lang][product.family];
  if (family)
    glossary.push({ term: product.family.toLowerCase(), plain: family });
  for (const badge of product.badges) {
    const plain = BADGE_GLOSSARY[lang][badge];
    if (plain) glossary.push({ term: badge.toLowerCase(), plain });
  }
  return glossary;
}

const HIGHLIGHT: Record<Lang, (product: Product) => string> = {
  fr: (product) =>
    `Un profil ${product.family.toLowerCase()} : ${product.profile}.`,
  en: (product) => `Profile: ${product.profile}.`,
  de: (product) => `Profil: ${product.profile}.`,
};

const DEFAULT_REASON: Record<Lang, (application: string) => string> = {
  fr: (application) =>
    `Référence du catalogue conçue pour l'application « ${application} », la plus proche de votre besoin.`,
  en: (application) =>
    `A catalogue reference designed for “${application}”, the closest to your need.`,
  de: (application) =>
    `Eine Katalogreferenz für „${application}“, die Ihrem Bedarf am nächsten kommt.`,
};

export function defaultProposition(
  product: Product,
  matchScore: number,
  reason?: string,
  lang: Lang = 'fr',
): StoredProposition {
  const notes = product.profile.split(',').map((note) => note.trim());
  return {
    productId: product.id,
    matchScore,
    summary: `${product.family} · ${notes.slice(0, 2).join(', ')}`,
    profileHighlight: HIGHLIGHT[lang](product),
    glossary: glossaryOf(product, lang),
    reason: reason ?? DEFAULT_REASON[lang](product.application),
  };
}
