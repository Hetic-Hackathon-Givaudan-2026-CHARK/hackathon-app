// Les deux parcours de démonstration de l'ADR 0020, de bout en bout, et
// l'actualisation des KPI de l'ADR 0021, contre une vraie base et un faux
// service Data qui respecte le contrat commun (docs/contrats). Le test
// supprime ce qu'il crée : projets, instantanés, sessions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type { QueryResultRow } from 'pg';
import {
  autonomousSuccess,
  computeKpis,
  type FactRow,
} from '../../web/src/kpi.ts';

// Une ligne de l'historique synthétique de l'équipe Data
const SYNTHETIC: FactRow = {
  project_id: 'SYN-0001',
  source: 'synthetic',
  is_synthetic: true,
  client_id: 'syn-client-01',
  created_at: '2026-09-02T08:00:00Z',
  universe: 'fragrance',
  application: 'Lessive ou entretien',
  family_requested: 'Propre',
  status: 'validated',
  brief: 'Lessive au parfum de linge propre',
  has_compatible_reference: true,
  unmet_reason: null,
  recommendation_confirmed_at: '2026-09-02T08:20:00Z',
  sample_requested_at: '2026-09-02T08:30:00Z',
  expert_requested: false,
  time_to_sample_hours: 0.5,
  sample_feedback_decision: 'validate',
  sample_feedback_score: 8,
  data_quality_flags: [],
  excluded_from_kpi: false,
};
const GENERATED_AT = '2026-11-30T12:00:00.000Z';

// Faux pipeline : renvoie les lignes reçues, plus la ligne synthétique ; en
// panne, 503
let pipelineDown = false;
let received: { contract_version: string; projects_fact: FactRow[] } | null =
  null;
let receivedHeaders: IncomingHttpHeaders = {};
const pipeline = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/analytics/refresh') {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    received = JSON.parse(body);
    receivedHeaders = req.headers;
    if (pipelineDown) {
      res.writeHead(503).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        contract_version: '1.0',
        generated_at: GENERATED_AT,
        projects_fact: [SYNTHETIC, ...received!.projects_fact],
      }),
    );
  });
});

let base = '';
let stop: () => Promise<void> = async () => undefined;
let query: (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: QueryResultRow[] }>;
const cookies: string[] = [];
const created: string[] = [];
let firstSnapshot = 0;

async function open(path: string, account: string): Promise<string> {
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account }),
  });
  assert.equal(response.status, 204);
  const cookie = response.headers.get('set-cookie')!.split(';')[0];
  cookies.push(cookie);
  return cookie;
}

async function send(
  method: string,
  path: string,
  cookie: string,
  body?: unknown,
) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      cookie,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json();
  assert.ok(response.ok, `${method} ${path} : ${JSON.stringify(data)}`);
  return data;
}

let lea = '';
let marc = '';
let staff = '';

before(async () => {
  pipeline.listen(0);
  await new Promise((resolve) => pipeline.once('listening', resolve));
  const port = (pipeline.address() as AddressInfo).port;
  // Avant de charger l'API : faux service Data, pas de LLM, pas de
  // simulation d'expédition (config.ts lit l'environnement au chargement)
  process.env.DATA_API_URL = `http://127.0.0.1:${port}`;
  process.env.DATA_API_TIMEOUT_MS = '2000';
  process.env.AI_BASE_URL = '';
  process.env.DEMO_SHIPPING_DELAY_MS = '0';
  const { app } = await import('../src/app.ts');
  const { db } = await import('../src/db.ts');
  query = (sql, params) => db.query(sql, params);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  stop = async () => {
    server.close();
    await db.end();
  };
  firstSnapshot = (
    await query('SELECT coalesce(max(id), 0)::int AS id FROM kpi_snapshots')
  ).rows[0].id;
  lea = await open('/session', 'lea');
  marc = await open('/session', 'marc');
  staff = await open('/internal/session', 'givaudan');
});

