// #108 de bout en bout, contre la vraie base : la route des questions avec le
// brief (ADR 0033) et « Autre » (ADR 0034), puis les propositions d'un brief
// qui cite une référence (ADR 0035) et l'état « Brief qualifié ». Service
// Data coupé : la recherche passe par le pack. Le test supprime ce qu'il
// crée.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';

let base = '';
let cookie = '';
const created: string[] = [];
let stop: () => Promise<void> = async () => undefined;
let removeCreated: () => Promise<void> = async () => undefined;

before(async () => {
  // Avant de charger l'API (config.ts lit l'environnement au chargement)
  process.env.DATA_API_URL = '';
  process.env.AI_BASE_URL = '';
  process.env.DEMO_SHIPPING_DELAY_MS = '0';
  const { app } = await import('../src/app.ts');
  const { db } = await import('../src/db.ts');
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  removeCreated = async () => {
    if (created.length > 0) {
      await db.query('DELETE FROM projects WHERE id = ANY($1::uuid[])', [
        created,
      ]);
    }
  };
  stop = async () => {
    server.close();
    await db.end();
  };
  const response = await fetch(`${base}/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: 'lea' }),
  });
  assert.equal(response.status, 204);
  cookie = response.headers.get('set-cookie')!.split(';')[0];
});

after(async () => {
  await removeCreated();
  await fetch(`${base}/session`, { method: 'DELETE', headers: { cookie } });
  await stop();
});

// Ce que les tests lisent des réponses
type Proposition = { product: { reference: string }; reason: string };
type ProjectBody = {
  id: string;
  application?: string;
  adjustments?: { temperature?: number; notes?: Record<string, number> };
  sensory?: {
    notes: { name: string; level: number; weight: number }[];
    dosage?: { unit: string; start: number };
  };
  propositions: (Proposition & { product: { id: string; profile: string } })[];
  conversation: {
    steps: { key: string; fromBrief?: boolean }[];
    outcome: {
      type: string;
      qualification: { qualified: boolean };
      sampleAdvice?: string;
    };
  };
};
type NextBody = {
  node: { fr: { key: string; options: { value: string }[] } };
  fromBrief: { key: string; answer: { de: string } }[];
};

async function send<T = ProjectBody>(
  method: string,
  path: string,
  body?: unknown,
  lang = 'fr',
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      cookie,
      'Accept-Language': lang,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (response.status === 204 ? {} : await response.json()) as T;
  return { status: response.status, data };
}

async function create(body: Record<string, unknown>, lang = 'fr') {
  const { status, data } = await send('POST', '/projects', body, lang);
  assert.equal(status, 201, JSON.stringify(data));
  created.push(data.id);
  return data;
}

const references = (project: ProjectBody) =>
  project.propositions.map(({ product }) => product.reference);

describe('POST /api/conversation', () => {
  test('ADR 0033 : avec le brief, le masquant et le procédé ne sont pas redemandés', async () => {
    const { status, data } = await send<NextBody>('POST', '/conversation', {
      universe: 'flavor',
      application: 'Boisson protéinée',
      answers: {},
      brief:
        "Je cherche un arôme fruité pour une boisson protéinée pasteurisée, avec un masquant pour l'arrière-goût de protéine",
    });
    assert.equal(status, 200);
    assert.equal(data.node.fr.key, 'allergenes');
    assert.deepEqual(
      data.fromBrief.map(({ key }) => key),
      ['masquant', 'procede'],
    );
    assert.ok(data.fromBrief[0].answer.de);
  });

  test('sans brief, rien ne change', async () => {
    const { data } = await send<NextBody>('POST', '/conversation', {
      universe: 'flavor',
      application: 'Boisson protéinée',
      answers: {},
    });
    assert.equal(data.node.fr.key, 'masquant');
    assert.deepEqual(data.fromBrief, []);
  });

  test('ADR 0034 : « Autre » demande le produit', async () => {
    const { data } = await send<NextBody>('POST', '/conversation', {
      universe: 'flavor',
      application: 'Autre',
      answers: {},
      brief: 'un arôme fraise',
    });
    assert.equal(data.node.fr.key, 'application');
    assert.ok(
      data.node.fr.options.some(({ value }) => value === 'autre:chips'),
    );
  });

  test('un brief trop long est refusé', async () => {
    const { status } = await send<NextBody>('POST', '/conversation', {
      universe: 'flavor',
      answers: {},
      brief: 'x'.repeat(2001),
    });
    assert.equal(status, 400);
  });
});

describe('POST /api/projects', () => {
  const cited = 'Je cherche quelque chose de proche de Pêche Abricot FLV-208';

  test('ADR 0035 : FLV-208 pour un biscuit, la plus proche au goût en tête', async () => {
    const project = await create({
      brief: `${cited} Produit : biscuit ou confiserie.`,
      universe: 'flavor',
      application: 'Biscuit ou confiserie',
      qualification: {
        profil: 'Fruité',
        procede: 'peu_importe',
        certification: 'peu_importe',
      },
    });
    assert.equal(references(project)[0], 'FLV-204');
    assert.match(
      project.propositions[0].reason,
      /^Proche au goût de Pêche Abricot \(FLV-208\), que vous citez\. /,
    );
  });

  test('ADR 0035 : FLV-208 pour un produit laitier, FLV-208 en tête (en anglais)', async () => {
    const project = await create(
      {
        brief: `${cited} Product: dairy product.`,
        universe: 'flavor',
        application: 'Produit laitier',
        qualification: {
          profil: 'Fruité',
          procede: 'peu_importe',
          certification: 'peu_importe',
        },
      },
      'en',
    );
    assert.deepEqual(references(project), ['FLV-208', 'FLV-201', 'FLV-204']);
    assert.match(
      project.propositions[0].reason,
      /^This is the reference you mention\. /,
    );
  });

  test('ADR 0034 : « chips » ouvre sa conversation ; le résultat est qualifié', async () => {
    const project = await create({
      brief: 'Un arôme fraise. Produit : chips.',
      universe: 'flavor',
      application: 'chips',
      qualification: {
        certification: 'peu_importe',
        naturalite: 'peu_importe',
      },
    });
    assert.equal(project.application, 'chips');
    assert.deepEqual(references(project), ['FLV-216']);
    const outcome = project.conversation.outcome;
    assert.equal(outcome.type, 'result');
    assert.equal(outcome.qualification.qualified, true);
    assert.ok(outcome.sampleAdvice);
  });

  test('ADR 0033 : à la relecture, les réponses lues dans le brief sont signalées', async () => {
    const { id } = await create({
      brief:
        "Je cherche un arôme fruité pour une boisson protéinée pasteurisée, avec un masquant pour l'arrière-goût de protéine",
      universe: 'flavor',
      application: 'Boisson protéinée',
      qualification: {
        masquant: 'oui',
        procede: 'chaleur',
        allergenes: 'peu_importe',
      },
    });
    const { data } = await send('GET', `/projects/${id}`);
    assert.deepEqual(
      data.conversation.steps.map(
        ({ key, fromBrief }) => `${key}${fromBrief ? ' (brief)' : ''}`,
      ),
      ['masquant (brief)', 'procede (brief)', 'allergenes'],
    );
    assert.equal(references(data)[0], 'FLV-201');
  });
});

describe('PATCH des réglages (ADR 0036)', () => {
  test('des crans de 1 à 5, un cran par note ; le reste est refusé', async () => {
    const project = await create({
      brief: 'Un arôme vanille pour un biscuit',
      universe: 'flavor',
      application: 'Biscuit ou confiserie',
    });
    const [first] = project.propositions;
    await send('PATCH', `/projects/${project.id}`, {
      selectedProductId: first.product.id,
    });
    const note = first.product.profile.split(',')[0].trim();
    const { status, data } = await send('PATCH', `/projects/${project.id}`, {
      adjustments: { temperature: 4, notes: { [note]: 5 } },
    });
    assert.equal(status, 200);
    assert.equal(data.adjustments?.temperature, 4);
    const tuned = data.sensory?.notes.find(({ name }) => name === note);
    assert.equal(tuned?.level, 5);
    assert.equal(data.sensory?.dosage?.unit, 'g/kg');
    for (const adjustments of [
      { temperature: 6 },
      { temperature: 2.5 },
      { couleur: 2 },
      { notes: { [note]: 9 } },
      { notes: 'fort' },
    ]) {
      const refused = await send('PATCH', `/projects/${project.id}`, {
        adjustments,
      });
      assert.equal(refused.status, 400, JSON.stringify(adjustments));
    }
  });
});

describe('ADR 0037 : en repli, une contrainte du client est tenue en tête', () => {
  test('vanille, yaourt bio sans lactose : Pêche Abricot en tête, jamais Vanille Bourbon Crème', async () => {
    const project = await create({
      brief: 'Je cherche un arôme vanille pour un yaourt bio sans lactose',
      universe: 'flavor',
      application: 'Produit laitier',
      qualification: {
        profil: 'Gourmand',
        procede: 'peu_importe',
        allergenes: 'lait',
      },
    });
    // Le service Data est coupé dans ce test : la recherche vient du pack
    assert.notEqual(references(project)[0], 'FLV-203');
    assert.equal(references(project)[0], 'FLV-208');
  });
});
