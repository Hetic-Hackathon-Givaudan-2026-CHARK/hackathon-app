// Langues de l'API (ADR 0025) : Accept-Language choisit la langue des textes
// que l'API rédige ; le français reste le défaut, et les textes français ne
// changent pas.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, test } from 'node:test';
import { glossaryOf, type Product } from '../src/catalogue.ts';
import { evaluate, type Need } from '../src/compatibility.ts';
import { listOf, parseLang } from '../src/i18n.ts';
import { ERRORS, translateError } from '../src/messages.ts';
import { sampleOffer } from '../src/qualification.ts';
import { explainRanking } from '../src/ranking.ts';
import { sensoryProfile } from '../src/sensory.ts';

const product = (fields: Partial<Product>): Product => ({
  id: 'PR-007',
  reference: 'FLV-207',
  name: 'Vanille Amande',
  universe: 'flavor',
  family: 'Gourmand',
  profile: 'vanille, amande, crème',
  application: 'shake protéiné',
  badges: ['Disponible'],
  status: 'approved',
  allergens: 'aucun',
  certifications: ['vegan'],
  markets: ['France', 'Belgique'],
  ...fields,
});

describe('Accept-Language', () => {
  test('la langue connue la mieux notée, sinon le français', () => {
    assert.equal(parseLang('en-GB,en;q=0.9,fr;q=0.8'), 'en');
    assert.equal(parseLang('de-CH,de;q=0.9'), 'de');
    assert.equal(parseLang('fr;q=0.2,en;q=0.8'), 'en');
    assert.equal(parseLang('es,it'), 'fr');
    assert.equal(parseLang('en;q=0,de;q=0.5'), 'de');
    assert.equal(parseLang(undefined), 'fr');
    assert.equal(parseLang(''), 'fr');
  });

  test('les listes se lient dans chaque langue', () => {
    assert.equal(listOf(['a', 'b', 'c'], 'fr'), 'a, b et c');
    assert.equal(listOf(['a', 'b'], 'en'), 'a and b');
    assert.equal(listOf(['a'], 'de'), 'a');
  });
});

describe('messages d’erreur', () => {
  test('chaque message a sa traduction, valeurs recopiées', () => {
    for (const [french, translations] of Object.entries(ERRORS)) {
      const sample = french.replace(/\{(\w+)\}/g, (_, name) => `<${name}>`);
      for (const lang of ['en', 'de'] as const) {
        const expected = translations[lang].replace(
          /\{(\w+)\}/g,
          (_, name) => `<${name}>`,
        );
        assert.equal(translateError(sample, lang), expected, french);
      }
      assert.equal(translateError(sample, 'fr'), sample);
    }
    assert.equal(
      translateError('Commande minimale : 25 kg', 'de'),
      'Mindestbestellmenge: 25 kg',
    );
    assert.equal(translateError('Message inconnu', 'en'), 'Message inconnu');
  });

  // Les messages écrits dans les routes et les fonctions de validation : un
  // message ajouté sans traduction fait échouer ce test
  test('tous les messages des routes sont traduits', () => {
    const dir = new URL('../src/', import.meta.url);
    const patterns = [
      /badRequest\(res, ['"]([^'"]+)['"]\)/g,
      /error:\s*['"]([^'"]+)['"]/g,
      /fail\(res, \d+, ['"]([^'"]+)['"]\)/g,
      /return ['"]([^'"]+ [^'"]+)['"];/g,
    ];
    const files = [
      'app.ts',
      'session.ts',
      'projects.ts',
      'orders.ts',
      'versions.ts',
      'internal.ts',
    ];
    const missing: string[] = [];
    for (const file of readdirSync(dir).filter((name) =>
      files.includes(name),
    )) {
      const source = readFileSync(new URL(file, dir), 'utf8');
      for (const pattern of patterns) {
        for (const [, message] of source.matchAll(pattern)) {
          if (!ERRORS[message]) missing.push(`${file} : ${message}`);
        }
      }
    }
    assert.deepEqual(missing, []);
  });
});

