// ADR 0037 (#108) : quand la recherche Data ne répond pas en direct (repli
// sur son cache ou sur les mots du brief), l'API applique au classement la
// règle de sa recherche V2.4. Une référence qui ne tient pas une contrainte
// explicite du client, allergène ou certification, ne passe pas en tête s'il
// existe une référence conforme prévue pour ce produit fini. En direct, la
// recherche Data l'applique elle-même : rien ne change.
import { briefAnswers } from './brief-cues.js';
import type { Product, Universe } from './catalogue.js';
import { evaluate, type Need } from './compatibility.js';
import { holdsConstraint } from './conversation.js';

// Les contraintes qui se vérifient sur les codes de la fiche (pack Data)
const KEYS = ['allergenes', 'certification'];

// Les contraintes explicites du client : écrites dans le brief (brief_cues,
// ADR 0033) ou répondues dans le chat, qui l'emporte
export function statedConstraints(
  brief: string,
  universe: Universe,
  qualification?: Record<string, unknown> | null,
): [string, string][] {
  const stated: Record<string, unknown> = {
    ...briefAnswers(brief, universe),
    ...qualification,
  };
  return KEYS.flatMap((key) => {
    const value = stated[key];
    return typeof value === 'string' && value !== 'peu_importe'
      ? [[key, value] as [string, string]]
      : [];
  });
}

// La première référence conforme et prévue pour ce produit fini passe en
// tête si la première ne tient pas une contrainte. Le reste garde son ordre.
export function constraintsFirst<T extends { product: Product }>(
  ranked: T[],
  constraints: [string, string][],
  need: Need,
): T[] {
  if (ranked.length === 0 || constraints.length === 0) return ranked;
  const holdsAll = (product: Product) =>
    constraints.every(([key, value]) =>
      holdsConstraint(product.id, key, value),
    );
  if (holdsAll(ranked[0].product)) return ranked;
  const fits = (product: Product) =>
    evaluate(product, need).criteria.find(({ key }) => key === 'application')
      ?.ok !== false;
  const index = ranked.findIndex(
    ({ product }) => holdsAll(product) && fits(product),
  );
  if (index <= 0) return ranked;
  return [ranked[index], ...ranked.slice(0, index), ...ranked.slice(index + 1)];
}
