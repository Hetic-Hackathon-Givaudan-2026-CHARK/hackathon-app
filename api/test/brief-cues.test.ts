// ADR 0033 (#108, B1) : les règles `brief_cues` du pack Data pré-remplissent
// les réponses aux questions du pack ; le chat ne repose pas une question à
// laquelle le brief répond déjà
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { briefAnswers } from '../src/brief-cues.ts';
import {
  markBriefSteps,
  nextStep,
  replay,
  withoutBriefConflicts,
} from '../src/conversation.ts';

const PROTEIN = 'Boisson protéinée';
const MASKED = {
  masquant: 'oui',
  procede: 'chaleur',
  profil: 'Fruité',
};

describe('ce que le brief dit déjà', () => {
  test('masquant, procédé et profil, en français, reformulé et en anglais', () => {
    for (const brief of [
      "Je cherche un arôme fruité pour une boisson protéinée pasteurisée, avec un masquant pour l'arrière-goût de protéine",
      'Je cherche un arôme avec un goût de fruit qui cache le goût de la protéine ; la boisson est pasteurisée',
      'A fruity flavour for a pasteurised protein shake, masking the protein aftertaste',
    ]) {
      assert.deepEqual(briefAnswers(brief, 'flavor'), MASKED, brief);
    }
  });

  test('anglais et allemand donnent les mêmes réponses que le français', () => {
    const french = briefAnswers(
      'Je cherche un arôme vanille pour un yaourt bio sans lactose',
      'flavor',
    );
    assert.deepEqual(french, {
      allergenes: 'lait',
      certification: 'bio',
      profil: 'Gourmand',
    });
    for (const brief of [
      'A vanilla flavour for an organic yogurt, lactose-free',
      'Ein Vanillearoma für einen Bio-Joghurt, laktosefrei',
    ]) {
      assert.deepEqual(briefAnswers(brief, 'flavor'), french, brief);
    }
  });

  test('un ingrédient donne le profil, mot composé allemand compris ; deux familles, aucun', () => {
    assert.deepEqual(briefAnswers('Ein Erdbeeraroma für Joghurt', 'flavor'), {
      profil: 'Fruité',
    });
    assert.deepEqual(
      briefAnswers('fraise et vanille pour un yaourt', 'flavor'),
      {},
    );
  });

  test('un produit cité donne son profil (« proche de Pêche Abricot FLV-208 »)', () => {
    const brief = 'Je cherche quelque chose de proche de Pêche Abricot FLV-208';
    assert.deepEqual(briefAnswers(brief, 'flavor'), { profil: 'Fruité' });
    assert.deepEqual(briefAnswers(brief), { profil: 'Fruité' });
  });

  test('« sans masquant » est un refus ; une règle ne vaut que dans son univers', () => {
    assert.deepEqual(
      briefAnswers('un arôme sans masquant pour boisson protéinée', 'flavor'),
      { masquant: 'non' },
    );
    assert.equal(
      briefAnswers('un parfum avec un masquant', 'fragrance').masquant,
      undefined,
    );
  });

  test('chaque motif du pack est valide en JavaScript avec le drapeau u', () => {
    const pack = JSON.parse(
      readFileSync(
        new URL('../../docs/contrats/chark_data_pack.json', import.meta.url),
        'utf8',
      ),
    ) as { conversation: { brief_cues: { rules: { pattern: string }[] } } };
    const { rules } = pack.conversation.brief_cues;
    assert.ok(rules.length > 50);
    for (const { pattern } of rules) {
      assert.doesNotThrow(() => new RegExp(pattern, 'u'), pattern);
    }
  });
});

