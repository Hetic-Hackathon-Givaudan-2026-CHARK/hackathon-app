// Service RAG de l'équipe Data (ADR 0008), servi pour la démo par son tunnel
// ngrok (ADR 0028) : on n'utilise que la recherche, avec les métadonnées de
// chaque document (docs/contrats/data-api.openapi.json). Tout échec (URL
// absente, tunnel coupé, délai dépassé, réponse illisible) passe au pack de
// données de l'équipe Data (search-cache.ts, ADR 0027) ; sans brief proche
// dans le pack, [] : le classement se fait alors sur les mots du brief.
import type { Universe } from './catalogue.js';
import { config } from './config.js';
import { cachedSearch } from './search-cache.js';

// Tous les appels au service Data : URL de base, en-têtes et corps JSON. Le
// délai vient de l'appelant, car chaque usage a le sien (ADR 0022) :
// recherche d'un client, /api/health, « Actualiser », réveil au démarrage.
// L'en-tête ngrok écarte la page d'avertissement du tunnel (ADR 0028) ; il est
// sans effet sur un autre hébergeur.
export function callData(
  path: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<Response> {
  const json = body !== undefined;
  return fetch(`${config.dataApiUrl}${path}`, {
    method: json ? 'POST' : 'GET',
    headers: {
      'ngrok-skip-browser-warning': 'true',
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    },
    body: json ? JSON.stringify(body) : undefined,
    signal,
  });
}

// Une source renvoyée par POST /search, réduite à ce dont l'API a besoin
export type DataSource = {
  type: string;
  text: string;
  productId?: string;
  clientId?: string;
  reference?: string;
};

// Les arômes s'appellent `dairy_aroma` côté Data
const DATA_DOMAINS: Record<Universe, string> = {
  flavor: 'dairy_aroma',
  fragrance: 'fragrance',
};

const CATALOGUE_TYPES = new Set(['product', 'raw_material']);
const HISTORY_TYPES = new Set(['order', 'sample', 'project']);

const field = (metadata: Record<string, unknown>, key: string) =>
  typeof metadata[key] === 'string' ? (metadata[key] as string) : undefined;

// Cloisonnement (ADR 0008 et 0011). Le service Data renvoie les données de
// tous les clients, mais chaque document porte maintenant ses métadonnées
// (`document_type`, `client_id`, `product_id`). On garde :
// - les fiches produit et matière première ;
// - les commandes, échantillons et projets dont `client_id` est celui de la
//   session.
// Tout le reste (fiches client, FAQ, autre client, type inconnu, document
// sans métadonnées) est écarté. Depuis la version 2.1.0, le service Data
// applique aussi `client_id` avant sa recherche (#31, ADR 0026) : ce filtre
// reste une seconde barrière, et le seul pour le cache précalculé.
export function keepForClient(
  source: unknown,
  clientId: string,
): DataSource | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const {
    document_type: type,
    text,
    metadata,
  } = source as Record<string, unknown>;
  if (typeof type !== 'string' || typeof text !== 'string') return undefined;
  const meta = (
    typeof metadata === 'object' && metadata !== null ? metadata : {}
  ) as Record<string, unknown>;
  const kept: DataSource = {
    type,
    text,
    productId: field(meta, 'product_id'),
    clientId: field(meta, 'client_id'),
    reference: field(meta, 'reference'),
  };
  if (CATALOGUE_TYPES.has(type)) return kept;
  if (HISTORY_TYPES.has(type) && kept.clientId === clientId) return kept;
  return undefined;
}

// D'où viennent les sources d'une recherche : le service Data en direct, son
// cache, le pack de données (ADR 0027), ou aucun des deux (le classement suit
// alors les seuls mots du brief). Le chat l'affiche au client.
export type DataOrigin = 'live' | 'cache' | 'none';

export type DataSearch = { origin: DataOrigin; sources: DataSource[] };

// Sources utiles au brief, dans l'univers du projet, déjà filtrées pour le
// client : celles du service Data, ou à défaut celles du cache
export async function searchData(
  question: string,
  clientId: string,
  universe: Universe,
): Promise<DataSearch> {
  const domain = DATA_DOMAINS[universe];
  const live = await liveSearch(question, clientId, domain);
  const sources = live ?? fromCache(question, domain);
  return {
    origin: live ? 'live' : sources.length > 0 ? 'cache' : 'none',
    sources: sources.flatMap((source) => keepForClient(source, clientId) ?? []),
  };
}

