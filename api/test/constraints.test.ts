// ADR 0037 (#108) : en repli, une référence qui ne tient pas une contrainte
// explicite du client (allergène, certification) ne passe pas en tête s'il
// existe une référence conforme prévue pour ce produit fini
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Product } from '../src/catalogue.ts';
import { constraintsFirst, statedConstraints } from '../src/constraints.ts';
import { dataPack } from '../src/pack.ts';

// Le catalogue, tiré du pack (mêmes identifiants que la base)
const catalogue: Product[] = Object.entries(dataPack()!.catalogue).map(
  ([id, raw]) => {
    const item = raw as Record<string, unknown>;
    return {
      id,
      reference: item.reference as string,
      name: item.name as string,
      universe: item.universe as Product['universe'],
      family: item.family as string,
      profile: item.profile as string,
      application: (item.applications as string[]).join(', '),
      badges: [],
    };
  },
);
const byRef = (reference: string) =>
  catalogue.find((product) => product.reference === reference)!;
const ranked = (...references: string[]) =>
  references.map((reference) => ({ product: byRef(reference) }));
const order = (list: { product: Product }[]) =>
  list.map(({ product }) => product.reference);

const VANILLA = 'Je cherche un arôme vanille pour un yaourt bio sans lactose';
const DAIRY = {
  universe: 'flavor' as const,
  brief: VANILLA,
  application: 'Produit laitier',
};

describe('les contraintes explicites du client', () => {
  test('lues dans le brief : sans lait, bio', () => {
    assert.deepEqual(statedConstraints(VANILLA, 'flavor'), [
      ['allergenes', 'lait'],
      ['certification', 'bio'],
    ]);
  });

  test('une réponse du chat l’emporte ; « peu importe » n’en est pas une', () => {
    assert.deepEqual(
      statedConstraints(VANILLA, 'flavor', {
        allergenes: 'gluten',
        certification: 'peu_importe',
      }),
      [['allergenes', 'gluten']],
    );
    assert.deepEqual(statedConstraints('Un arôme vanille', 'flavor'), []);
  });
});

describe('la règle de la recherche Data V2.4, en repli', () => {
  const constraints = statedConstraints(VANILLA, 'flavor');

  test('yaourt bio sans lactose : Pêche Abricot passe devant Vanille Bourbon Crème', () => {
    assert.deepEqual(
      order(
        constraintsFirst(
          ranked('FLV-203', 'FLV-209', 'FLV-202', 'FLV-208', 'FLV-204'),
          constraints,
          DAIRY,
        ),
      ),
      ['FLV-208', 'FLV-203', 'FLV-209', 'FLV-202', 'FLV-204'],
    );
  });

  test('une référence conforme mais pas prévue pour ce produit fini ne passe pas devant', () => {
    // Citron Gingembre est bio et sans lait, mais pas prévu pour un yaourt
    assert.deepEqual(
      order(constraintsFirst(ranked('FLV-203', 'FLV-202'), constraints, DAIRY)),
      ['FLV-203', 'FLV-202'],
    );
  });

  test('rien ne bouge si la première est conforme, ou si aucune ne l’est', () => {
    const fine = ranked('FLV-208', 'FLV-203');
    assert.deepEqual(constraintsFirst(fine, constraints, DAIRY), fine);
    // Marc : aucune fragrance de bougie sans allergène à déclarer
    const candles = ranked('FRG-113', 'FRG-102', 'FRG-109');
    assert.deepEqual(
      constraintsFirst(candles, [['allergenes', 'aucun_declare']], {
        universe: 'fragrance',
        brief: 'Un parfum d’ambiance pour nos bougies, sans allergène',
        application: 'Bougie ou parfum d’ambiance',
      }),
      candles,
    );
    assert.deepEqual(constraintsFirst(fine, [], DAIRY), fine);
  });
});
