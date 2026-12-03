// Les descriptions de la fenêtre « Catalogue Givaudan » (#94) : le type de
// produit et une note, en 3 ou 4 mots, dans un français, un anglais et un
// allemand corrects
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import type { Universe } from '../src/catalogue.ts';
import { describeReference } from '../src/references.ts';

type Text = { family: string; profile: string };
const catalogue = JSON.parse(
  readFileSync(
    new URL('../../docs/contrats/chark_data_pack.json', import.meta.url),
    'utf8',
  ),
).catalogue as Record<
  string,
  Text & { universe: Universe; translations: Record<'en' | 'de', Text> }
>;

// Les mots d'une description, sans le point médian
const words = (text: string) => text.split(/\s+/).filter((w) => w !== '·');

describe('descriptions du catalogue', () => {
  test('chaque fiche tient en 5 mots au plus, dans les trois langues', () => {
    for (const product of Object.values(catalogue)) {
      for (const lang of ['fr', 'en', 'de'] as const) {
        const text = lang === 'fr' ? product : product.translations[lang];
        const description = describeReference(
          product.universe,
          lang,
          text.family,
          text.profile,
        );
        assert.ok(words(description).length <= 5, description);
      }
    }
  });

  test('un profil rédigé en phrase laisse le type seul (le masquant)', () => {
    const profile = 'neutralise les notes amères et métalliques des protéines';
    assert.equal(
      describeReference('flavor', 'fr', 'Fonctionnel', profile),
      'Arôme fonctionnel',
    );
    assert.equal(
      describeReference('flavor', 'fr', 'Agrume', 'zeste de citron, gingembre'),
      'Arôme agrume · zeste de citron',
    );
  });

  test('en allemand, l’adjectif précède le nom et s’accorde', () => {
    assert.equal(
      describeReference('flavor', 'de', 'Genussvoll', 'gekochtes Karamell'),
      'Genussvolles Aroma · gekochtes Karamell',
    );
    assert.equal(
      describeReference('fragrance', 'de', 'Holzig', 'Sandelholz'),
      'Holziger Duft · Sandelholz',
    );
    assert.equal(
      describeReference('fragrance', 'de', 'Sauber', 'saubere Baumwolle'),
      'Sauberer Duft · saubere Baumwolle',
    );
    assert.equal(
      describeReference('flavor', 'de', 'Zitrus', 'Zitronenschale'),
      'Zitrusaroma · Zitronenschale',
    );
    assert.equal(
      describeReference('flavor', 'en', 'Indulgent', 'creamy vanilla'),
      'Indulgent flavour · creamy vanilla',
    );
  });
});
