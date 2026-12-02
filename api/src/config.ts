import { resolve } from 'node:path';

// En dev, la configuration vient de api/.env ; en production, de l'hébergeur
try {
  process.loadEnvFile();
} catch {
  // Pas de .env : on garde l'environnement tel quel
}

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 3000),
  databaseUrl: env.DATABASE_URL,
  // Front construit, servi par l'API quand il existe (ADR 0014)
  webDist: env.WEB_DIST ?? resolve(import.meta.dirname, '../../web/dist'),
  // Assistant (ADR 0013) : Ollama en local, ou toute API compatible
  // /chat/completions. AI_TIMEOUT_MS borne l'attente totale, relance comprise.
  aiBaseUrl: env.AI_BASE_URL?.replace(/\/+$/, ''),
  aiModel: env.AI_MODEL,
  aiApiKey: env.AI_API_KEY ?? '',
  aiTimeoutMs: Number(env.AI_TIMEOUT_MS ?? 30000),
  aiDebug: env.AI_DEBUG === '1',
  // Service RAG de l'équipe Data (ADR 0008), hébergé sur Modal (ADR 0022).
  // Chaque usage a son délai : une recherche pour le brief d'un client
  // n'attend jamais le réveil d'un serveur endormi.
  dataApiUrl: env.DATA_API_URL?.replace(/\/+$/, ''),
  dataApiTimeoutMs: Number(env.DATA_API_TIMEOUT_MS ?? 8000),
  // ADR 0021 : un calcul du pipeline Pandas est plus long qu'une recherche
  dataAnalyticsTimeoutMs: Number(env.DATA_ANALYTICS_TIMEOUT_MS ?? 30000),
  // ADR 0022 : au démarrage de l'API, le temps de réveiller le serveur Modal
  // (1 à 2 min après 5 min sans requête)
  dataWarmupTimeoutMs: Number(env.DATA_API_WARMUP_TIMEOUT_MS ?? 180000),
  // ADR 0022 : un appel à /health toutes les N ms garde le serveur éveillé
  // pendant une démo. 0 désactive : chaque minute éveillée consomme les
  // crédits Modal de l'équipe Data.
  dataKeepaliveMs: Number(env.DATA_API_KEEPALIVE_MS ?? 0),
  // Simulation de démo : délai avant qu'un échantillon commandé passe à
  // « expédié » (voir projects.ts). 0 désactive la simulation.
  demoShippingDelayMs: Number(env.DEMO_SHIPPING_DELAY_MS ?? 6000),
  // ADR 0020 : clé HMAC des pseudonymes de client envoyés au service Data
  pseudonymKey: env.PSEUDONYM_KEY ?? '',
  // ADR 0024 : cookie de session marqué Secure derrière l'HTTPS de l'hébergeur
  cookieSecure: env.COOKIE_SECURE === '1',
  // ADR 0021 : instantané des KPI livré par l'équipe Data (repli)
  analyticsSnapshotFile:
    env.ANALYTICS_SNAPSHOT_FILE ??
    resolve(import.meta.dirname, '../../docs/contrats/analytics-snapshot.json'),
  // Réponses de /search précalculées par l'équipe Data (repli de searchData)
  searchCacheFile:
    env.DATA_SEARCH_CACHE_FILE ??
    resolve(import.meta.dirname, '../../docs/contrats/data-search-cache.json'),
};
