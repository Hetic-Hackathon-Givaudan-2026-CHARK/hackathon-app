// Cloisonnement (ADR 0011 et 0020), contre une vraie base : PostgreSQL du
// dev container, ou le service PostgreSQL de la CI. Les comptes de démo
// viennent de db/init ; le test n'écrit que des sessions, qu'il ferme.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { app } from '../src/app.ts';
import { db } from '../src/db.ts';

const LEA_PROJECT = '0b6f3a52-8c1d-4e7a-9f20-000000000201';
const MARC_PROJECT = '0b6f3a52-8c1d-4e7a-9f20-000000000101';

let base = '';
let server: ReturnType<typeof app.listen>;
const cookies: string[] = [];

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

const get = (path: string, cookie?: string, method = 'GET') =>
  fetch(`${base}${path}`, {
    method,
    headers: cookie ? { cookie } : {},
  });

let lea = '';
let marc = '';
let staff = '';

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  lea = await open('/session', 'lea');
  marc = await open('/session', 'marc');
  staff = await open('/internal/session', 'givaudan');
});

after(async () => {
  for (const cookie of cookies) await get('/session', cookie, 'DELETE');
  server.close();
  await db.end();
});

describe('routes internes', () => {
  const INTERNAL = ['/internal/me', '/internal/kpi', '/internal/inconnue'];

  test('une session client reçoit 403 sur toute route interne', async () => {
    for (const path of INTERNAL) {
      assert.equal((await get(path, lea)).status, 403, path);
    }
    assert.equal((await get('/internal/kpi/refresh', lea, 'POST')).status, 403);
  });

  test('sans session : 401', async () => {
    for (const path of INTERNAL) assert.equal((await get(path)).status, 401);
  });

  test('la session interne ouvre le tableau de bord', async () => {
    const me = await (await get('/internal/me', staff)).json();
    assert.equal(me.id, 'GV-001');
    const snapshot = await (await get('/internal/kpi', staff)).json();
    assert.ok(Array.isArray(snapshot.rows));
    assert.ok(snapshot.generatedAt);
  });

  test('l’export ne contient que des pseudonymes de client', async () => {
    const snapshot = await (await get('/internal/kpi', staff)).json();
    const app = snapshot.rows.filter(
      (row: { source: string }) => row.source === 'app',
    );
    assert.ok(app.length > 0);
    for (const row of app) assert.match(row.client_id, /^app-[0-9a-f]{12}$/);
    assert.doesNotMatch(JSON.stringify(snapshot.rows), /CL-\d+/);
  });

  test('un compte interne inconnu est refusé', async () => {
    const response = await fetch(`${base}/internal/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'lea' }),
    });
    assert.equal(response.status, 400);
  });
});

describe('routes client', () => {
  test('une session interne reçoit 403 et ne voit aucune donnée client', async () => {
    for (const path of [
      '/me',
      '/projects',
      `/projects/${LEA_PROJECT}`,
      '/orders',
    ]) {
      const response = await get(path, staff);
      assert.equal(response.status, 403, path);
      assert.doesNotMatch(await response.text(), /NutriPeak|Maison Éclat|CL-0/);
    }
  });

  test('aucune fuite entre clients', async () => {
    assert.equal((await get(`/projects/${MARC_PROJECT}`, lea)).status, 404);
    assert.equal((await get(`/projects/${LEA_PROJECT}`, marc)).status, 404);
    const leaProjects = await (await get('/projects', lea)).json();
    const ids = leaProjects.map((project: { id: string }) => project.id);
    assert.ok(ids.includes(LEA_PROJECT));
    assert.ok(!ids.includes(MARC_PROJECT));
    // Commandes du jeu Data : ORD-2026-001 et 004 à Léa, 002 et 008 à Marc
    const ordersOf = async (cookie: string) =>
      (await (await get('/orders', cookie)).json()).map(
        (order: { id: string }) => order.id,
      );
    const leaOrders = await ordersOf(lea);
    const marcOrders = await ordersOf(marc);
    assert.ok(leaOrders.includes('ORD-2026-004'));
    assert.ok(marcOrders.includes('ORD-2026-008'));
    for (const id of ['ORD-2026-002', 'ORD-2026-008']) {
      assert.ok(!leaOrders.includes(id), id);
    }
    for (const id of ['ORD-2026-001', 'ORD-2026-004']) {
      assert.ok(!marcOrders.includes(id), id);
    }
  });
});
