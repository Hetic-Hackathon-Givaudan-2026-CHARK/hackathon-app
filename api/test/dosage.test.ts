// ADR 0036 (#106) : les notes du profil réglées de 1 à 5 et leurs poids
// relatifs perçus, le dosage conseillé (fourchette de la fiche, point de
// départ selon l'intensité) et la mention réglementaire déduite
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dosageAt, type SensoryInput, sensoryProfile } from '../src/sensory.ts';

// Vanille Amande (FLV-207) pour un biscuit
const VANILLA: SensoryInput = {
  universe: 'flavor',
  brief: 'Un arôme vanille amande pour un biscuit',
  application: 'Biscuit ou confiserie',
  product: {
    id: 'PR-007',
    family: 'Gourmand',
    profile: 'vanille crémeuse, amande, biscuit',
    intensity: 'moyenne',
    naturalness: 'nature-identique',
    dosage: '0,20 à 0,30 %',
  },
};

describe('les notes du profil', () => {
  test('chaque note part du cran 3 : poids égaux', () => {
    const { notes } = sensoryProfile(VANILLA);
    assert.deepEqual(
      notes.map(({ name, level }) => `${name} ${level}`),
      ['vanille crémeuse 3', 'amande 3', 'biscuit 3'],
    );
    assert.ok(notes.every(({ weight }) => weight === 0.333));
  });

  test('poids relatifs : monter une note fait paraître les autres plus discrètes', () => {
    const { notes } = sensoryProfile({
      ...VANILLA,
      adjustments: { notes: { amande: 5 } },
    });
    const by = Object.fromEntries(notes.map((note) => [note.name, note]));
    assert.equal(by.amande.weight, 0.455);
    assert.equal(by.biscuit.weight, 0.273);
    assert.ok(by.amande.weight > by.biscuit.weight);
  });

  test('un cran hors de 1 à 5 est ignoré ; quatre notes au plus', () => {
    const { notes } = sensoryProfile({
      ...VANILLA,
      product: { ...VANILLA.product, profile: 'a, b, c, d, e' },
      adjustments: { notes: { a: 7, b: 0 } },
    });
    assert.equal(notes.length, 4);
    assert.ok(notes.every(({ level }) => level === 3));
  });

  test('les notes ne changent ni le radar ni le score', () => {
    const base = sensoryProfile(VANILLA);
    const tuned = sensoryProfile({
      ...VANILLA,
      adjustments: { notes: { amande: 5, biscuit: 1 } },
    });
    assert.equal(tuned.score, base.score);
    assert.deepEqual(tuned.axes, base.axes);
  });
});

describe('le dosage conseillé', () => {
  test('la fourchette de la fiche, en g/kg pour un biscuit, et le point de départ au milieu', () => {
    const { dosage } = sensoryProfile(VANILLA);
    assert.ok(dosage);
    assert.equal(dosage.min, 0.2);
    assert.equal(dosage.max, 0.3);
    assert.equal(dosage.unit, 'g/kg');
    assert.equal(dosage.driver, 'notes');
    assert.deepEqual(dosage.points, [0.2, 0.225, 0.25, 0.275, 0.3]);
    assert.equal(dosage.start, 0.25);
  });

  test('en arômes, la moyenne des notes déplace le point de départ', () => {
    const strong = sensoryProfile({
      ...VANILLA,
      adjustments: { notes: { 'vanille crémeuse': 5, amande: 5, biscuit: 5 } },
    });
    assert.equal(strong.dosage?.start, 0.3);
    const mixed = sensoryProfile({
      ...VANILLA,
      adjustments: { notes: { 'vanille crémeuse': 5, amande: 4 } },
    });
    // Moyenne 4 : le 4e cran
    assert.equal(mixed.dosage?.start, 0.275);
    assert.equal(dosageAt([0.2, 0.225, 0.25, 0.275, 0.3], 3.5), 0.263);
  });

  test('une boisson se dose en mL/L', () => {
    const { dosage } = sensoryProfile({
      ...VANILLA,
      application: 'Boisson protéinée',
    });
    assert.equal(dosage?.unit, 'mL/L');
  });

  test('en parfums, le curseur Intensité règle le point de départ', () => {
    const citrus: SensoryInput = {
      universe: 'fragrance',
      brief: 'Un parfum pour notre gel douche',
      application: 'Savon ou gel douche',
      product: {
        id: 'PR-019',
        family: 'Hespéridé',
        profile: 'bergamote, citron, mandarine',
        intensity: 'forte',
        naturalness: '60 % d’origine naturelle',
        dosage: '0,5 à 1,0 %',
      },
    };
    // Intensité mesurée forte : le curseur part du cran 5
    assert.equal(sensoryProfile(citrus).dosage?.start, 1);
    const discreet = sensoryProfile({
      ...citrus,
      adjustments: { sweetness: 1 },
    });
    assert.equal(discreet.dosage?.driver, 'intensity');
    assert.equal(discreet.dosage?.start, 0.5);
    assert.equal(discreet.dosage?.unit, 'g/kg');
  });

  test('la précision de la fiche suit la langue du client', () => {
    const neroli: SensoryInput = {
      universe: 'fragrance',
      brief: 'Un parfum fin',
      product: {
        id: 'PR-024',
        family: 'Floral',
        profile: 'néroli, fleur d’oranger, miel',
        dosage: '10 à 15 % en parfum fin',
      },
    };
    assert.equal(sensoryProfile(neroli).dosage?.context, 'en parfum fin');
    assert.equal(
      sensoryProfile({ ...neroli, lang: 'en' }).dosage?.context,
      'in fine fragrance',
    );
  });

  test('sans fourchette lisible, pas de dosage', () => {
    const { dosage } = sensoryProfile({
      ...VANILLA,
      product: { ...VANILLA.product, dosage: 'selon application' },
    });
    assert.equal(dosage, undefined);
  });
});

describe('la mention réglementaire', () => {
  test('« nature-identique » donne « Arôme », « naturel » donne « Arôme naturel »', () => {
    assert.equal(sensoryProfile(VANILLA).mention, 'Arôme');
    const natural = { ...VANILLA.product, naturalness: '100 % naturel' };
    assert.equal(
      sensoryProfile({ ...VANILLA, product: natural }).mention,
      'Arôme naturel',
    );
    assert.equal(
      sensoryProfile({ ...VANILLA, product: natural, lang: 'en' }).mention,
      'Natural flavouring',
    );
    assert.equal(
      sensoryProfile({ ...VANILLA, product: natural, lang: 'de' }).mention,
      'Natürliches Aroma',
    );
  });

  test('pas de mention pour un parfum', () => {
    const { mention } = sensoryProfile({
      universe: 'fragrance',
      brief: 'Un parfum',
      product: { naturalness: '60 % d’origine naturelle' },
    });
    assert.equal(mention, undefined);
  });
});
