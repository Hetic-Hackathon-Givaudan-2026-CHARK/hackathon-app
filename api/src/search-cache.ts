// Repli de la recherche du service Data (ADR 0027) : les réponses de
// POST /search précalculées par l'équipe Data (`search_cache` du pack, 362
// briefs en français, anglais et allemand). Quand le service ne répond pas,
// on reprend la réponse du brief en cache le plus proche, au même format que
// /search : searchData la filtre ensuite pour le client comme une vraie
// réponse (keepForClient, ADR 0008).
//
// Règle de rapprochement de l'équipe Data (`keyword_rule` du pack et
// docs/PACK_TECH.md de equipe10) : mots de 4 lettres ou plus, sans accents,
// sans « s » ou « x » final, sans les mots vides du pack ; on garde l'entrée
// du même domaine dont les mots recouvrent le mieux ceux du brief (indice de
// Jaccard), si l'indice atteint `min_jaccard`. Sinon, le classement se fait
// sur les mots du brief.
import { dataPack, type SearchCacheEntry } from './pack.js';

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
  const pack = dataPack();
  if (!pack) return [];
  const wanted = keywords(brief, new Set(pack.keyword_rule.stopwords));
  let best: SearchCacheEntry | undefined;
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
