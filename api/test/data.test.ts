// Service Data hébergé sur Modal (ADR 0022), contre un faux service qui peut
// tarder ou se taire comme un serveur endormi :
// - le réveil au démarrage a son propre délai ; la recherche d'un client
//   garde le sien et passe par le repli ;
// - /api/health et le cloisonnement des sources ne changent pas ;
// - le maintien éveillé appelle /health, et aucun appel ne porte plus
//   l'en-tête de ngrok.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type * as DataModule from '../src/data.ts';

type Call = {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body: string;
};

const HEALTH = { status: 'ok', indexed_documents: 123 };
// Ce que renvoie /search : une fiche produit, puis les historiques de deux
// clients et une FAQ
const SOURCES = [
  {
    document_type: 'product',
    text: 'Vanille Amande',
    metadata: { product_id: 'PR-007' },
  },
  {
    document_type: 'order',
    text: 'Commande de Léa',
    metadata: { client_id: 'CL-002', reference: 'ORD-2026-004' },
  },
  {
    document_type: 'order',
    text: 'Commande de Marc',
    metadata: { client_id: 'CL-001', reference: 'ORD-2026-008' },
  },
  { document_type: 'faq', text: 'Échantillons offerts', metadata: {} },
];

// Le faux service répond après `delay` ms, comme un serveur qui se réveille.
// Avec `silent`, il ne répond pas ; avec `status`, il répond en erreur.
let delay = 0;
let silent = false;
let status = 200;
const calls: Call[] = [];
const seen: Call[] = [];
const service = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    const call = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body,
    };
    calls.push(call);
    seen.push(call);
    if (silent) return;
    setTimeout(() => {
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(req.url === '/health' ? HEALTH : SOURCES));
    }, delay);
  });
});

let data: typeof DataModule;

before(async () => {
  service.listen(0);
  await once(service, 'listening');
  const { port } = service.address() as AddressInfo;
  // Avant de charger data.ts : config.ts lit l'environnement au chargement.
  // Les délais sont réduits, dans le même ordre que les vrais : client
  // (8 s) < réveil au démarrage (180 s).
  process.env.DATA_API_URL = `http://127.0.0.1:${port}`;
  process.env.DATA_API_TIMEOUT_MS = '200';
  process.env.DATA_API_WARMUP_TIMEOUT_MS = '1500';
  process.env.DATA_API_KEEPALIVE_MS = '0';
  data = await import('../src/data.ts');
});

beforeEach(() => {
  delay = 0;
  silent = false;
  status = 200;
  calls.length = 0;
});

after(() => {
  service.closeAllConnections();
  service.close();
});

const firstMessage = (fn: { mock: { calls: { arguments: unknown[] }[] } }) =>
  String(fn.mock.calls[0]?.arguments[0]);

describe('réveil au démarrage', () => {
  test('/health, puis une petite recherche, puis « Service Data prêt (N s) »', async (t) => {
    const log = t.mock.method(console, 'log', () => undefined);
    await data.warmUpData();
    assert.deepEqual(
      calls.map((call) => `${call.method} ${call.url}`),
      ['GET /health', 'POST /search'],
    );
    assert.deepEqual(JSON.parse(calls[1].body), {
      question: 'arôme vanille',
      domain: 'all',
      top_k: 1,
    });
    assert.match(firstMessage(log), /^Service Data prêt \(\d+\.\d s\)$/);
  });

  test('un serveur qui se réveille : le réveil l’attend, le brief d’un client non', async (t) => {
    const log = t.mock.method(console, 'log', () => undefined);
    t.mock.method(console, 'warn', () => undefined);
    // Plus que le délai d'un client, moins que celui du réveil
    delay = 400;
    const warming = data.warmUpData();
    const started = Date.now();
    assert.deepEqual(await data.searchData('vanille', 'CL-002', 'flavor'), []);
    const waited = Date.now() - started;
    assert.ok(waited < 400, `le client a attendu ${waited} ms`);
    await warming;
    // Le brief est passé par le cache pendant le réveil
    assert.ok(
      log.mock.calls.some(({ arguments: [message] }) =>
        String(message).startsWith('Service Data prêt'),
      ),
    );
  });

  test('sans réponse dans son délai : « Service Data en cours de réveil »', async (t) => {
    const warn = t.mock.method(console, 'warn', () => undefined);
    silent = true;
    await data.warmUpData();
    assert.match(firstMessage(warn), /^Service Data en cours de réveil/);
  });

  test('une erreur HTTP n’est pas un réveil : « Service Data indisponible »', async (t) => {
    const warn = t.mock.method(console, 'warn', () => undefined);
    status = 503;
    await data.warmUpData();
    assert.match(firstMessage(warn), /^Service Data indisponible : HTTP 503/);
  });
});

