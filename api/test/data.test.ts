// Service Data (ADR 0022 ; tunnel ngrok pour la démo, ADR 0028), contre un
// faux service qui peut
// tarder ou se taire comme un serveur endormi :
// - le réveil au démarrage a son propre délai ; la recherche d'un client
//   garde le sien et passe par le repli ;
// - /api/health et le cloisonnement des sources ne changent pas ;
// - le maintien éveillé appelle /health, et chaque appel porte l'en-tête de
//   ngrok (ADR 0028).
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
  // Comme au démarrage de l'API (index.ts) : le pack est lu avant le premier
  // brief, jamais pendant
  (await import('../src/pack.ts')).dataPack();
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
    const { origin, sources } = await data.searchData(
      'vanille',
      'CL-002',
      'flavor',
    );
    const waited = Date.now() - started;
    assert.ok(waited < 400, `le client a attendu ${waited} ms`);
    // Pendant le réveil, le brief prend la réponse précalculée (ADR 0027)
    assert.equal(origin, 'cache');
    assert.ok(sources.some(({ type }) => type === 'product'));
    await warming;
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
    const { origin, sources } = await data.searchData(
      'vanille',
      'CL-002',
      'flavor',
    );
    // Le chat précise que la recherche vient du service, en direct
    assert.equal(origin, 'live');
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

describe('repli sur le pack de données Data (ADR 0027)', () => {
  // Les deux parcours de démo, dans les trois langues de l'application : le
  // français est le brief exact du parcours, l'anglais et l'allemand sont
  // reformulés (aucun n'est mot pour mot dans le pack)
  const JOURNEYS = [
    {
      who: 'Léa',
      client: 'CL-002',
      universe: 'flavor',
      first: 'PR-007',
      briefs: [
        'Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée, vendue en France',
        'A vanilla caramel flavour for my protein drink, no added sugar',
        'Ein Vanille-Karamell-Aroma ohne Zucker für mein Proteingetränk',
      ],
    },
    {
      who: 'Marc',
      client: 'CL-001',
      universe: 'fragrance',
      first: 'PR-018',
      briefs: [
        "Un parfum d'ambiance pour nos bougies, sans allergène à déclarer",
        'A scented candle fragrance without allergens to declare',
        'Ein Raumduft für unsere Kerzen ohne Allergene',
      ],
    },
  ] as const;

  for (const { who, client, universe, first, briefs } of JOURNEYS) {
    test(`service en panne : le parcours de ${who} retrouve sa fiche en tête, en français, anglais et allemand`, async (t) => {
      t.mock.method(console, 'warn', () => undefined);
      const log = t.mock.method(console, 'log', () => undefined);
      status = 503;
      for (const brief of briefs) {
        const { origin, sources } = await data.searchData(
          brief,
          client,
          universe,
        );
        assert.equal(origin, 'cache', brief);
        const products = sources.filter(({ type }) => type === 'product');
        assert.equal(products[0]?.productId, first, brief);
        // Le pack contient des projets d'autres clients : seuls ceux du
        // client connecté restent
        const history = sources.filter(
          ({ type }) => type !== 'product' && type !== 'raw_material',
        );
        assert.ok(history.length > 0, brief);
        assert.ok(
          history.every(({ clientId }) => clientId === client),
          brief,
        );
      }
      assert.ok(
        log.mock.calls.every(({ arguments: [message] }) =>
          String(message).startsWith('Recherche Data reprise du cache'),
        ),
      );
    });
  }

  // #108 (A2) : les exemples de docs/PACK_TECH.md de l'équipe Data, écrits
  // autrement que les briefs du cache (pack 1.3)
  for (const [brief, client, universe, first] of [
    ['arôme fraise pour yaourt', 'CL-002', 'flavor', 'PR-004'],
    ['un arôme pour des chips au barbecue', 'CL-002', 'flavor', 'PR-016'],
    ['parfum coco pour crème solaire', 'CL-001', 'fragrance', 'PR-028'],
  ] as const) {
    test(`service en panne : « ${brief} » trouve sa fiche dans le pack`, async (t) => {
      t.mock.method(console, 'warn', () => undefined);
      t.mock.method(console, 'log', () => undefined);
      status = 503;
      const { origin, sources } = await data.searchData(
        brief,
        client,
        universe,
      );
      assert.equal(origin, 'cache');
      const products = sources.filter(({ type }) => type === 'product');
      assert.equal(products[0]?.productId, first);
      // Toujours filtré pour le client, comme une vraie réponse
      assert.ok(
        sources
          .filter(({ type }) => type !== 'product' && type !== 'raw_material')
          .every(({ clientId }) => clientId === client),
      );
    });
  }

  test('un brief sans rapport ne prend rien au pack, dans aucune langue', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    const log = t.mock.method(console, 'log', () => undefined);
    status = 503;
    for (const brief of [
      'Réserver une salle de réunion lundi',
      'Book a meeting room for Monday',
    ]) {
      // Ni service ni cache : le classement suivra les mots du brief
      assert.deepEqual(await data.searchData(brief, 'CL-001', 'flavor'), {
        origin: 'none',
        sources: [],
      });
    }
    assert.match(firstMessage(log), /^Aucun brief proche dans le cache Data/);
  });

  test('les parfums ne reçoivent jamais une réponse arômes', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    t.mock.method(console, 'log', () => undefined);
    status = 503;
    const { sources } = await data.searchData(
      JOURNEYS[0].briefs[0],
      'CL-001',
      'fragrance',
    );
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

test('chaque appel porte l’en-tête de ngrok (ADR 0028), et les corps sont en JSON', () => {
  assert.ok(seen.length > 10);
  for (const call of seen) {
    assert.equal(call.headers['ngrok-skip-browser-warning'], 'true');
    if (call.method === 'POST') {
      assert.equal(call.headers['content-type'], 'application/json');
    }
  }
});
