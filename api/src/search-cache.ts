// Repli de la recherche du service Data : les réponses de POST /search
// précalculées par l'équipe Data pour 194 briefs (docs/contrats/
// data-search-cache.json, tiré de leur `chark_data_pack.json`, pack 1.0).
// Quand le service ne répond pas, on reprend la réponse du brief en cache le
// plus proche, au même format que /search : searchData la filtre ensuite
// pour le client comme une vraie réponse (keepForClient, ADR 0008).
//
// Règle de rapprochement de l'équipe Data (docs/PACK_TECH.md de equipe10) :
// mots de 4 lettres ou plus, sans accents, sans « s » ou « x » final, sans
// les mots vides du pack ; on garde l'entrée du même domaine dont les mots
// recouvrent le mieux ceux du brief (indice de Jaccard), si l'indice atteint
// `min_jaccard`. Les briefs du cache sont en français : un brief en anglais
// ou en allemand ne trouve rien et garde le classement sur ses propres mots.
import { readFileSync } from 'node:fs';
import { config } from './config.js';

type CacheEntry = { domain: string; keywords: string[]; sources: unknown[] };
type SearchCache = {
  keyword_rule: { stopwords: string[]; min_jaccard: number };
  search_cache: CacheEntry[];
};

let cache: SearchCache | null | undefined;

// Lu une seule fois, à la première recherche en repli. Un fichier absent ou
// illisible désactive le repli sans arrêter l'API.
function loadCache(): SearchCache | null {
  if (cache !== undefined) return cache;
  try {
    const parsed = JSON.parse(
      readFileSync(config.searchCacheFile, 'utf8'),
    ) as SearchCache;
    if (!Array.isArray(parsed.search_cache)) throw new Error('format inconnu');
    cache = parsed;
  } catch (error) {
    console.warn(
      `Cache de recherche Data illisible : ${(error as Error).message}`,
    );
    cache = null;
  }
  return cache;
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

export function keywords(text: string, stopwords: Set<string>): Set<string> {
  return new Set(
    (plain(text).match(/[a-z]{4,}/g) ?? [])
      .filter((word) => !stopwords.has(word))
      .map((word) => word.replace(/(?<=[a-z]{3})[sx]$/, '')),
  );
}

// Les sources du brief en cache le plus proche, ou [] si aucun ne l'est assez
export function cachedSearch(brief: string, domain: string): unknown[] {
  const pack = loadCache();
  if (!pack) return [];
  const wanted = keywords(brief, new Set(pack.keyword_rule.stopwords));
  let best: CacheEntry | undefined;
  let bestScore = 0;
  for (const entry of pack.search_cache) {
    if (entry.domain !== domain) continue;
    const cached = new Set(entry.keywords);
    const common = [...wanted].filter((word) => cached.has(word)).length;
    const score = common / new Set([...wanted, ...cached]).size;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best && bestScore >= pack.keyword_rule.min_jaccard ? best.sources : [];
}
