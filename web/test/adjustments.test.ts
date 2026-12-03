// Le départ des curseurs de l'affinage (ADR 0032), sur cinq crans (ADR 0036) :
// les réglages enregistrés, sinon le cran de départ de la référence que donne
// l'API, sinon le milieu. Les notes du profil et la taille de leurs sphères.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Sensory, SensoryAxis } from '../src/api.ts';
import {
  adjustmentsOf,
  DEFAULT_ADJUSTMENTS,
  noteScales,
  settingsFor,
  startingAdjustments,
  synthesisLines,
} from '../src/labels.ts';
import { dosageStart } from '../src/radar.ts';

const axis = (fields: Partial<SensoryAxis>): SensoryAxis => ({
  key: 'warmth',
  label: '',
  ends: ['', ''],
  need: 50,
  needExpressed: false,
  needCues: [],
  reference: 50,
  referenceCues: [],
  custom: 50,
  weight: 0.25,
  contribution: 0,
  maxContribution: 25,
  ...fields,
});

// Chocolat Noisette : gourmand, sucrosité prononcée, naturalité moyenne
const CHOCOLATE: Sensory = {
  score: 60,
  notice: '',
  axes: [
    axis({ key: 'intensity', reference: 100 }),
    axis({ key: 'warmth', reference: 100, slider: 'temperature', start: 5 }),
    axis({ key: 'sweetness', slider: 'sweetness', start: 5 }),
    axis({ key: 'naturalness', slider: 'naturalness', start: 3 }),
  ],
  notes: [
    { name: 'cacao torréfié', level: 3, weight: 0.333 },
    { name: 'noisette grillée', level: 3, weight: 0.333 },
    { name: 'praliné', level: 3, weight: 0.333 },
  ],
  dosage: {
    min: 0.3,
    max: 0.5,
    unit: 'g/kg',
    driver: 'notes',
    points: [0.3, 0.35, 0.4, 0.45, 0.5],
    start: 0.4,
  },
};

const NOTES = { 'cacao torréfié': 3, 'noisette grillée': 3, praliné: 3 };

test('les curseurs partent du cran de la référence, les notes du cran 3', () => {
  assert.deepEqual(startingAdjustments(CHOCOLATE), {
    temperature: 5,
    sweetness: 5,
    naturalness: 3,
    notes: NOTES,
  });
  assert.deepEqual(adjustmentsOf({ sensory: CHOCOLATE }), {
    temperature: 5,
    sweetness: 5,
    naturalness: 3,
    notes: NOTES,
  });
});

test('un réglage enregistré l’emporte sur le départ, note par note', () => {
  assert.deepEqual(
    adjustmentsOf({
      sensory: CHOCOLATE,
      adjustments: { sweetness: 2, notes: { praliné: 5 } },
    }),
    {
      temperature: 5,
      sweetness: 2,
      naturalness: 3,
      notes: { ...NOTES, praliné: 5 },
    },
  );
});

test('sans référence choisie, les curseurs restent au milieu', () => {
  assert.deepEqual(startingAdjustments(undefined), {});
  assert.deepEqual(adjustmentsOf({}), DEFAULT_ADJUSTMENTS);
});

test('cinq crans par réglage, dans les deux univers', () => {
  for (const universe of ['flavor', 'fragrance'] as const) {
    for (const setting of settingsFor(universe)) {
      assert.deepEqual(
        setting.levels.map(({ value }) => value),
        [1, 2, 3, 4, 5],
      );
      assert.ok(setting.levels.every(({ label, line }) => label && line));
    }
  }
});

test('les sphères : même taille à égalité, l’aire suit le poids relatif', () => {
  assert.deepEqual(noteScales([3, 3, 3]), [1, 1, 1]);
  const [up, down] = noteScales([5, 3, 3]);
  assert.ok(up > 1 && down < 1);
  // Bornées, pour que la scène reste lisible
  const extreme = noteScales([5, 1, 1, 1]);
  assert.ok(extreme.every((scale) => scale >= 0.6 && scale <= 1.6));
});

test('la synthèse dit l’équilibre des notes s’il s’écarte de la référence', () => {
  const base = adjustmentsOf({ sensory: CHOCOLATE });
  assert.ok(
    !synthesisLines('flavor', base, {}).some((line) =>
      line.includes('praliné'),
    ),
  );
  const tuned = { ...base, notes: { ...base.notes, praliné: 5 } };
  assert.ok(
    synthesisLines('flavor', tuned, {}).some((line) =>
      line.includes('praliné (intense)'),
    ),
  );
});

test('le dosage suit la moyenne des notes, entre deux crans au besoin', () => {
  assert.equal(dosageStart(CHOCOLATE, { notes: NOTES }), 0.4);
  assert.equal(
    dosageStart(CHOCOLATE, { notes: { ...NOTES, praliné: 5 } }),
    0.433,
  );
  assert.equal(
    dosageStart(CHOCOLATE, {
      notes: { 'cacao torréfié': 5, 'noisette grillée': 5, praliné: 5 },
    }),
    0.5,
  );
});
