// Tests des critères de compatibilité (ADR 0020), sur des fiches du
// catalogue de démonstration
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Product } from '../src/catalogue.ts';
import {
  applicationOf,
  evaluate,
  type Need,
  projectCompatibility,
} from '../src/compatibility.ts';

const product = (fields: Partial<Product>): Product => ({
  id: 'PR-000',
  reference: 'REF-000',
  name: 'Référence',
  universe: 'fragrance',
  family: 'Boisé',
  profile: 'santal, cèdre',
  application: 'gel douche, parfum d’ambiance, bougie',
  badges: [],
  status: 'approved',
  allergens: 'coumarine',
  certifications: ['vegan'],
  ...fields,
});

const BOUGIE: Need = {
  universe: 'fragrance',
  brief: 'Un parfum d’ambiance pour nos bougies',
  application: 'Bougie ou parfum d’ambiance',
};

const criterion = (item: Product, need: Need, key: string) =>
  evaluate(item, need).criteria.find((entry) => entry.key === key)!;

describe('evaluate', () => {
  test('rend les 5 critères, et une référence conforme partout est compatible', () => {
    const result = evaluate(product({}), BOUGIE);
    assert.deepEqual(
      result.criteria.map((entry) => entry.key),
      ['universe', 'application', 'allergens', 'certifications', 'status'],
    );
    assert.equal(result.compatible, true);
  });

  test('univers : une référence de l’autre univers ne convient pas', () => {
    assert.equal(
      criterion(product({ universe: 'flavor' }), BOUGIE, 'universe').ok,
      false,
    );
  });

  test('application : le produit de la conversation, sinon celui du brief', () => {
    const savon = product({ application: 'savon, gel douche' });
    assert.equal(criterion(savon, BOUGIE, 'application').ok, false);
    const fromBrief: Need = { universe: 'fragrance', brief: BOUGIE.brief };
    assert.deepEqual(applicationOf(fromBrief), {
      label: 'Bougie ou parfum d’ambiance',
      family: applicationOf(BOUGIE)?.family,
      inferred: true,
    });
    assert.equal(criterion(savon, fromBrief, 'application').ok, false);
  });

  test('application : sans produit connu, le critère n’est pas exigé', () => {
    const need: Need = {
      universe: 'flavor',
      brief: 'Une note de vanille gourmande',
      application: 'Autre',
    };
    assert.equal(applicationOf(need), undefined);
    assert.equal(
      criterion(product({ universe: 'flavor' }), need, 'application').ok,
      true,
    );
  });

  test('allergènes : « sans allergène » n’en tolère aucun', () => {
    const need = { ...BOUGIE, brief: `${BOUGIE.brief}, sans allergène` };
    assert.equal(criterion(product({}), need, 'allergens').ok, false);
    assert.equal(
      criterion(
        product({ allergens: 'aucun allergène parfumant à déclarer' }),
        need,
        'allergens',
      ).ok,
      true,
    );
  });

  test('allergènes : « peu d’allergènes à déclarer » en tolère un', () => {
    const need = { ...BOUGIE, qualification: { constraint: 'allergens' } };
    assert.equal(criterion(product({}), need, 'allergens').ok, true);
    assert.equal(
      criterion(
        product({ allergens: 'linalol, limonène, coumarine' }),
        need,
        'allergens',
      ).ok,
      false,
    );
  });

  test('allergènes : « sans lactose » écarte le lait, pas les fruits à coque', () => {
    const need: Need = {
      universe: 'flavor',
      brief: 'Un arôme café pour une glace sans lactose',
    };
    const lait = product({
      universe: 'flavor',
      allergens: 'lait (support lacté)',
    });
    const noisette = product({
      universe: 'flavor',
      allergens: 'fruits à coque (noisette)',
    });
    assert.equal(criterion(lait, need, 'allergens').ok, false);
    assert.equal(criterion(noisette, need, 'allergens').ok, true);
  });

  test('certifications : celles du brief doivent figurer sur la fiche', () => {
    const need: Need = {
      universe: 'flavor',
      brief: 'Un arôme fraise bio et halal pour un yaourt',
    };
    const partielle = product({
      universe: 'flavor',
      certifications: ['halal'],
    });
    const complete = product({
      universe: 'flavor',
      certifications: ['vegan', 'halal', 'bio'],
    });
    const missing = criterion(partielle, need, 'certifications');
    assert.equal(missing.ok, false);
    assert.match(missing.detail, /bio/);
    assert.equal(criterion(complete, need, 'certifications').ok, true);
  });

  test('statut : la diffusion restreinte n’est pas compatible, le développement l’est', () => {
    assert.equal(
      criterion(product({ status: 'restricted' }), BOUGIE, 'status').ok,
      false,
    );
    assert.equal(
      criterion(product({ status: 'development' }), BOUGIE, 'status').ok,
      true,
    );
  });
});

describe('projectCompatibility', () => {
  const need = { ...BOUGIE, brief: `${BOUGIE.brief}, sans allergène` };

  test('une seule référence compatible suffit', () => {
    const result = projectCompatibility([
      evaluate(product({}), need),
      evaluate(product({ allergens: 'aucun' }), need),
    ]);
    assert.deepEqual(result, { hasCompatibleReference: true });
  });

  test('sinon, la raison la plus fréquente parmi les références', () => {
    const result = projectCompatibility([
      evaluate(product({}), need),
      evaluate(product({ allergens: 'linalol' }), need),
      evaluate(product({ allergens: 'aucun', status: 'restricted' }), need),
    ]);
    assert.deepEqual(result, {
      hasCompatibleReference: false,
      unmetReason: 'allergen',
    });
  });

  test('à égalité, les allergènes passent avant le statut', () => {
    const result = projectCompatibility([
      evaluate(product({ allergens: 'linalol' }), need),
      evaluate(product({ allergens: 'aucun', status: 'restricted' }), need),
    ]);
    assert.equal(result.unmetReason, 'allergen');
  });

  test('sans proposition, no_match', () => {
    assert.deepEqual(projectCompatibility([]), {
      hasCompatibleReference: false,
      unmetReason: 'no_match',
    });
  });
});
