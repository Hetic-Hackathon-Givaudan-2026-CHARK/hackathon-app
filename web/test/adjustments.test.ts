// Le départ des curseurs de l'affinage (ADR 0032) : les réglages enregistrés,
// sinon le niveau de départ de la référence que donne l'API, sinon le milieu
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Sensory, SensoryAxis } from '../src/api.ts';
import {
  adjustmentsOf,
  DEFAULT_ADJUSTMENTS,
  startingAdjustments,
} from '../src/labels.ts';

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
    axis({
      key: 'warmth',
      reference: 100,
      slider: 'temperature',
      start: 'warm',
    }),
    axis({ key: 'sweetness', slider: 'sweetness', start: 'pronounced' }),
    axis({ key: 'naturalness', slider: 'naturalness', start: 'moderate' }),
  ],
};

test('les curseurs partent du niveau de la référence', () => {
  assert.deepEqual(startingAdjustments(CHOCOLATE), {
    temperature: 'warm',
    sweetness: 'pronounced',
    naturalness: 'moderate',
  });
  assert.deepEqual(adjustmentsOf({ sensory: CHOCOLATE }), {
    temperature: 'warm',
    sweetness: 'pronounced',
    naturalness: 'moderate',
  });
});

test('un réglage enregistré l’emporte sur le départ', () => {
  assert.deepEqual(
    adjustmentsOf({
      sensory: CHOCOLATE,
      adjustments: { sweetness: 'discreet' },
    }),
    { temperature: 'warm', sweetness: 'discreet', naturalness: 'moderate' },
  );
});

test('sans référence choisie, les curseurs restent au milieu', () => {
  assert.deepEqual(startingAdjustments(undefined), {});
  assert.deepEqual(adjustmentsOf({}), DEFAULT_ADJUSTMENTS);
});
