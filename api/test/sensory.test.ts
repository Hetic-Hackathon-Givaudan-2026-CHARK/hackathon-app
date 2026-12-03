// Tests du radar et du score sensoriels (ADR 0019). Fiches tirées du
// catalogue de démonstration, pour ne dépendre ni de la base ni du réseau.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  AXIS_ORDER,
  EXPRESSED_WEIGHT,
  INFERRED_WEIGHT,
  type SensoryInput,
  sensoryProfile,
  startLevel,
} from '../src/sensory.ts';

const MASQUANT = {
  family: 'Fonctionnel',
  profile: 'neutralise les notes amères et métalliques des protéines',
  intensity: 'faible',
  naturalness: 'naturel',
};

const LEA: SensoryInput = {
  universe: 'flavor',
  brief: 'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
  qualification: { constraint: 'no_sugar' },
  product: MASQUANT,
  adjustments: { temperature: 'balanced', sweetness: 'moderate' },
};

const axis = (input: SensoryInput, key: string) =>
  sensoryProfile(input).axes.find((item) => item.key === key)!;

describe('sensoryProfile', () => {
  test('est déterministe : mêmes entrées, même résultat', () => {
    assert.deepEqual(sensoryProfile(LEA), sensoryProfile(structuredClone(LEA)));
  });

  test('ne porte que les 4 axes sensoriels, dans l’ordre du radar', () => {
    const keys = sensoryProfile(LEA).axes.map((item) => item.key);
    assert.deepEqual(keys, AXIS_ORDER);
    assert.deepEqual([...keys].sort(), [
      'intensity',
      'naturalness',
      'sweetness',
      'warmth',
    ]);
  });

  test('le score est la somme arrondie des contributions de chaque axe', () => {
    const sensory = sensoryProfile(LEA);
    const sum = sensory.axes.reduce(
      (total, item) => total + item.contribution,
      0,
    );
    assert.equal(sensory.score, Math.round(sum));
    for (const item of sensory.axes) {
      assert.ok(item.contribution >= 0);
      assert.ok(item.contribution <= item.maxContribution);
    }
    const shares = sensory.axes.reduce((total, item) => total + item.weight, 0);
    assert.ok(Math.abs(shares - 1) < 0.01);
  });

  test('le besoin vient du brief et des réponses', () => {
    const warmth = axis(LEA, 'warmth');
    assert.equal(warmth.need, 100);
    assert.equal(warmth.needExpressed, true);
    assert.deepEqual(warmth.needCues, ['vanille-caramel']);
    const sweetness = axis(LEA, 'sweetness');
    assert.equal(sweetness.need, 0);
    assert.ok(sweetness.needCues.includes('réponse « sans sucre ajouté »'));
  });

  test('un axe dont le brief ne dit rien suit la référence, à demi-poids', () => {
    const intensity = axis(LEA, 'intensity');
    const warmth = axis(LEA, 'warmth');
    assert.equal(intensity.needExpressed, false);
    assert.equal(intensity.need, intensity.reference);
    // Les parts sont arrondies au millième
    assert.ok(
      Math.abs(
        intensity.weight / warmth.weight - INFERRED_WEIGHT / EXPRESSED_WEIGHT,
      ) < 0.01,
    );
  });

  test('la référence est placée par les champs de sa fiche', () => {
    assert.equal(axis(LEA, 'intensity').reference, 0); // « faible »
    assert.equal(axis(LEA, 'naturalness').reference, 50); // « naturel »
    const fragrance = sensoryProfile({
      universe: 'fragrance',
      brief: 'Un gel douche au parfum boisé élégant, pas trop sec',
      product: {
        family: 'Boisé',
        profile: 'santal, cèdre, ambre doux',
        intensity: 'moyenne',
        naturalness: "30 % d'origine naturelle",
      },
    });
    const natural = fragrance.axes.find((item) => item.key === 'naturalness')!;
    assert.equal(natural.reference, 30);
    const warm = fragrance.axes.find((item) => item.key === 'warmth')!;
    assert.equal(warm.reference, 100);
    assert.ok(warm.referenceCues.includes('famille : Boisé'));
  });

  test('un curseur vers le besoin fait gagner les points annoncés par ses niveaux', () => {
    const before = sensoryProfile(LEA);
    const warmth = before.axes.find((item) => item.key === 'warmth')!;
    assert.equal(warmth.slider, 'temperature');
    // ADR 0036 : cinq crans ; « balanced », un ancien niveau, est le cran 3
    assert.equal(warmth.levels!.length, 5);
    const balanced = warmth.levels![2];
    const warm = warmth.levels![4];
    assert.equal(balanced.value, 3);
    assert.equal(balanced.contribution, warmth.contribution);

    const after = sensoryProfile({
      ...LEA,
      adjustments: { ...LEA.adjustments, temperature: 5 },
    });
    assert.ok(after.score > before.score);
    const gained = warm.contribution - balanced.contribution;
    assert.ok(Math.abs(after.score - before.score - gained) <= 1);
    assert.equal(
      after.axes.find((item) => item.key === 'warmth')!.contribution,
      warm.contribution,
    );
  });

  test('en parfums, le curseur « Intensité » (clé sweetness) règle l’axe intensité', () => {
    const fragrance = sensoryProfile({
      universe: 'fragrance',
      brief: 'Une senteur boisée intense',
      product: { family: 'Boisé', intensity: 'forte' },
      adjustments: { sweetness: 'pronounced' },
    });
    const intensity = fragrance.axes.find((item) => item.key === 'intensity')!;
    assert.equal(intensity.slider, 'sweetness');
    assert.equal(intensity.custom, 100);
    const sweetness = fragrance.axes.find((item) => item.key === 'sweetness')!;
    assert.equal(sweetness.slider, undefined);
    assert.equal(sweetness.custom, sweetness.reference);
  });

  test('allergènes, certifications et application ne touchent ni le radar ni le score', () => {
    const base = sensoryProfile(LEA);
    const withCompatibility = sensoryProfile({
      ...LEA,
      product: {
        ...MASQUANT,
        allergens: 'fruits à coque (amande)',
        certifications: ['vegan', 'halal'],
        application: 'shake protéiné',
      } as SensoryInput['product'],
    });
    assert.deepEqual(withCompatibility, base);
    // Un brief qui exige « vegan » ou « sans allergène » ne place aucun axe
    const strict = sensoryProfile({
      ...LEA,
      brief: `${LEA.brief}, vegan, halal, sans allergène`,
    });
    assert.deepEqual(strict, base);
  });

  test('« sans sucre » n’est pas compté comme « sucré »', () => {
    const sweetness = axis(
      {
        ...LEA,
        brief: 'Une boisson zéro sucre, pas trop sucrée',
        qualification: {},
      },
      'sweetness',
    );
    assert.equal(sweetness.need, 0);
  });

  test('« romarin » n’est pas une note marine', () => {
    const warmth = axis(
      {
        universe: 'fragrance',
        brief: 'Un nettoyant au romarin',
        product: { family: 'Aromatique' },
      },
      'warmth',
    );
    assert.equal(warmth.needExpressed, false);
  });
});

