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

export type Ranked = {
  product: Product;
  matchScore: number;
  // Rang de la fiche dans la recherche du service Data (0 : en tête), -1 si
  // elle n'y figure pas. Il explique le classement (explainRanking).
  dataRank: number;
};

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
        dataRank: rank,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

// --- « Pourquoi cette référence ? » sans LLM (ADR 0023) ---

// Un mot nié n'est jamais cité comme repris par la fiche : « sans sucre »,
// « zéro alcool », « peu d'allergènes »
const NEGATIONS = new Set(['sans', 'zero', 'peu', 'pas', 'moins', 'aucun']);

const plain = (word: string) =>
  word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

// Les mots du brief que la fiche reprend tels quels (même racine), dans
// l'ordre du brief et sans doublon. Les synonymes comptent dans le score mais
// ne sont pas cités : la fiche ne contient pas le mot du client.
export function sharedWords(brief: string, product: Product): string[] {
  const sheet = new Set(
    stems(
      [
        product.name,
        product.family,
        product.profile,
        product.application,
        product.naturalness ?? '',
        ...(product.certifications ?? []),
      ].join(' '),
    ),
  );
  const shared: string[] = [];
  const seen = new Set<string>();
  let negated = false;
  for (const word of brief.split(/[^\p{L}]+/u).filter(Boolean)) {
    if (NEGATIONS.has(plain(word))) {
      negated = true;
      continue;
    }
    // Les mots courts (« d' », « de ») ne lèvent pas la négation
    const [stem] = stems(word);
    if (!stem) continue;
    if (!negated && sheet.has(stem) && !seen.has(stem)) {
      seen.add(stem);
      shared.push(word.toLowerCase());
    }
    negated = false;
  }
  return shared;
}

const POSITIONS = ['en tête', 'en 2e position', 'en 3e position'];

const listOf = (items: string[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`
    : items[0];

// Ce que le classement sait de la fiche, en phrases vérifiables : son rang
// dans la recherche du service Data, les mots du brief qu'elle reprend (trois
// au plus) et ses applications. Sans rang ni mot repris : undefined, et la
// carte garde le texte de sa fiche (ADR 0012).
export function explainRanking(
  brief: string,
  { product, dataRank }: Ranked,
): string | undefined {
  const words = sharedWords(brief, product).slice(0, 3);
  const search =
    dataRank === -1
      ? undefined
      : `Notre recherche dans le catalogue la place ${
          POSITIONS[dataRank] ?? `en ${dataRank + 1}e position`
        } pour votre brief`;
  const echo =
    words.length === 0
      ? undefined
      : `sa fiche reprend ${words.length > 1 ? 'vos mots' : 'votre mot'} ${listOf(
          words.map((word) => `« ${word} »`),
        )}`;
  let first: string;
  if (search && echo) first = `${search}, et ${echo}.`;
  else if (search) first = `${search}.`;
  else if (echo) first = `${echo.charAt(0).toUpperCase()}${echo.slice(1)}.`;
  else return undefined;
  const usage = product.application.includes(',')
    ? 'Applications prévues'
    : 'Application prévue';
  return `${first} ${usage} : ${product.application}.`;
}
