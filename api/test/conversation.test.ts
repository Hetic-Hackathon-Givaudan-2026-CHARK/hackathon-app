// Les questions du pack Data (ADR 0030, #86) : la conversation rejouée à
// partir du produit fini et des réponses, dans les trois langues, et les
// réponses que l'API accepte dans `qualification`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import {
  nextStep,
  outcomeOf,
  packAnswerValues,
  replay,
} from '../src/conversation.ts';
import { isComplete, parseQualification } from '../src/qualification.ts';

const PROTEIN = 'Boisson protéinée';
const LEA = { masquant: 'oui', procede: 'chaleur', allergenes: 'lait' };

// Le pack, lu tel quel, pour trouver un chemin qui mène à un expert
type Node = {
  type: string;
  options?: { value: string; next: string }[];
  key?: string;
};
const pack = JSON.parse(
  readFileSync(
    new URL('../../docs/contrats/chark_data_pack.json', import.meta.url),
    'utf8',
  ),
).conversation as {
  entries: Record<string, { by_application: Record<string, string> }>;
  nodes: Record<string, Node>;
};

function pathTo(type: string, from: string): Record<string, string> | null {
  const node = pack.nodes[from];
  if (node.type === type) return {};
  for (const option of node.options ?? []) {
    const rest = pathTo(type, option.next);
    if (rest) return { [node.key!]: option.value, ...rest };
  }
  return null;
}

describe('conversation du pack', () => {
  test('sans réponse, la première question du produit fini, avec son « pourquoi » et ses comptes', () => {
    const result = replay('flavor', PROTEIN, {});
    assert.ok(result);
    assert.equal(result.steps.length, 0);
    assert.equal(result.node.type, 'question');
    if (result.node.type !== 'question') return;
    assert.equal(result.node.key, 'masquant');
    assert.ok(result.node.why.length > 20);
    assert.ok(result.node.options.every(({ count }) => count >= 0));
  });

  test('le parcours de Léa aboutit à un résultat, avec preuves et alertes', () => {
    const result = replay('flavor', PROTEIN, LEA);
    assert.ok(result);
    assert.deepEqual(
      result.steps.map(({ key }) => key),
      ['masquant', 'procede', 'allergenes'],
    );
    assert.equal(result.node.type, 'result');
    if (result.node.type !== 'result') return;
    assert.deepEqual(
      result.node.recommendations.map(({ productId }) => productId),
      ['PR-001', 'PR-006'],
    );
    const [mango] = result.node.recommendations;
    assert.ok(mango.checks.some(({ criterion }) => criterion === 'procede'));
    assert.ok(Array.isArray(mango.warnings));
  });

  test('les textes suivent la langue, le chemin et les valeurs non', () => {
    const fr = replay('flavor', PROTEIN, LEA, 'fr')!;
    const en = replay('flavor', PROTEIN, LEA, 'en')!;
    const de = replay('flavor', PROTEIN, LEA, 'de')!;
    assert.notEqual(en.steps[0].question, fr.steps[0].question);
    assert.notEqual(de.steps[0].question, fr.steps[0].question);
    assert.deepEqual(
      en.steps.map(({ key }) => key),
      fr.steps.map(({ key }) => key),
    );
    assert.equal(en.node.type, fr.node.type);
  });

  test('un chemin peut mener à un expert, avec la raison des KPI', () => {
    const answers = pathTo(
      'expert',
      pack.entries.flavor.by_application[PROTEIN],
    );
    assert.ok(answers, 'le pack a au moins un chemin vers un expert');
    const outcome = outcomeOf('flavor', PROTEIN, answers);
    assert.equal(outcome?.type, 'expert');
    if (outcome?.type !== 'expert') return;
    assert.match(
      outcome.unmetReason,
      /^(allergen|certification|application|status|no_match)$/,
    );
  });

  test('un produit que le pack ne connaît pas n’a pas de conversation', () => {
    assert.equal(replay('flavor', 'pâte à modeler', {}), null);
    assert.equal(replay('flavor', undefined, {}), null);
    assert.equal(nextStep('flavor', 'pâte à modeler', {}).node, null);
  });

  test('une réponse que la question ne connaît pas est signalée', () => {
    const result = replay('flavor', PROTEIN, { masquant: 'peut-être' });
    assert.equal(result?.invalid, 'masquant');
    assert.equal(
      nextStep('flavor', PROTEIN, { masquant: 'x' }).invalid,
      'masquant',
    );
  });

  test('l’étape suivante est la même dans les trois langues', () => {
    const { node } = nextStep('flavor', PROTEIN, { masquant: 'oui' });
    assert.ok(node);
    for (const lang of ['fr', 'en', 'de'] as const) {
      assert.equal(node[lang].type, 'question');
    }
    if (node.fr.type !== 'question' || node.de.type !== 'question') return;
    assert.equal(node.fr.key, node.de.key);
    assert.deepEqual(
      node.fr.options.map(({ value }) => value),
      node.de.options.map(({ value }) => value),
    );
  });
});