// ADR 0031 : la position de la référence vient des mesures de l'équipe Data
// (pack de données) ; un axe non mesuré garde la déduction par les mots
describe('positions mesurées du pack', () => {
  const reference = (id: string, profile: string, family: string) =>
    Object.fromEntries(
      sensoryProfile({
        universe: 'flavor',
        brief: 'Un arôme pour ma boisson',
        product: { id, family, profile, intensity: 'moyenne' },
      }).axes.map((axis) => [axis.key, axis]),
    );

  test('Mangue Passion prend ses quatre positions mesurées', () => {
    const axes = reference(
      'PR-001',
      'mangue mûre, fruit de la passion, note tropicale',
      'Fruité',
    );
    assert.equal(axes.warmth.reference, 50);
    assert.equal(axes.sweetness.reference, 100);
    assert.equal(axes.intensity.reference, 50);
    assert.equal(axes.naturalness.reference, 50);
    assert.match(axes.sweetness.referenceCues.join(), /mesuré/);
  });

  test('le masquant, sans goût propre, garde la déduction sur la fraîcheur et la douceur', () => {
    const measured = reference(
      'PR-014',
      'neutre, masque l’amertume',
      'Fonctionnel',
    );
    const deduced = reference('', 'neutre, masque l’amertume', 'Fonctionnel');
    assert.equal(measured.warmth.reference, deduced.warmth.reference);
    assert.equal(measured.sweetness.reference, deduced.sweetness.reference);
    assert.equal(measured.intensity.reference, 0);
  });
});

