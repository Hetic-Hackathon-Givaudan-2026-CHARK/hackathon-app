// Service RAG de l'équipe Data (ADR 0008) : on n'utilise que la recherche,
// avec les métadonnées de chaque document (contrat Data 2.2). Tout échec (URL
// absente, délai dépassé, réponse illisible) renvoie [] : l'assistant répond
// alors à partir du catalogue PostgreSQL seul.
import type { Universe } from './catalogue.js';
import { config } from './config.js';

// Sans cet en-tête, ngrok renvoie sa page d'avertissement au lieu du JSON
const HEADERS = {
  'Content-Type': 'application/json',
  'ngrok-skip-browser-warning': 'true',
};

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
// sans métadonnées) est écarté.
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

// Sources utiles au brief, dans l'univers du projet, déjà filtrées pour le
// client de la session
export async function searchData(
  question: string,
  clientId: string,
  universe: Universe,
): Promise<DataSource[]> {
  if (!config.dataApiUrl) return [];
  try {
    const response = await fetch(`${config.dataApiUrl}/search`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({
        question,
        domain: DATA_DOMAINS[universe],
        top_k: 10,
      }),
      signal: AbortSignal.timeout(config.dataApiTimeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const sources: unknown = await response.json();
    if (!Array.isArray(sources)) throw new Error('réponse inattendue');
    return sources.flatMap((source) => keepForClient(source, clientId) ?? []);
  } catch (error) {
    console.warn(`Service Data indisponible : ${(error as Error).message}`);
    return [];
  }
}

// Pour /api/health : le service répond-il ?
export async function dataStatus(): Promise<'ok' | 'indisponible'> {
  if (!config.dataApiUrl) return 'indisponible';
  try {
    const response = await fetch(`${config.dataApiUrl}/health`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(Math.min(config.dataApiTimeoutMs, 3000)),
    });
    const health = await response.json();
    // Un service qui répond avec un index vide ne trouvera rien
    if (health?.indexed_documents === 0) return 'indisponible';
    return response.ok ? 'ok' : 'indisponible';
  } catch {
    return 'indisponible';
  }
}

// Au démarrage de l'API : la première recherche charge le modèle d'embeddings
// du service Data et dépasse souvent DATA_API_TIMEOUT_MS (12 s mesurées à
// froid, 3 s ensuite). On la paie ici plutôt que sur le premier brief du
// client. Le délai reste celui de l'ADR 0008 : si l'appel est coupé, le
// service finit quand même de charger son modèle.
export async function warmUpData(): Promise<void> {
  if (!config.dataApiUrl) return;
  const started = Date.now();
  try {
    const response = await fetch(`${config.dataApiUrl}/search`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ question: 'arôme vanille', top_k: 1 }),
      signal: AbortSignal.timeout(config.dataApiTimeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`Service Data prêt (${seconds} s)`);
  } catch (error) {
    console.warn(
      `Service Data pas encore prêt : ${(error as Error).message}. Le classement se fera sur les mots du brief tant qu'il ne répond pas.`,
    );
  }
}