after(async () => {
  if (created.length > 0) {
    await query('DELETE FROM projects WHERE id = ANY($1::uuid[])', [created]);
  }
  await query('DELETE FROM kpi_snapshots WHERE id > $1', [firstSnapshot]);
  for (const cookie of cookies) {
    await fetch(`${base}/session`, { method: 'DELETE', headers: { cookie } });
  }
  await stop();
  pipeline.close();
});

const refresh = () => send('POST', '/internal/kpi/refresh', staff);
const rowOf = (snapshot: { rows: FactRow[] }, id: string) =>
  snapshot.rows.find((row) => row.project_id === id)!;

describe('parcours 1 : succès autonome', () => {
  test('confirmer puis demander l’échantillon fait monter la North Star', async () => {
    const before = await refresh();
    const successesBefore = before.rows.filter(autonomousSuccess).length;

    let project = await send('POST', '/projects', lea, {
      brief:
        'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
      universe: 'flavor',
      application: 'Boisson protéinée',
      qualification: {
        market: 'France',
        volume: '20to100',
        launch: 'lt6m',
        constraint: 'no_sugar',
      },
    });
    created.push(project.id);
    // Le faux service Data n'a pas de /search : la recherche vient du cache,
    // et le chat le précise. La relecture du projet ne la porte plus.
    assert.equal(project.dataSearch, 'cache');
    assert.equal(
      (await send('GET', `/projects/${project.id}`, lea)).dataSearch,
      undefined,
    );
    const chosen = project.propositions.find(
      (item: {
        compatibility: { compatible: boolean };
        product: { markets?: string[]; status?: string };
      }) =>
        item.compatibility.compatible &&
        item.product.status === 'approved' &&
        item.product.markets?.includes('France'),
    );
    assert.ok(chosen, 'au moins une référence compatible et disponible');

    project = await send('PATCH', `/projects/${project.id}`, lea, {
      selectedProductId: chosen.product.id,
    });
    const neutral = project.sensory.score;
    project = await send('PATCH', `/projects/${project.id}`, lea, {
      adjustments: { temperature: 5, sweetness: 1 },
    });
    // Le radar suit les curseurs, dans la réponse du PATCH
    assert.ok(project.sensory.score > neutral);

    await send('PATCH', `/projects/${project.id}`, lea, {
      status: 'brief_validated',
    });
    project = await send(
      'POST',
      `/projects/${project.id}/confirm-recommendation`,
      lea,
    );
    assert.ok(project.recommendationConfirmedAt);
    project = await send('POST', `/projects/${project.id}/next-step`, lea, {
      choice: 'sample',
    });
    assert.equal(project.status, 'sample_preparing');
    // Échantillon commandé : les réglages sont figés (#78)
    const frozen = await fetch(`${base}/projects/${project.id}`, {
      method: 'PATCH',
      headers: { cookie: lea, 'Content-Type': 'application/json' },
      body: JSON.stringify({ adjustments: { temperature: 1 } }),
    });
    assert.equal(frozen.status, 400);

    const after = await refresh();
    assert.equal(after.source, 'data');
    assert.equal(after.generatedAt, GENERATED_AT);
    const row = rowOf(after, project.id);
    assert.ok(autonomousSuccess(row));
    assert.match(row.client_id, /^app-[0-9a-f]{12}$/);
    assert.equal(
      after.rows.filter(autonomousSuccess).length,
      successesBefore + 1,
    );
    assert.ok(
      computeKpis(after.rows).north_star! > 0,
      'la North Star compte le projet',
    );

    // Le service Data n'a reçu que des lignes de l'application, pseudonymisées
    assert.equal(received?.contract_version, '1.0');
    assert.ok(received!.projects_fact.every((item) => item.source === 'app'));
    assert.doesNotMatch(JSON.stringify(received), /CL-\d+/);
    // Tunnel ngrok de la démo (ADR 0028) : l'en-tête écarte sa page
    // d'avertissement
    assert.equal(receivedHeaders['content-type'], 'application/json');
    assert.equal(receivedHeaders['ngrok-skip-browser-warning'], 'true');
  });
});

