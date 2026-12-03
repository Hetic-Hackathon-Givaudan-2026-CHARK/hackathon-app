// La scène des notes (ADR 0018) et ses visuels 3D (ADR 0029, #81 puis #107) :
// un visuel quand il existe, une forme sinon, jamais deux fois le même
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sceneNotes } from '../src/labels.ts';

const images = (profile: string) =>
  sceneNotes(profile).map((note) => note.image ?? null);

test('une note reconnue prend son visuel, les autres gardent leur forme', () => {
  assert.deepEqual(images('vanille crémeuse, amande, biscuit'), [
    '/img/ingredients/vanille.png',
    '/img/ingredients/amande.png',
    null,
  ]);
  assert.deepEqual(images('pomme verte, poire, feuilles vertes'), [
    null,
    null,
    null,
  ]);
});

test('un même visuel ne revient pas deux fois dans une scène', () => {
  assert.deepEqual(images('cacao torréfié, noisette grillée, praliné'), [
    '/img/ingredients/chocolat.png',
    '/img/ingredients/pate-a-tartiner.png',
    null,
  ]);
  assert.deepEqual(images('mangue mûre, fruit de la passion'), [
    '/img/ingredients/mangue-passion.png',
    null,
  ]);
});

test('le citron vert, le thé matcha et la fleur de sel ont leur propre visuel', () => {
  assert.deepEqual(images('yuzu, citron vert, amertume douce'), [
    '/img/ingredients/citron-yuzu.png',
    '/img/ingredients/citron-vert.png',
    null,
  ]);
  assert.deepEqual(images('thé matcha, céréale douce, note lactée végétale'), [
    '/img/ingredients/matcha.png',
    null,
    '/img/ingredients/lait.png',
  ]);
  assert.deepEqual(images('caramel cuit, beurre, fleur de sel'), [
    null,
    '/img/ingredients/beurre.png',
    '/img/ingredients/fleur-de-sel.png',
  ]);
  assert.deepEqual(images('notes marines, sel, algue, bois flotté'), [
    '/img/ingredients/marin.png',
    '/img/ingredients/fleur-de-sel.png',
    null,
    '/img/ingredients/santal.png',
  ]);
});

test('chaque visuel de la table existe dans web/public', () => {
  const profile = [
    'vanille, miel, café, cacao, praliné, yaourt, crème, lait, menthe',
    'cannelle, coco, banane, mangue, pêche, fraise, cerise, amande, beurre',
    'fleur de sel, citron vert, yuzu, bergamote, matcha, thé vert',
    'protéines, fumée, rose, néroli, lavande, coton, marin, ambre, vétiver',
    'santal',
  ].join(', ');
  // La scène s'arrête à 4 notes : on teste par paquets de 4
  const words = profile.split(', ');
  const seen = new Set<string>();
  for (let start = 0; start < words.length; start += 4) {
    for (const image of images(words.slice(start, start + 4).join(', '))) {
      assert.ok(image, 'visuel attendu');
      assert.ok(
        existsSync(new URL(`../public${image}`, import.meta.url)),
        `${image} absent`,
      );
      seen.add(image);
    }
  }
  assert.equal(seen.size, 34);
});

test('#107 : chaque référence du catalogue a un visuel, sauf Pomme Verte Croquante', () => {
  const pack = JSON.parse(
    readFileSync(
      new URL('../../docs/contrats/chark_data_pack.json', import.meta.url),
      'utf8',
    ),
  ) as { catalogue: Record<string, { reference: string; profile: string }> };
  const without = Object.values(pack.catalogue)
    .filter(({ profile }) => !sceneNotes(profile).some((note) => note.image))
    .map(({ reference }) => reference);
  // Son visuel n'a pas été téléversé avec le ticket
  assert.deepEqual(without, ['FRG-114']);
});
