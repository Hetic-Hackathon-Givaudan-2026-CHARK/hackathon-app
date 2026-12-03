// Les propositions de l'écran 2 : service Data, classement, puis explications
// du LLM local, avec un repli sur les textes des fiches pour que la démo tourne
// sans Ollama ni réseau (ADR 0012 et 0013).
import { askAssistant } from './assistant.js';
import {
  defaultProposition,
  type Product,
  type StoredProposition,
  type Universe,
} from './catalogue.js';
import { config } from './config.js';
import { constraintsFirst, statedConstraints } from './constraints.js';
import { type DataOrigin, type DataSource, searchData } from './data.js';
import { db } from './db.js';
import type { Lang } from './i18n.js';
import { citedProduct, closestFirst, proximityNote } from './proximity.js';
import { explainRanking, rankCatalogue } from './ranking.js';
import type { Client } from './session.js';

// ADR 0010 : on ne lit jamais le catalogue sans préciser l'univers
export async function loadCatalogue(universe: Universe): Promise<Product[]> {
  const { rows } = await db.query(
    `SELECT id, reference, name, universe, family, profile, application, badges,
       status, status_note AS "statusNote", naturalness, intensity, allergens,
       certifications, dosage,
       price_eur_kg::float AS "priceEurKg", moq_kg::float AS "moqKg",
       lead_time_days AS "leadTimeDays", markets
     FROM products WHERE universe = $1 ORDER BY id`,
    [universe],
  );
  // Un champ vide de la fiche n'est pas renvoyé (schéma Product facultatif)
  return rows.map(
    (row) =>
      Object.fromEntries(
        Object.entries(row).filter(([, value]) => value !== null),
      ) as Product,
  );
}

// L'univers se déduit de quelques mots du brief. À égalité : arômes.
const FRAGRANCE_WORDS =
  /parfum|senteur|savon|gel douche|bougie|cosm[ée]ti|shampo|lessive|adoucissant|nettoyant|vaisselle|d[ée]tergent|cr[èe]me (visage|corps|solaire)|lait corps|d[ée]odorant|fragrance|odeur|lotion|brume|lingette|ambiance/gi;
const FLAVOR_WORDS =
  /boisson|ar[ôo]me|go[ûu]t|shake|prot[ée]in|yaourt|biscuit|saveur|sucr|aliment|dessert|glace|th[ée]\b|caf[ée]|soda|sirop|smoothie|kombucha|confiserie|chewing|sauce|chips|barre|compote|latte|lait[ée]e?\b|eau (aromatis|p[ée]tillante|vitamin)/gi;

export function guessUniverse(brief: string): Universe {
  const fragrance = brief.match(FRAGRANCE_WORDS)?.length ?? 0;
  const flavor = brief.match(FLAVOR_WORDS)?.length ?? 0;
  return fragrance > flavor ? 'fragrance' : 'flavor';
}

// Commandes, échantillons et projets du client (déjà filtrés par data.ts) qui
// portent sur l'une des références proposées : de quoi personnaliser
// l'explication
function historyFor(sources: DataSource[], products: Product[]): string[] {
  return sources
    .filter(({ type }) => type !== 'product' && type !== 'raw_material')
    .filter((source) =>
      products.some(
        (product) =>
          source.productId === product.id ||
          source.reference === product.reference ||
          source.text.includes(product.reference),
      ),
    )
    .map((source) => source.text.replace(/\s+/g, ' ').slice(0, 220))
    .slice(0, 2);
}

