// La scène des notes (ADR 0018) et ses visuels 3D (ADR 0029, #81) : un
// visuel quand il existe, une forme sinon, jamais deux fois le même
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { sceneNotes } from '../src/labels.ts';

const images = (profile: string) =>
  sceneNotes(profile).map((note) => note.image ?? null);

test('une note reconnue prend son visuel, les autres gardent leur forme', () => {
  assert.deepEqual(images('vanille crémeuse, amande, biscuit'), [
    '/img/ingredients/vanille.png',
    null,
    null,
  ]);
  assert.deepEqual(images('mangue mûre, fruit de la passion'), [null, null]);
});

test('un même visuel ne revient pas deux fois dans une scène', () => {
  assert.deepEqual(images('cacao torréfié, noisette grillée, praliné'), [
    '/img/ingredients/chocolat.png',
    '/img/ingredients/pate-a-tartiner.png',
    null,
  ]);
});

test('chaque visuel de la table existe dans web/public', () => {
  const profile =
    'vanille, miel, café, cacao, praliné, yaourt, crème, lait, menthe, cannelle, coco, banane';
  // La scène s'arrête à 4 notes : on teste par paquets de 4
  const words = profile.split(', ');
  for (let start = 0; start < words.length; start += 4) {
    for (const image of images(words.slice(start, start + 4).join(', '))) {
      assert.ok(image, 'visuel attendu');
      assert.ok(
        existsSync(new URL(`../public${image}`, import.meta.url)),
        `${image} absent`,
      );
    }
  }
});
