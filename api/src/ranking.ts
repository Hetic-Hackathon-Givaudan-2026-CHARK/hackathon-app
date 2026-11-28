// Classement des références d'un univers pour un brief (ADR 0013), sans LLM :
// - d'abord l'ordre de la recherche sémantique du service Data (ADR 0008), qui
//   classe bien les fiches produit ;
// - ensuite les mots du brief retrouvés dans la fiche (nom, famille, profil,
//   application), qui suffisent quand le service Data est coupé.
import type { Product } from './catalogue.js';
import type { DataSource } from './data.js';

// Quelques mots du métier qui n'apparaissent pas tels quels dans les fiches
const SYNONYMS: Record<string, string[]> = {
  agrum: ['citron', 'bergamote', 'mandarine', 'yuzu', 'agrume', 'hesperide'],
  fraic: ['frais', 'citron', 'fraicheur', 'menthe'],
  rafra: ['frais', 'fraicheur', 'menthe'],
  bois: ['santal', 'cedre', 'boise', 'vetiver'],
  flora: ['rose', 'pivoine', 'oranger'],
  fleur: ['rose', 'pivoine', 'floral', 'oranger'],
  musqu: ['musc'],
  douce: ['doux'],
  gourm: ['vanille', 'amande', 'biscuit', 'caramel', 'chocolat'],
  fruit: ['fruite', 'mangue', 'fraise', 'framboise', 'peche', 'cerise'],
  tropi: ['mangue', 'passion', 'coco', 'ananas'],
  exoti: ['mangue', 'passion', 'coco', 'ananas'],
  energ: ['energetique'],
  rouge: ['fraise', 'framboise', 'cassis', 'cerise'],
  sport: ['proteine', 'energetique'],
  linge: ['lessive', 'adoucissant', 'propre'],
  propr: ['linge', 'lessive', 'propre'],
  marin: ['aquatique', 'marine', 'algue'],
  zero: ['sucre'],
  amert: ['masquant', 'proteine'],
  peau: ['sensibles', 'hypoallergenique'],
  sensi: ['sensibles', 'hypoallergenique'],
  plage: ['solaire', 'monoi', 'coco'],
};

const STOPWORDS = new Set([
  'pour',
  'avec',
  'sans',
  'dans',
  'notre',
  'votre',
  'nous',
  'vous',
  'une',
  'des',
  'tres',
  'plus',
  'moins',
  'trop',
  'peu',
  'pas',
  'gamme',
  'nouvelle',
  'nouveau',
  'quelque',
  'chose',
]);

// « Protéinée », « protéiné » et « protéines » donnent la même racine « prote »
export const stems = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/[^a-z]+/)
    .filter((word) => word.length >= 4 && !STOPWORDS.has(word))
    .map((word) => word.slice(0, 5));

// Un mot du brief retrouvé dans le goût ou l'odeur (nom, famille, profil)
// vaut 3 points, dans les applications 1 point, dans la fiche technique
// (naturalité, certifications) 1 point : « vanille » départage mieux que
// « boisson », présent dans presque toutes les fiches arômes, et « naturel »
// ou « vegan » départagent deux profils proches.
export function wordScore(brief: string, product: Product): number {
  const sensory = new Set(
    stems([product.name, product.family, product.profile].join(' ')),
  );
  const usage = new Set(stems(product.application));
  const sheet = new Set(
    stems(
      [product.naturalness ?? '', ...(product.certifications ?? [])].join(' '),
    ),
  );
  let score = 0;
  for (const stem of new Set(stems(brief))) {
    const related = [stem, ...(SYNONYMS[stem] ?? []).flatMap(stems)];
    const found = (words: Set<string>) =>
      related.some((candidate) => words.has(candidate));
    if (found(sensory)) score += 3;
    else if (found(usage)) score += 1;
    if (found(sheet)) score += 1;
  }
  return score;
}

// Ordre des fiches produit dans les sources du service Data, elles-mêmes
// triées de la plus pertinente à la moins pertinente
function dataOrder(sources: DataSource[]): string[] {
  const order: string[] = [];
  for (const { type, productId } of sources) {
    if (type === 'product' && productId && !order.includes(productId)) {
      order.push(productId);
    }
  }
  return order;
}

export type Ranked = { product: Product; matchScore: number };

export function rankCatalogue(
  brief: string,
  catalogue: Product[],
  sources: DataSource[],
): Ranked[] {
  const order = dataOrder(sources);
  const RANK_BONUS = [84, 78, 72, 68];
  return catalogue
    .map((product) => {
      const rank = order.indexOf(product.id);
      const base = rank === -1 ? 55 : (RANK_BONUS[rank] ?? 62);
      return {
        product,
        matchScore: Math.min(98, base + 3 * wordScore(brief, product)),
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}