describe('réponses enregistrées', () => {
  test('les réponses du pack sont acceptées, avec une valeur connue', () => {
    assert.ok(packAnswerValues().get('procede')?.has('chaleur'));
    assert.equal(packAnswerValues().has('univers'), false);
    assert.ok(parseQualification({ ...LEA, market: 'France' }, 'flavor'));
    assert.equal(
      parseQualification({ procede: 'inconnu' }, 'flavor'),
      undefined,
    );
    assert.equal(parseQualification({ couleur: 'bleu' }, 'flavor'), undefined);
  });

  test('un brief se valide avec le marché, le volume et le lancement', () => {
    assert.ok(isComplete({ market: 'France', volume: 'lt20', launch: 'none' }));
    assert.equal(isComplete({ market: 'France', volume: 'lt20' }), false);
  });
});

describe('ADR 0034 : « Autre » demande le produit', () => {
  test('« Autre » ouvre « Quel est votre produit ? », avec les produits hors des familles', () => {
    const { node } = nextStep('flavor', 'Autre', {});
    assert.ok(node);
    assert.equal(node.fr.type, 'question');
    if (node.fr.type !== 'question' || node.en.type !== 'question') return;
    assert.equal(node.fr.key, 'application');
    assert.equal(node.fr.question, 'Quel est votre produit ?');
    const chips = node.fr.options.find(({ value }) => value === 'autre:chips');
    assert.equal(chips?.label, 'chips');
    assert.equal(
      node.en.options.find(({ value }) => value === 'autre:chips')?.label,
      'crisps',
    );
    // Aussi pour les parfums
    const fragrance = nextStep('fragrance', 'Autre', {}).node?.fr;
    assert.ok(
      fragrance?.type === 'question' &&
        fragrance.options.some(({ value }) => value === 'autre:crème solaire'),
    );
  });

  test('le produit choisi, avec ou sans préfixe, ou tapé librement, ouvre sa conversation', () => {
    const answers = { certification: 'peu_importe', naturalite: 'peu_importe' };
    for (const application of ['autre:chips', 'chips', 'des chips']) {
      const outcome = outcomeOf('flavor', application, answers);
      assert.equal(outcome?.type, 'result', application);
      if (outcome?.type !== 'result') return;
      assert.deepEqual(
        outcome.recommendations.map(({ productId }) => productId),
        ['PR-016'],
      );
    }
  });

  test('« boisson végétale » l’emporte sur « boisson »', () => {
    const vegetal = replay('flavor', 'une boisson végétale', {});
    const plain = replay('flavor', 'autre:boisson végétale', {});
    assert.ok(vegetal && plain);
    assert.deepEqual(vegetal.node, plain.node);
  });
});

describe('#108 (C2) : l’état « Brief qualifié » du résultat', () => {
  test('le résultat dit si le brief est qualifié, avec le conseil d’échantillon', () => {
    const outcome = outcomeOf('flavor', PROTEIN, LEA);
    assert.equal(outcome?.type, 'result');
    if (outcome?.type !== 'result') return;
    assert.equal(typeof outcome.qualification?.qualified, 'boolean');
    assert.ok(outcome.qualification?.message);
    assert.ok(Array.isArray(outcome.qualification?.openRisks));
    assert.ok(outcome.sampleAdvice);
    const english = outcomeOf('flavor', PROTEIN, LEA, 'en');
    assert.ok(
      english?.type === 'result' &&
        english.sampleAdvice !== outcome.sampleAdvice,
    );
  });
});
