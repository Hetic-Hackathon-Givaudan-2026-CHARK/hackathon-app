// Langues de l'interface client (ADR 0025). Chaque texte passé à t() ou
// marqué N_() a sa traduction anglaise et allemande, avec les mêmes valeurs
// {nom} ; aucune traduction ne reste sans texte ; l'assistant lit un brief
// écrit en anglais ou en allemand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { DE } from '../src/i18n/de.ts';
import { EN } from '../src/i18n/en.ts';
import { setLang, t } from '../src/i18n/index.ts';
import { understand } from '../src/labels.ts';

// Les modules du parcours client (CHARK Intelligence, interne, reste en
// français)
const SOURCES = ['main.ts', 'labels.ts', 'alerts.ts', 'radar.ts', 'api.ts'];

const read = (file: string) =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

// Les textes du code : t('…'), t("…") et N_('…')
function messages(): Set<string> {
  const found = new Set<string>();
  for (const file of SOURCES) {
    for (const [, , text] of read(file).matchAll(
      /\b(?:t|N_)\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g,
    )) {
      found.add(text.replace(/\\(['"\\])/g, '$1'));
    }
  }
  return found;
}

const names = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();

describe('dictionnaires', () => {
  const used = messages();

  test('les textes sont bien trouvés dans le code', () => {
    assert.ok(used.size > 400, `${used.size} textes seulement`);
    assert.ok(used.has('Nouvelle conversation'));
    assert.ok(used.has('Bonjour {name}'));
  });

  for (const [lang, dictionary] of [
    ['anglais', EN],
    ['allemand', DE],
  ] as const) {
    test(`chaque texte a sa traduction en ${lang}, mêmes valeurs`, () => {
      const missing = [...used].filter((text) => !(text in dictionary));
      assert.deepEqual(
        missing,
        [],
        `${missing.length} texte(s) sans traduction`,
      );
      const mismatched = [...used].filter(
        (text) =>
          names(text).join() !== names(dictionary[text] ?? '').join() ||
          !dictionary[text]?.trim(),
      );
      assert.deepEqual(mismatched, []);
    });

    test(`aucune traduction en ${lang} sans texte dans le code`, () => {
      const orphans = Object.keys(dictionary).filter((text) => !used.has(text));
      assert.deepEqual(orphans, []);
    });
  }

  test('un texte de t() est toujours écrit en entier, jamais calculé', () => {
    for (const file of SOURCES) {
      assert.doesNotMatch(read(file), /\bt\(\s*`/, file);
    }
  });

  test('t() traduit et recopie les valeurs', () => {
    setLang('en');
    assert.equal(
      t('Bonjour {name}', { name: 'Léa' }),
      EN['Bonjour {name}'].replace('{name}', 'Léa'),
    );
    setLang('de');
    assert.equal(t('Nouvelle conversation'), DE['Nouvelle conversation']);
    setLang('fr');
    assert.equal(t('Bonjour {name}', { name: 'Léa' }), 'Bonjour Léa');
    assert.equal(
      t('Texte absent des dictionnaires'),
      'Texte absent des dictionnaires',
    );
  });
});

describe('brief en anglais ou en allemand', () => {
  test('anglais : produit, contrainte, marché, volume', () => {
    assert.deepEqual(
      understand(
        'flavor',
        'A vanilla flavour for my protein shake, sugar-free, for the German market, 300 kg a year',
      ),
      {
        productType: 'Boisson protéinée',
        answers: {
          constraint: 'no_sugar',
          market: 'Allemagne',
          volume: 'gt100',
        },
      },
    );
  });

  test('allemand : produit, contrainte, lancement', () => {
    assert.deepEqual(
      understand(
        'fragrance',
        'Ein langanhaltender Duft für unsere Kerzen, in 4 Monaten',
      ),
      {
        productType: 'Bougie ou parfum d’ambiance',
        answers: { constraint: 'longevity', launch: 'lt6m' },
      },
    );
  });

  test('le français est lu comme avant', () => {
    assert.deepEqual(
      understand('flavor', 'Un yaourt à la fraise pour la Belgique'),
      {
        productType: 'Produit laitier',
        answers: { market: 'Belgique' },
      },
    );
  });
});