// La réponse brute de POST /search, ou undefined si le service ne répond pas
async function liveSearch(
  question: string,
  clientId: string,
  domain: string,
): Promise<unknown[] | undefined> {
  if (!config.dataApiUrl) return undefined;
  try {
    // Le délai d'un client : si le serveur dort, le brief passe par le repli
    // au lieu d'attendre son réveil
    const response = await callData(
      '/search',
      AbortSignal.timeout(config.dataApiTimeoutMs),
      // `client_id` : le service écarte, avant sa recherche, les projets,
      // échantillons, commandes et fiches des autres clients (#31). Un
      // service plus ancien ignore ce champ.
      { question, domain, top_k: 10, client_id: clientId },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const sources: unknown = await response.json();
    if (!Array.isArray(sources)) throw new Error('réponse inattendue');
    return sources;
  } catch (error) {
    console.warn(`Service Data indisponible : ${(error as Error).message}`);
    return undefined;
  }
}

function fromCache(question: string, domain: string): unknown[] {
  const sources = cachedSearch(question, domain);
  console.log(
    sources.length > 0
      ? `Recherche Data reprise du cache (${domain})`
      : `Aucun brief proche dans le cache Data (${domain})`,
  );
  return sources;
}

// Pour /api/health : le service répond-il ?
export async function dataStatus(): Promise<'ok' | 'indisponible'> {
  if (!config.dataApiUrl) return 'indisponible';
  try {
    const response = await callData(
      '/health',
      AbortSignal.timeout(Math.min(config.dataApiTimeoutMs, 3000)),
    );
    const health = await response.json();
    // Un service qui répond avec un index vide ne trouvera rien
    if (health?.indexed_documents === 0) return 'indisponible';
    return response.ok ? 'ok' : 'indisponible';
  } catch {
    return 'indisponible';
  }
}

// Au démarrage de l'API (ADR 0022) : un service endormi ou qui vient de
// démarrer met du temps à répondre, puis la première recherche charge le
// modèle d'embeddings (4 s environ). On paie ce réveil ici, dans
// son propre délai (DATA_API_WARMUP_TIMEOUT_MS), jamais sur le brief d'un
// client : pendant ce temps, une recherche garde ses 8 s, puis le repli.
export async function warmUpData(): Promise<void> {
  if (!config.dataApiUrl) return;
  const started = Date.now();
  try {
    // Un seul délai pour les deux appels
    const deadline = AbortSignal.timeout(config.dataWarmupTimeoutMs);
    const health = await callData('/health', deadline);
    if (!health.ok) throw new Error(`HTTP ${health.status}`);
    await health.json();
    const search = await callData('/search', deadline, {
      question: 'arôme vanille',
      domain: 'all',
      top_k: 1,
    });
    if (!search.ok) throw new Error(`HTTP ${search.status}`);
    await search.json();
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`Service Data prêt (${seconds} s)`);
  } catch (error) {
    const { name, message } = error as Error;
    if (name === 'TimeoutError' || name === 'AbortError') {
      console.warn(
        `Service Data en cours de réveil : pas de réponse en ${config.dataWarmupTimeoutMs / 1000} s. Les briefs utilisent le repli tant qu'il ne répond pas.`,
      );
      return;
    }
    console.warn(
      `Service Data indisponible : ${message}. Le classement se fera sur les mots du brief tant qu'il ne répond pas.`,
    );
  }
}

// Option (ADR 0022) : avec DATA_API_KEEPALIVE_MS supérieur à 0, un appel
// léger à /health toutes les N ms empêche un serveur qui s'endort (Modal) de
// le faire. Désactivé par défaut, et inutile avec le tunnel ngrok de la démo :
// c'est le poste de l'équipe Data qui doit rester allumé (ADR 0028). Renvoie
// de quoi l'arrêter.
export function keepDataAwake(
  intervalMs = config.dataKeepaliveMs,
): (() => void) | undefined {
  if (!config.dataApiUrl || !(intervalMs > 0)) return undefined;
  const ping = () =>
    callData(
      '/health',
      // S'il s'est endormi quand même, l'appel attend son réveil
      AbortSignal.timeout(Math.min(intervalMs, config.dataWarmupTimeoutMs)),
    )
      .then((response) => response.arrayBuffer())
      .catch(() => undefined);
  const timer = setInterval(() => void ping(), intervalMs);
  // Le minuteur ne retient pas le processus : l'API s'arrête normalement
  timer.unref();
  console.log(
    `Service Data maintenu éveillé : /health toutes les ${intervalMs / 1000} s`,
  );
  return () => clearInterval(timer);
}