describe('la conversation rejouée avec le brief', () => {
  const brief =
    "Je cherche un arôme fruité pour une boisson protéinée pasteurisée, avec un masquant pour l'arrière-goût de protéine";

  test('aucune question sur le masquant, le procédé ni le profil', () => {
    const step = nextStep('flavor', PROTEIN, {}, briefAnswers(brief, 'flavor'));
    assert.equal(step.node?.fr.type, 'question');
    if (step.node?.fr.type !== 'question') return;
    assert.ok(!['masquant', 'procede', 'profil'].includes(step.node.fr.key));
    assert.deepEqual(
      step.fromBrief.map(({ key, value }) => `${key}=${value}`),
      ['masquant=oui', 'procede=chaleur'],
    );
    // Le libellé de chaque réponse lue, dans les trois langues
    const [masked] = step.fromBrief;
    assert.match(masked.answer.fr, /^Oui/);
    assert.match(masked.answer.en, /^Yes/);
    assert.match(masked.answer.de, /^Ja/);
  });

  test('puis le résultat : Mangue Passion et le masquant en complément', () => {
    const step = nextStep(
      'flavor',
      PROTEIN,
      { allergenes: 'peu_importe' },
      briefAnswers(brief, 'flavor'),
    );
    const node = step.node?.fr;
    assert.equal(node?.type, 'result');
    if (node?.type !== 'result') return;
    assert.ok(
      node.recommendations.some(({ productId }) => productId === 'PR-001'),
    );
    assert.equal(node.complement?.productId, 'PR-014');
  });

  test('une réponse du client l’emporte sur le brief', () => {
    const result = replay(
      'flavor',
      PROTEIN,
      { masquant: 'non' },
      'fr',
      briefAnswers(brief, 'flavor'),
    );
    const masked = result?.steps.find(({ key }) => key === 'masquant');
    assert.equal(masked?.value, 'non');
    assert.equal(masked?.fromBrief, undefined);
  });

  test('une réponse lue qui n’est pas une option est ignorée : la question est posée', () => {
    // « fraîche » donne le profil Frais, qu'aucune fragrance de lessive n'a
    const cues = briefAnswers(
      'Je cherche une fragrance fraîche pour une lessive',
      'fragrance',
    );
    assert.equal(cues.profil, 'Frais');
    const step = nextStep('fragrance', 'Lessive ou entretien', {}, cues);
    assert.equal(step.invalid, undefined);
    assert.equal(step.node?.fr.type, 'question');
    if (step.node?.fr.type !== 'question') return;
    assert.equal(step.node.fr.key, 'profil');
  });

  test('une alternative d’expert qui contredit le brief n’est pas proposée', () => {
    // « bio » n'est pas atteint : l'expert arrive avant, sur « sans lait »
    const cues = briefAnswers(
      'Je cherche un arôme vanille pour un yaourt bio sans lactose',
      'flavor',
    );
    const step = nextStep(
      'flavor',
      'Produit laitier',
      { procede: 'peu_importe' },
      cues,
    );
    const raw = replay(
      'flavor',
      'Produit laitier',
      { procede: 'peu_importe' },
      'fr',
      cues,
    );
    assert.equal(raw?.node.type, 'expert');
    if (raw?.node.type !== 'expert' || step.node?.fr.type !== 'expert') return;
    // Le pack propose Vanille Bourbon Crème (lait) et Mangue Passion (pas bio)
    assert.deepEqual(
      raw.node.alternatives.map(({ productId }) => productId),
      ['PR-003', 'PR-001'],
    );
    assert.deepEqual(step.node.fr.alternatives, []);
    assert.deepEqual(
      withoutBriefConflicts(raw.node, raw.steps, {}),
      raw.node,
      'sans brief, rien n’est écarté',
    );
  });

  test('à la relecture, les réponses du brief sont signalées', () => {
    const cues = briefAnswers(brief, 'flavor');
    const result = replay('flavor', PROTEIN, {
      masquant: 'oui',
      procede: 'chaleur',
      allergenes: 'peu_importe',
    });
    assert.ok(result);
    assert.deepEqual(
      markBriefSteps(result.steps, cues).map(
        ({ key, fromBrief }) => `${key}${fromBrief ? ' (brief)' : ''}`,
      ),
      ['masquant (brief)', 'procede (brief)', 'allergenes'],
    );
  });
});