describe('parcours 2 : besoin non couvert', () => {
  test('signalé, confié à l’expert, puis dans la carte de chaleur', async () => {
    let project = await send('POST', '/projects', marc, {
      brief: 'Un parfum d’ambiance pour nos bougies, sans allergène à déclarer',
      universe: 'fragrance',
      application: 'Bougie ou parfum d’ambiance',
      qualification: { constraint: 'allergens' },
    });
    created.push(project.id);
    assert.equal(project.compatibility.hasCompatibleReference, false);
    assert.equal(project.compatibility.unmetReason, 'allergen');
    assert.equal(project.propositions.length, 3, 'propositions toujours là');

    project = await send('POST', `/projects/${project.id}/next-step`, marc, {
      choice: 'expert',
    });
    assert.equal(project.status, 'expert_requested');
    // #78 : la demande a sa date, et reste modifiable tant qu'aucun expert
    // ne l'a reprise
    assert.ok(Date.parse(project.expertRequestedAt) > 0);
    // Un ancien niveau (ADR 0019) est encore accepté : il devient le cran 5
    // (ADR 0036)
    project = await send('PATCH', `/projects/${project.id}`, marc, {
      adjustments: { sweetness: 'pronounced' },
      qualification: { constraint: 'allergens' },
    });
    assert.equal(project.adjustments.sweetness, 5);
    assert.equal(project.status, 'expert_requested');

    const { rows } = await query(
      'SELECT type FROM project_events WHERE project_id = $1 ORDER BY at, id',
      [project.id],
    );
    assert.deepEqual(
      rows.map((event) => event.type),
      [
        'created',
        'propositions_shown',
        'no_compatible_reference',
        'expert_requested',
      ],
    );

    const snapshot = await refresh();
    const row = rowOf(snapshot, project.id);
    assert.equal(row.has_compatible_reference, false);
    assert.equal(row.unmet_reason, 'allergen');
    assert.equal(row.expert_requested, true);
    const cell = computeKpis(snapshot.rows).unmet_heatmap.find(
      (item) =>
        item.universe === 'fragrance' &&
        item.application === 'Bougie ou parfum d’ambiance' &&
        item.family_requested === row.family_requested,
    );
    assert.ok(cell && cell.count >= 1);
  });
});

describe('questions du pack Data (ADR 0030)', () => {
  const PROTEIN = 'Boisson protéinée';

  test('la route donne l’étape suivante, dans les trois langues', async () => {
    const step = await send('POST', '/conversation', lea, {
      universe: 'flavor',
      application: PROTEIN,
      answers: { masquant: 'oui' },
    });
    assert.equal(step.node.fr.type, 'question');
    assert.equal(step.node.en.key, step.node.fr.key);
    assert.notEqual(step.node.en.question, step.node.fr.question);
    const invalid = await fetch(`${base}/conversation`, {
      method: 'POST',
      headers: { cookie: lea, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        universe: 'flavor',
        application: PROTEIN,
        answers: { masquant: 'peut-être' },
      }),
    });
    assert.equal(invalid.status, 400);
  });

  test('un résultat limite les propositions à ses références, classées selon le brief', async () => {
    const project = await send('POST', '/projects', lea, {
      brief:
        'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée',
      universe: 'flavor',
      application: PROTEIN,
      qualification: {
        masquant: 'oui',
        procede: 'chaleur',
        allergenes: 'lait',
      },
    });
    created.push(project.id);
    assert.deepEqual(
      project.propositions
        .map((item: { product: { id: string } }) => item.product.id)
        .sort(),
      ['PR-001', 'PR-006'],
    );
    assert.equal(project.conversation.steps.length, 3);
    assert.equal(project.conversation.outcome.type, 'result');
    // ADR 0031 : chaque référence porte ses preuves et ses alertes
    type Proofs = { checks: { criterion: string }[]; warnings: string[] };
    const proofs = Object.fromEntries(
      project.propositions.map(
        (item: { product: { id: string }; proofs: Proofs }) => [
          item.product.id,
          item.proofs,
        ],
      ),
    ) as Record<string, Proofs>;
    assert.ok(
      proofs['PR-001'].checks.some(({ criterion }) => criterion === 'procede'),
    );
    assert.match(proofs['PR-006'].warnings.join(), /fruits à coque/);
  });

  test('une orientation expert marque le besoin non couvert, avec la raison du pack', async () => {
    // Le premier chemin du pack qui mène à un expert, cherché dans le pack
    type PackNode = {
      type: string;
      key?: string;
      options?: { value: string; next: string }[];
    };
    const pack = JSON.parse(
      readFileSync(
        new URL('../../docs/contrats/chark_data_pack.json', import.meta.url),
        'utf8',
      ),
    ).conversation;
    const pathTo = (id: string): Record<string, string> | null => {
      const current: PackNode = pack.nodes[id];
      if (current.type === 'expert') return {};
      for (const option of current.options ?? []) {
        const rest = pathTo(option.next);
        if (rest) return { [current.key!]: option.value, ...rest };
      }
      return null;
    };
    const answers = pathTo(pack.entries.flavor.by_application[PROTEIN])!;
    const node = (
      await send('POST', '/conversation', lea, {
        universe: 'flavor',
        application: PROTEIN,
        answers,
      })
    ).node.fr;
    assert.equal(node.type, 'expert');
    const project = await send('POST', '/projects', lea, {
      brief: 'Un arôme pour ma boisson protéinée, avec des contraintes fortes',
      universe: 'flavor',
      application: PROTEIN,
      qualification: answers,
    });
    created.push(project.id);
    assert.equal(project.compatibility.hasCompatibleReference, false);
    assert.equal(project.compatibility.unmetReason, node.unmetReason);
    assert.equal(project.conversation.outcome.type, 'expert');
    assert.ok(project.propositions.length > 0, 'références proches affichées');
  });
});

