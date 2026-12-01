// Types du catalogue et des propositions, et le texte par défaut d'une
// proposition quand le LLM n'en a pas rédigé (seed, propositions figées).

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

// Bloc « En clair » : une explication sans jargon par famille du catalogue
const FAMILY_GLOSSARY: Record<string, string> = {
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
};

const BADGE_GLOSSARY: Record<string, string> = {
  Disponible: "Référence disponible à l'échantillonnage et à la commande.",
  'Diffusion restreinte':
    "Référence réservée à certains marchés : un expert confirme l'éligibilité.",
  'En développement':
    'Référence encore en mise au point : échantillon possible, commande pas encore ouverte.',
};

export function defaultProposition(
  product: Product,
  matchScore: number,
  reason?: string,
): StoredProposition {
  const notes = product.profile.split(',').map((note) => note.trim());
  const glossary: GlossaryEntry[] = [];
  if (FAMILY_GLOSSARY[product.family]) {
    glossary.push({
      term: product.family.toLowerCase(),
      plain: FAMILY_GLOSSARY[product.family],
    });
  }
  for (const badge of product.badges) {
    if (BADGE_GLOSSARY[badge]) {
      glossary.push({
        term: badge.toLowerCase(),
        plain: BADGE_GLOSSARY[badge],
      });
    }
  }
  return {
    productId: product.id,
    matchScore,
    summary: `${product.family} · ${notes.slice(0, 2).join(', ')}`,
    profileHighlight: `Un profil ${product.family.toLowerCase()} : ${product.profile}.`,
    glossary,
    reason:
      reason ??
      `Référence du catalogue conçue pour l'application « ${product.application} », la plus proche de votre besoin.`,
  };
}
