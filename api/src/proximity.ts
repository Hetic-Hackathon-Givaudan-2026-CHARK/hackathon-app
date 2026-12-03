// Un produit cité dans le brief (ADR 0035, #108) : « Je cherche quelque chose
// de proche de Pêche Abricot FLV-208 ». Quand la conversation du pack aboutit
// à un résultat, le produit cité passe en tête s'il en fait partie ; les
// autres suivent, du plus proche au plus éloigné au goût, d'après le profil
// sensoriel mesuré par l'équipe Data (`catalogue[id].sensory` du pack).
//
// Même règle que l'agent de l'équipe Data (agent.py : `cited_product`,
// `sensory_distance`, `_rank`).
import type { Product } from './catalogue.js';
import type { Lang } from './i18n.js';
import { normalize } from './lexicon.js';
import { dataPack } from './pack.js';

// Les axes du profil sensoriel, de 0 à 100 (vides pour le masquant)
const AXES = ['fraicheur_chaleur', 'sucrosite', 'acidite', 'amertume'];

const sensoryOf = (id: string) =>
  (
    dataPack()?.catalogue[id] as
      { sensory?: Record<string, number | null> } | undefined
  )?.sensory;

const escape = (text: string) => text.replace(/[\\^$.|?*+()[\]{}/]/g, '\\$&');

// Le produit du catalogue que le brief cite par sa référence, son identifiant
// ou son nom, en mot entier. S'il en cite plusieurs, aucun : on ne choisit
// pas à sa place. Le masquant, qui s'ajoute à un arôme, ne compte pas.
export function citedProduct(
  brief: string,
  catalogue: Product[],
): Product | undefined {
  const text = normalize(brief);
  const found = catalogue.filter((product) => {
    if (product.family === 'Fonctionnel') return false;
    const names = [product.reference, product.id, product.name]
      .map((name) => escape(normalize(name)))
      .join('|');
    return new RegExp(`\\b(${names})\\b`, 'u').test(text);
  });
  return found.length === 1 ? found[0] : undefined;
}

// L'écart de goût entre deux références : la somme des écarts sur les axes
// mesurés pour les deux
export function sensoryDistance(a: string, b: string): number {
  const first = sensoryOf(a);
  const second = sensoryOf(b);
  if (!first || !second) return 0;
  return AXES.reduce((sum, axis) => {
    const x = first[axis];
    const y = second[axis];
    return typeof x === 'number' && typeof y === 'number'
      ? sum + Math.abs(x - y)
      : sum;
  }, 0);
}

// Le produit cité d'abord, puis les plus proches au goût. À égalité, l'ordre
// reçu (le classement de l'ADR 0013) est gardé.
export function closestFirst<T extends { product: Product }>(
  ranked: T[],
  cited: Product,
): T[] {
  return ranked
    .map((entry, index) => ({
      entry,
      index,
      other: entry.product.id === cited.id ? 0 : 1,
      distance: sensoryDistance(entry.product.id, cited.id),
    }))
    .sort(
      (a, b) =>
        a.other - b.other || a.distance - b.distance || a.index - b.index,
    )
    .map(({ entry }) => entry);
}

// La phrase ajoutée à « Pourquoi cette référence ? », dans la langue du
// client. Les noms des références sont des noms de marque, non traduits.
const NEAR: Record<
  Lang,
  { same: string; near: (name: string, reference: string) => string }
> = {
  fr: {
    same: 'C’est la référence que vous citez.',
    near: (name, reference) =>
      `Proche au goût de ${name} (${reference}), que vous citez.`,
  },
  en: {
    same: 'This is the reference you mention.',
    near: (name, reference) =>
      `Close in taste to ${name} (${reference}), which you mention.`,
  },
  de: {
    same: 'Das ist die von Ihnen genannte Referenz.',
    near: (name, reference) =>
      `Geschmacklich nah an der von Ihnen genannten Referenz ${name} (${reference}).`,
  },
};

export function proximityNote(
  product: Product,
  cited: Product,
  lang: Lang,
): string {
  return product.id === cited.id
    ? NEAR[lang].same
    : NEAR[lang].near(cited.name, cited.reference);
}