describe('textes rédigés par l’API', () => {
  const ranked = { product: product({}), matchScore: 90, dataRank: 0 };
  const brief = 'Un arôme vanille pour mon shake';

  test('« Pourquoi cette référence ? » dans les trois langues', () => {
    assert.equal(
      explainRanking(brief, ranked),
      'Notre recherche dans le catalogue la place en tête pour votre brief, et sa fiche reprend vos mots « vanille » et « shake ». Application prévue : shake protéiné.',
    );
    assert.equal(
      explainRanking(brief, ranked, 'en'),
      'Our catalogue search ranks it first for your brief, and its sheet uses your words “vanille” and “shake”. Intended application: shake protéiné.',
    );
    assert.equal(
      explainRanking(brief, { ...ranked, dataRank: -1 }, 'de'),
      'Ihr Datenblatt greift Ihre Wörter „vanille“ und „shake“ auf. Vorgesehene Anwendung: shake protéiné.',
    );
  });

  test('« En clair » dans la langue demandée, le terme reste celui de la fiche', () => {
    const [family, status] = glossaryOf(product({}), 'en');
    assert.deepEqual(family, {
      term: 'gourmand',
      plain: 'Notes that recall pastries: vanilla, almond, biscuit.',
    });
    assert.equal(status.term, 'disponible');
    assert.match(glossaryOf(product({}), 'de')[0].plain, /Gebäck/);
  });

  test('critères de compatibilité traduits', () => {
    const need: Need = {
      universe: 'flavor',
      brief: 'Un arôme vanille sans gluten',
      application: 'Boisson protéinée',
    };
    const criteria = evaluate(product({}), need, 'en').criteria;
    assert.deepEqual(
      criteria.map((item) => item.label),
      ['Universe', 'Application', 'Allergens', 'Certifications', 'Status'],
    );
    assert.equal(criteria[0].detail, 'Same universe as your project');
    assert.equal(
      criteria[1].detail,
      'Intended for protein drink (shake protéiné)',
    );
    assert.equal(
      criteria[2].detail,
      'Requested: gluten-free; the sheet declares aucun',
    );
    // Le français est inchangé
    assert.equal(
      evaluate(product({}), need).criteria[1].detail,
      'Prévue pour boisson protéinée (shake protéiné)',
    );
  });

  test('un brief en anglais ou en allemand exprime aussi ses exigences', () => {
    const english = evaluate(
      product({ certifications: [] }),
      { universe: 'flavor', brief: 'A kosher vanilla flavour, gluten-free' },
      'en',
    ).criteria;
    assert.equal(english[3].detail, 'Requested: casher; missing casher');
    assert.equal(english[2].ok, true);
    const german = evaluate(
      product({}),
      { universe: 'flavor', brief: 'Ein Vanillearoma für meinen Proteinshake' },
      'de',
    ).criteria;
    assert.equal(
      german[1].detail,
      'Vorgesehen für Proteingetränk (shake protéiné)',
    );
  });

  test('profil sensoriel : axes, indices et avertissement traduits', () => {
    const input = {
      universe: 'flavor' as const,
      brief: 'Un arôme vanille',
      qualification: { constraint: 'no_sugar' },
      product: {
        family: 'Gourmand',
        profile: 'vanille, crème',
        intensity: 'moyenne',
      },
    };
    const german = sensoryProfile({ ...input, lang: 'de' });
    assert.deepEqual(
      german.axes.map((axis) => axis.label),
      ['Intensität', 'Frische ↔ Wärme', 'Süße / Genuss', 'Natürlichkeit'],
    );
    assert.equal(
      german.notice,
      'Entscheidungshilfe, nicht wissenschaftlich validiert',
    );
    assert.deepEqual(german.axes[0].referenceCues, ['Intensität: moyenne']);
    assert.ok(german.axes[2].needCues.includes('Antwort „ohne Zuckerzusatz“'));
    const french = sensoryProfile(input);
    assert.equal(french.axes[0].label, 'Intensité');
    assert.deepEqual(french.axes[0].referenceCues, ['intensité : moyenne']);
    // Les scores ne dépendent pas de la langue
    assert.equal(german.score, french.score);
  });

  test('offre d’échantillon : raisons traduites, marchés compris', () => {
    const offer = (market: string, lang: 'fr' | 'en' | 'de') =>
      sampleOffer({
        qualification: {
          market,
          volume: 'gt100',
          launch: 'lt6m',
          constraint: 'none',
        },
        product: { markets: ['France', 'Belgique'], status: 'approved' },
        accountLevel: null,
        freeSamplesLast90Days: 0,
        lang,
      });
    assert.deepEqual(offer('France', 'en').reasons, [
      'Reference authorised in France',
      'Launch planned within 6 months',
      'Annual volume over 100 kg',
    ]);
    assert.equal(
      offer('Pays-Bas', 'de').reasons[0],
      'Diese Referenz ist in den Niederlanden nicht zugelassen (Märkte: Frankreich, Belgien). Ein Experte schlägt Ihnen eine zugelassene Alternative vor.',
    );
    assert.equal(
      offer('France', 'fr').reasons[0],
      'Référence autorisée en France',
    );
  });
});
