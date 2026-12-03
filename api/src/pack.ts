// Pack de données livré par l'équipe Data (ADR 0027) : copie à l'identique de
// leur `data/export/chark_data_pack.json` (dépôt equipe10), dans
// docs/contrats/chark_data_pack.json. Il apporte les résultats de leur IA,
// précalculés, pour que l'application les garde quand leur service ne répond
// pas : réponses de /search, questions de qualification, catalogue enrichi.
//
// Lu une seule fois, au démarrage de l'API (index.ts). Un pack absent ou
// illisible n'arrête pas l'API : on retombe sur les replis d'avant (ADR 0012).
import { readFileSync } from 'node:fs';
import type { Universe } from './catalogue.js';
import { config } from './config.js';
import type { Lang } from './i18n.js';

// Une réponse de POST /search précalculée pour un brief
export type SearchCacheEntry = {
  brief: string;
  universe: Universe;
  // Domaine du service Data : `dairy_aroma` (arômes) ou `fragrance`
  domain: string;
  // D'où vient le brief : parcours de démo, produit × application…
  origin: string;
  // Mots-clés du brief, selon `keyword_rule`
  keywords: string[];
  // Au format exact de /search, sans filtre par client : chaque source passe
  // par keepForClient (data.ts), comme une vraie réponse
  sources: unknown[];
};

export type DataPack = {
  pack_version: string;
  generated_on: string;
  changelog: { version: string; date: string; changes: string }[];
  // Rapprochement d'un brief avec le cache (search-cache.ts)
  keyword_rule: { stopwords: string[]; min_jaccard: number };
  search_cache: SearchCacheEntry[];
  // Questions de qualification, catalogue enrichi et référentiels : typés
  // par les modules qui les lisent
  conversation: unknown;
  catalogue: Record<string, unknown>;
  references: unknown;
};

let loaded: DataPack | null | undefined;

// Le pack, lu au premier appel puis gardé en mémoire ; null s'il est
// inutilisable
export function dataPack(): DataPack | null {
  if (loaded !== undefined) return loaded;
  try {
    const pack = JSON.parse(
      readFileSync(config.dataPackFile, 'utf8'),
    ) as Partial<DataPack>;
    if (
      typeof pack.pack_version !== 'string' ||
      !Array.isArray(pack.search_cache) ||
      !Array.isArray(pack.keyword_rule?.stopwords) ||
      typeof pack.keyword_rule?.min_jaccard !== 'number'
    ) {
      throw new Error('format inconnu');
    }
    loaded = pack as DataPack;
  } catch (error) {
    console.warn(
      `Pack de données Data illisible (${(error as Error).message}) : sans service Data, le classement se fera sur les mots du brief.`,
    );
    loaded = null;
  }
  return loaded;
}

// Une fiche du catalogue enrichi par l'équipe Data (ADR 0031) : positions
// mesurées du radar (0 / 50 / 100, null pour un axe non mesuré) et textes
// traduits
export type PackProduct = {
  radar?: Partial<
    Record<'warmth' | 'sweetness' | 'intensity' | 'naturalness', number | null>
  >;
  translations?: Partial<
    Record<
      'en' | 'de',
      {
        applications?: string;
        family?: string;
        profile?: string;
        dosage?: string;
      }
    >
  >;
};

export const packProduct = (id: string): PackProduct | undefined =>
  dataPack()?.catalogue[id] as PackProduct | undefined;

// ADR 0031 : les applications d'une fiche dans la langue du client, quand le
// pack les traduit ; sinon le texte français de la fiche
export function applicationsIn(
  product: { id: string; application: string },
  lang: Lang,
): string {
  if (lang === 'fr') return product.application;
  return (
    packProduct(product.id)?.translations?.[lang]?.applications ||
    product.application
  );
}

// Au démarrage de l'API : lit le pack et dit ce qu'il apporte
export function loadDataPack(): void {
  const pack = dataPack();
  if (!pack) return;
  console.log(
    `Pack de données Data ${pack.pack_version} : ${pack.search_cache.length} recherches précalculées`,
  );
}