describe('catalogue de l’accueil (#94)', () => {
  test('les références d’un seul univers, décrites dans la langue du client', async () => {
    const list = async (universe: string, lang: string) => {
      const response = await fetch(`${base}/catalogue?universe=${universe}`, {
        headers: { cookie: lea, 'Accept-Language': lang },
      });
      return { status: response.status, items: await response.json() };
    };
    const fr = await list('flavor', 'fr');
    assert.equal(fr.status, 200);
    assert.ok(fr.items.length > 5);
    assert.ok(
      fr.items.every((item: { id: string; reference: string }) =>
        item.reference.startsWith('FLV-'),
      ),
    );
    const vanilla = fr.items.find(
      (item: { id: string }) => item.id === 'PR-007',
    );
    assert.match(vanilla.description, /^Arôme gourmand · vanille/);
    const en = await list('flavor', 'en');
    assert.match(
      en.items.find((item: { id: string }) => item.id === 'PR-007').description,
      /flavour · /,
    );
    const perfumes = await list('fragrance', 'fr');
    assert.ok(
      perfumes.items.every((item: { reference: string }) =>
        item.reference.startsWith('FRG-'),
      ),
    );
    assert.equal((await list('autre', 'fr')).status, 400);
  });
});

describe('repli sans service Data', () => {
  test('lignes synthétiques du dernier instantané et export du moment', async () => {
    pipelineDown = true;
    try {
      const snapshot = await refresh();
      assert.equal(snapshot.source, 'app_export');
      assert.match(snapshot.warning, /HTTP 503/);
      assert.deepEqual(snapshot.basedOn, {
        source: 'data',
        generatedAt: GENERATED_AT,
      });
      assert.ok(
        snapshot.rows.some(
          (row: FactRow) => row.project_id === SYNTHETIC.project_id,
        ),
      );
      const app = snapshot.rows.filter((row: FactRow) => row.source === 'app');
      assert.ok(app.length > 0);
      for (const row of app) {
        assert.ok(row.data_quality_flags.includes('exported_without_pipeline'));
      }
      // Le tableau de bord rouvert lit ce même instantané
      const current = await send('GET', '/internal/kpi', staff);
      assert.equal(current.generatedAt, snapshot.generatedAt);
      assert.equal(current.source, 'app_export');
    } finally {
      pipelineDown = false;
    }
  });
});
