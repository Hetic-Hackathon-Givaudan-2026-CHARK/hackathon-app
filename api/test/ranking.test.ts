// « Pourquoi cette référence ? » sans LLM (ADR 0023) : la phrase vient du
// classement (ADR 0013), qui ne change pas.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Product } from '../src/catalogue.ts';
import type { DataSource } from '../src/data.ts';
import {
  explainRanking,
  rankCatalogue,
  type Ranked,
  sharedWords,
} from '../src/ranking.ts';

const product = (fields: Partial<Product>): Product => ({
  id: 'PR-000',
  reference: 'FLV-000',
  name: 'Référence',
  universe: 'flavor',
  family: 'Gourmand',
  profile: 'vanille, crème',
  application: 'yaourt',
  badges: [],
  ...fields,
});

const VANILLE = product({
  id: 'PR-007',
  name: 'Vanille Amande',
  profile: 'vanille, amande, crème',
  application: 'shake protéiné',
});
const MASQUANT = product({
  id: 'PR-014',
  name: 'Masquant Protéine',
  family: 'Fonctionnel',
  profile: 'neutre, rond',
  application: 'shake protéiné, barre protéinée, boisson protéinée',
});
const SUCRE = product({
  id: 'PR-020',
  name: 'Caramel au sucre roux',
  profile: 'sucre roux, caramel',
  application: 'biscuit',
});

const BRIEF =
  'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée';
const source = (productId: string): DataSource => ({
  type: 'product',
  text: productId,
  productId,
});

describe('classement', () => {
  test('le rang dans la recherche Data accompagne chaque fiche, sans changer l’ordre', () => {
    const ranked = rankCatalogue(
      BRIEF,
      [SUCRE, MASQUANT, VANILLE],
      [source('PR-007'), source('PR-014')],
    );
    assert.deepEqual(
      ranked.map(({ product, dataRank }) => [product.id, dataRank]),
      [
        ['PR-007', 0],
        ['PR-014', 1],
        ['PR-020', -1],
      ],
    );
    for (let index = 1; index < ranked.length; index++) {
      assert.ok(ranked[index - 1].matchScore >= ranked[index].matchScore);
    }
  });
});

describe('phrase « Pourquoi cette référence ? »', () => {
  const ranked = (item: Product, dataRank: number): Ranked => ({
    product: item,
    matchScore: 90,
    dataRank,
  });

  test('rang dans la recherche, mots repris et applications', () => {
    assert.equal(
      explainRanking(BRIEF, ranked(VANILLE, 0)),
      'Notre recherche dans le catalogue la place en tête pour votre brief, et sa fiche reprend vos mots « vanille » et « protéinée ». Application prévue : shake protéiné.',
    );
    assert.equal(
      explainRanking(BRIEF, ranked(MASQUANT, 2)),
      'Notre recherche dans le catalogue la place en 3e position pour votre brief, et sa fiche reprend vos mots « boisson » et « protéinée ». Applications prévues : shake protéiné, barre protéinée, boisson protéinée.',
    );
  });

  test('sans le service Data : seulement les mots repris', () => {
    assert.equal(
      explainRanking('Une note vanille', ranked(VANILLE, -1)),
      'Sa fiche reprend votre mot « vanille ». Application prévue : shake protéiné.',
    );
  });

  test('un mot nié n’est jamais cité', () => {
    assert.deepEqual(sharedWords('Sans sucre, avec du caramel', SUCRE), [
      'caramel',
    ]);
    assert.deepEqual(sharedWords('Zéro sucre', SUCRE), []);
    // La négation passe les mots courts : « peu d'allergènes »
    assert.deepEqual(
      sharedWords(
        'Peu d’allergènes',
        product({ profile: 'allergènes déclarés' }),
      ),
      [],
    );
  });

  test('les synonymes comptent dans le score mais ne sont pas cités', () => {
    // « gourmand » mène à « vanille » dans le score, mais la fiche ne contient
    // pas le mot du client
    assert.deepEqual(
      sharedWords('Un arôme gourmand', product({ family: 'Fruité' })),
      [],
    );
  });

  test('trois mots au plus, sans doublon', () => {
    const sentence = explainRanking(
      'Vanille, crème, amande, shake, vanille',
      ranked(VANILLE, -1),
    );
    assert.equal(
      sentence,
      'Sa fiche reprend vos mots « vanille », « crème » et « amande ». Application prévue : shake protéiné.',
    );
  });

  test('ni rang ni mot repris : la carte garde le texte de sa fiche', () => {
    assert.equal(
      explainRanking('Un parfum boisé', ranked(VANILLE, -1)),
      undefined,
    );
  });
});