// 1. Le service Data cherche, dans l'univers du projet, les sources utiles
//    (déjà filtrées pour le client, ADR 0008).
// 2. ranking.ts classe le catalogue de l'univers : ordre de la recherche Data,
//    puis mots du brief. L'univers vient du client (BriefRequest.universe) ou
//    des mots du brief ; le client peut le corriger à l'écran 2 (ADR 0010).
// 3. Le LLM local rédige « Pourquoi cette référence ? » pour les 3 premières
//    (ADR 0013). Une réponse inexploitable est relancée une fois si le temps
//    le permet ; sinon, ou si Ollama est injoignable, chaque carte garde un
//    texte tiré de sa fiche (ADR 0012). AI_TIMEOUT_MS borne l'attente totale.
export async function buildPropositions(
  client: Client,
  brief: string,
  forcedUniverse?: Universe,
  // ADR 0025 : les explications sont rédigées dans la langue de la requête
  lang: Lang = 'fr',
  // ADR 0030 : les références du résultat de la conversation du pack, qui
  // respectent déjà les contraintes du client. Le classement les ordonne.
  only?: string[],
  // ADR 0037 : le produit fini et les réponses du client, pour la règle des
  // contraintes en repli
  need?: {
    application?: string | null;
    qualification?: Record<string, unknown> | null;
  },
): Promise<{
  universe: Universe;
  propositions: StoredProposition[];
  // D'où vient la recherche qui les a classées (affiché dans le chat)
  search: DataOrigin;
}> {
  const universe = forcedUniverse ?? guessUniverse(brief);
  const all = await loadCatalogue(universe);
  const catalogue =
    only && only.length > 0
      ? all.filter((product) => only.includes(product.id))
      : all;
  const { origin, sources } = await searchData(brief, client.id, universe);
  const sorted = rankCatalogue(brief, catalogue, sources);
  // ADR 0035 : « proche de Pêche Abricot FLV-208 ». Avec un résultat du pack,
  // le produit cité passe en tête s'il en fait partie, puis les plus proches
  // au goût.
  const cited = only && only.length > 0 ? citedProduct(brief, all) : undefined;
  const near = cited ? closestFirst(sorted, cited) : sorted;
  // ADR 0037 : en repli, une référence qui ne tient pas une contrainte du
  // client ne passe pas en tête s'il existe une référence conforme
  const ranked = (
    origin === 'live'
      ? near
      : constraintsFirst(
          near,
          statedConstraints(brief, universe, need?.qualification),
          {
            universe,
            brief,
            application: need?.application,
            qualification: need?.qualification,
          },
        )
  ).slice(0, 3);
  const products = ranked.map(({ product }) => product);

  let reasons = new Map<string, string>();
  const deadline = Date.now() + config.aiTimeoutMs;
  for (let attempt = 1; attempt <= 2 && products.length > 0; attempt++) {
    const timeoutMs = deadline - Date.now();
    // Moins de 5 s : une seconde réponse n'arriverait pas à temps
    if (attempt > 1 && timeoutMs < 5000) break;
    const started = Date.now();
    const result = await askAssistant({
      brief,
      universe,
      products,
      history: historyFor(sources, products),
      client,
      timeoutMs,
    });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    if (!result.ok) {
      if (!result.retry) break;
      continue;
    }
    reasons = result.reasons;
    if (reasons.size > 0) {
      console.log(
        `Assistant : ${reasons.size}/${products.length} explications (${universe}, essai ${attempt}, ${seconds} s)`,
      );
      break;
    }
    console.warn(
      `Réponse de l'assistant rejetée (essai ${attempt}, ${seconds} s)`,
    );
  }
  // Sans LLM (ADR 0023), c'est le cas normal : la phrase vient du classement
  if (reasons.size === 0) {
    const message = `Explications tirées du classement (${universe})`;
    if (config.aiBaseUrl) console.warn(message);
    else console.log(message);
  }

  // Une phrase valable du LLM, s'il est branché pour les tests, passe en
  // premier ; sinon celle du classement ; sinon le texte de la fiche
  return {
    universe,
    search: origin,
    propositions: ranked.map((entry) => {
      const proposition = defaultProposition(
        entry.product,
        entry.matchScore,
        reasons.get(entry.product.id) ?? explainRanking(brief, entry, lang),
        lang,
      );
      // La proximité avec le produit cité ouvre « Pourquoi cette référence ? »
      return cited
        ? {
            ...proposition,
            reason: `${proximityNote(entry.product, cited, lang)} ${proposition.reason}`,
          }
        : proposition;
    }),
  };
}