describe('recherche et /api/health inchangés', () => {
  test('le brief garde son domaine et son client, et le client ne voit que ses historiques', async () => {
    const sources = await data.searchData('vanille', 'CL-002', 'flavor');
    // client_id : contrat 2.1.0 du service Data (#31)
    assert.deepEqual(JSON.parse(calls[0].body), {
      question: 'vanille',
      domain: 'dairy_aroma',
      top_k: 10,
      client_id: 'CL-002',
    });
    assert.deepEqual(
      sources.map((source) => source.text),
      ['Vanille Amande', 'Commande de Léa'],
    );
  });

  test('/api/health : « ok » éveillé, « indisponible » endormi', async () => {
    assert.equal(await data.dataStatus(), 'ok');
    delay = 400;
    assert.equal(await data.dataStatus(), 'indisponible');
  });
});

describe('repli sur le cache de recherche de l’équipe Data', () => {
  const LEA =
    'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée, vendue en France';

  test('service en panne : le brief de Léa reprend la réponse précalculée', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    const log = t.mock.method(console, 'log', () => undefined);
    status = 503;
    const sources = await data.searchData(LEA, 'CL-002', 'flavor');
    assert.equal(sources[0]?.type, 'product');
    assert.ok(sources.some((source) => source.productId === 'PR-007'));
    assert.match(firstMessage(log), /^Recherche Data reprise du cache/);
  });

  test('le cache passe par le même cloisonnement qu’une vraie réponse', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    t.mock.method(console, 'log', () => undefined);
    status = 503;
    for (const client of ['CL-001', 'CL-002']) {
      const sources = await data.searchData(LEA, client, 'flavor');
      for (const { type, clientId } of sources) {
        if (type !== 'product' && type !== 'raw_material') {
          assert.equal(clientId, client);
        }
      }
    }
  });

  test('un brief sans rapport, ou dans une autre langue, ne prend rien au cache', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    t.mock.method(console, 'log', () => undefined);
    status = 503;
    assert.deepEqual(
      await data.searchData(
        'Réserver une salle de réunion lundi',
        'CL-001',
        'flavor',
      ),
      [],
    );
    assert.deepEqual(
      await data.searchData(
        'A vanilla caramel flavour for my protein drink',
        'CL-001',
        'flavor',
      ),
      [],
    );
  });

  test('les parfums ne reçoivent jamais une réponse arômes', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    t.mock.method(console, 'log', () => undefined);
    status = 503;
    const sources = await data.searchData(LEA, 'CL-001', 'fragrance');
    assert.ok(!sources.some((source) => source.productId === 'PR-007'));
  });
});

describe('maintien éveillé', () => {
  test('désactivé par défaut', (t) => {
    const log = t.mock.method(console, 'log', () => undefined);
    assert.equal(data.keepDataAwake(), undefined);
    assert.equal(log.mock.callCount(), 0);
    assert.equal(calls.length, 0);
  });

  test('/health toutes les N ms, jusqu’à l’arrêt', async (t) => {
    t.mock.method(console, 'log', () => undefined);
    const stop = data.keepDataAwake(50);
    assert.ok(stop);
    await sleep(240);
    stop();
    await sleep(30);
    const pings = calls.length;
    assert.ok(pings >= 3, `${pings} appels en 240 ms`);
    assert.ok(
      calls.every((call) => call.method === 'GET' && call.url === '/health'),
    );
    await sleep(150);
    assert.equal(calls.length, pings, 'plus aucun appel après l’arrêt');
  });
});

test('aucun appel ne porte l’en-tête de ngrok, et les corps sont en JSON', () => {
  assert.ok(seen.length > 10);
  for (const call of seen) {
    assert.equal(call.headers['ngrok-skip-browser-warning'], undefined);
    if (call.method === 'POST') {
      assert.equal(call.headers['content-type'], 'application/json');
    }
  }
});
