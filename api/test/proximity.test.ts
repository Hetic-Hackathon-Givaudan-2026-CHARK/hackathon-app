// ADR 0035 (#108, B2) : « proche de Pêche Abricot FLV-208 ». Le produit cité
// passe en tête s'il est dans le résultat, puis les plus proches au goût.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Product } from '../src/catalogue.ts';
import { dataPack } from '../src/pack.ts';
import {
  citedProduct,
  closestFirst,
  proximityNote,
  sensoryDistance,
} from '../src/proximity.ts';

// Le catalogue des arômes, tiré du pack (mêmes identifiants que la base)
const flavors: Product[] = Object.entries(dataPack()!.catalogue)
  .map(([id, raw]) => {
    const item = raw as Record<string, string>;
    return {
      id,
      reference: item.reference,
      name: item.name,
      universe: item.universe,
      family: item.family,
      profile: item.profile,
      application: '',
      badges: [],
    } as Product;
  })
  .filter(({ universe }) => universe === 'flavor');
const byId = (id: string) => flavors.find((product) => product.id === id)!;
const ranked = (...ids: string[]) =>
  ids.map((id) => ({ product: byId(id), matchScore: 70 }));

describe('le produit cité', () => {
  test('par sa référence, son nom ou son identifiant, accents ou pas', () => {
    for (const brief of [
      'Je cherche quelque chose de proche de Pêche Abricot FLV-208',
      'proche de FLV-208',
      'comme peche abricot',
      'comme PR-008, mais pour un biscuit',
    ]) {
      assert.equal(citedProduct(brief, flavors)?.reference, 'FLV-208', brief);
    }
  });

  test('aucun s’il y en a deux, ni le masquant, ni un mot à l’intérieur d’un autre', () => {
    assert.equal(
      citedProduct('entre Pêche Abricot et Fraise des Bois', flavors),
      undefined,
    );
    assert.equal(
      citedProduct('avec Masquant Protéine FLV-214', flavors),
      undefined,
    );
    assert.equal(citedProduct('un arôme FLV-2080', flavors), undefined);
    assert.equal(citedProduct('une fraise', flavors), undefined);
  });
});

describe('du plus proche au plus éloigné au goût', () => {
  test('l’écart somme les axes mesurés pour les deux', () => {
    assert.equal(sensoryDistance('PR-008', 'PR-001'), 0);
    assert.equal(sensoryDistance('PR-008', 'PR-004'), 50);
    // Le masquant n'a pas de fraîcheur ni de douceur mesurées
    assert.ok(sensoryDistance('PR-008', 'PR-014') >= 0);
  });

  test('FLV-208 et produit laitier : FLV-208 en tête, puis les plus proches', () => {
    const order = closestFirst(
      ranked('PR-004', 'PR-001', 'PR-008'),
      byId('PR-008'),
    ).map(({ product }) => product.reference);
    assert.deepEqual(order, ['FLV-208', 'FLV-201', 'FLV-204']);
  });

  test('FLV-208 hors du résultat (biscuit) : le plus proche en tête', () => {
    const order = closestFirst(ranked('PR-005', 'PR-004'), byId('PR-008')).map(
      ({ product }) => product.reference,
    );
    assert.deepEqual(order, ['FLV-204', 'FLV-205']);
  });

  test('à égalité, l’ordre du classement est gardé', () => {
    // Mangue Passion et Coco Ananas sont aussi proches de Pêche Abricot
    assert.deepEqual(
      closestFirst(ranked('PR-011', 'PR-001'), byId('PR-008')).map(
        ({ product }) => product.id,
      ),
      ['PR-011', 'PR-001'],
    );
  });

  test('la phrase de « Pourquoi cette référence ? », dans les trois langues', () => {
    const cited = byId('PR-008');
    assert.equal(
      proximityNote(byId('PR-004'), cited, 'fr'),
      'Proche au goût de Pêche Abricot (FLV-208), que vous citez.',
    );
    assert.equal(
      proximityNote(cited, cited, 'en'),
      'This is the reference you mention.',
    );
    assert.match(proximityNote(byId('PR-004'), cited, 'de'), /Pêche Abricot/);
  });
});