// ADR 0032 : sans réglage enregistré, chaque curseur part du niveau le plus
// proche de la position de la référence ; un réglage enregistré l'emporte
describe('curseurs au départ de la référence', () => {
  const CHOCOLATE = {
    id: 'PR-006',
    family: 'Gourmand',
    profile: 'cacao torréfié, noisette grillée, praliné',
    intensity: 'forte',
    naturalness: 'naturel',
  };
  const axes = (input: SensoryInput) =>
    Object.fromEntries(sensoryProfile(input).axes.map((a) => [a.key, a]));
  const brief = 'Un arôme pour ma boisson protéinée';

  test('Chocolat Noisette : les curseurs partent de ses positions mesurées', () => {
    const by = axes({ universe: 'flavor', brief, product: CHOCOLATE });
    assert.equal(by.warmth.start, 5);
    assert.equal(by.sweetness.start, 5);
    assert.equal(by.naturalness.start, 3);
    // En arômes, aucun curseur ne règle l'intensité
    assert.equal(by.intensity.start, undefined);
    // Au départ, le profil personnalisé se confond avec la référence
    for (const axis of Object.values(by)) {
      assert.equal(axis.custom, axis.reference, axis.key);
    }
  });

  test('un réglage enregistré l’emporte sur le départ', () => {
    const by = axes({
      universe: 'flavor',
      brief,
      product: CHOCOLATE,
      adjustments: { temperature: 'fresh' },
    });
    // Un ancien niveau enregistré se lit sur le cran 1
    assert.equal(by.warmth.custom, 0);
    assert.equal(by.warmth.start, 5);
    assert.equal(by.sweetness.custom, 100);
    // Un cran intermédiaire
    const second = axes({
      universe: 'flavor',
      brief,
      product: CHOCOLATE,
      adjustments: { temperature: 2 },
    });
    assert.equal(second.warmth.custom, 25);
  });

  test('en parfums, le curseur « Intensité » part de l’intensité mesurée', () => {
    const by = axes({
      universe: 'fragrance',
      brief: 'Un parfum pour notre gel douche',
      product: {
        id: 'PR-019',
        family: 'Hespéridé',
        profile: 'bergamote, citron, mandarine',
        intensity: 'forte',
        naturalness: '60 % d’origine naturelle',
      },
    });
    assert.equal(by.warmth.start, 1);
    assert.equal(by.intensity.start, 5);
    // 60 % d'origine naturelle : le cran le plus proche est le milieu
    assert.equal(by.naturalness.start, 3);
    assert.equal(by.naturalness.custom, 50);
  });

  test('le masquant, sans mesure, part de la position déduite', () => {
    const by = axes({
      universe: 'flavor',
      brief,
      product: { id: 'PR-014', ...MASQUANT },
    });
    for (const key of ['warmth', 'sweetness'] as const) {
      const levels = by[key].levels!;
      assert.equal(
        by[key].start,
        levels[startLevel(by[key].reference)].value,
        key,
      );
    }
  });

  test('le cran le plus proche ; à égalité, le plus proche du milieu', () => {
    assert.equal(startLevel(0), 0);
    assert.equal(startLevel(10), 0);
    assert.equal(startLevel(12.5), 1);
    assert.equal(startLevel(25), 1);
    assert.equal(startLevel(37.5), 2);
    assert.equal(startLevel(50), 2);
    assert.equal(startLevel(62.5), 2);
    assert.equal(startLevel(75), 3);
    assert.equal(startLevel(87.5), 3);
    assert.equal(startLevel(100), 4);
  });
});
