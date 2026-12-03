// Ce que le brief dit déjà (ADR 0033, #108). Les règles `brief_cues` du pack
// Data (versions 1.2 et suivantes) pré-remplissent les réponses aux questions
// du pack : le chat ne repose pas une question à laquelle le brief répond.
//
// Même calcul que `apply_brief_cues` (agent.py de l'équipe Data), décrit dans
// leur docs/PACK_TECH.md, « Pré-remplir les réponses à partir du brief » :
// 1. le texte en minuscules, sans accents ;
// 2. pour chaque clé, la première règle de l'univers dont le motif trouve une
//    correspondance donne la réponse ;
// 3. sans règle pour le profil, les ingrédients cités le donnent, s'ils ne
//    désignent qu'une famille (mots composés allemands compris).
import type { Universe } from './catalogue.js';
import { normalize } from './lexicon.js';
import { dataPack } from './pack.js';

type CueRule = {
  key: string;
  value: string;
  pattern: string;
  // Univers où la règle vaut ; `unknown` quand l'univers n'est pas connu
  universes: string[];
};

type PackBriefCues = {
  rules: CueRule[];
  ingredients: Partial<Record<Universe, Record<string, string[]>>>;
  ingredient_rule: { min_length: number; compound_min_rest: number };
};

type Compiled = {
  rules: (CueRule & { regex: RegExp })[];
  ingredients: PackBriefCues['ingredients'];
  minLength: number;
  compoundRest: number;
};

let compiled: Compiled | null | undefined;

// Les règles du pack, compilées une fois. Un motif que JavaScript refuse est
// écarté, sans arrêter l'API : sa question sera simplement posée.
function cues(): Compiled | null {
  if (compiled !== undefined) return compiled;
  const raw = (
    dataPack()?.conversation as { brief_cues?: PackBriefCues } | undefined
  )?.brief_cues;
  if (!Array.isArray(raw?.rules) || !raw.ingredient_rule) {
    compiled = null;
    return compiled;
  }
  const rules = raw.rules.flatMap((rule) => {
    try {
      // Drapeau u : l'équipe Data teste ses motifs avec lui
      return [{ ...rule, regex: new RegExp(rule.pattern, 'u') }];
    } catch {
      console.warn(`Règle brief_cues illisible (${rule.key}) : écartée`);
      return [];
    }
  });
  compiled = {
    rules,
    ingredients: raw.ingredients ?? {},
    minLength: raw.ingredient_rule.min_length,
    compoundRest: raw.ingredient_rule.compound_min_rest,
  };
  return compiled;
}

// Les réponses que le brief donne déjà, par clé de question du pack. Sans
// pack ou sans règles : aucune.
export function briefAnswers(
  brief: string,
  universe?: Universe,
): Record<string, string> {
  const pack = cues();
  if (!pack) return {};
  const text = normalize(brief).trim();
  const scope = universe ?? 'unknown';
  const answers: Record<string, string> = {};
  for (const rule of pack.rules) {
    if (rule.key in answers || !rule.universes.includes(scope)) continue;
    if (rule.regex.test(text)) answers[rule.key] = rule.value;
  }
  if (!('profil' in answers)) {
    const words = new Set(
      text.match(new RegExp(`[a-z]{${pack.minLength},}`, 'g')) ?? [],
    );
    const families = new Set<string>();
    const scopes: Universe[] = universe ? [universe] : ['flavor', 'fragrance'];
    for (const each of scopes) {
      for (const [stem, stemFamilies] of Object.entries(
        pack.ingredients[each] ?? {},
      )) {
        const cited = [...words].some(
          (word) =>
            word === stem ||
            (word.startsWith(stem) &&
              word.length - stem.length >= pack.compoundRest),
        );
        if (cited) for (const family of stemFamilies) families.add(family);
      }
    }
    if (families.size === 1) answers.profil = [...families][0];
  }
  return answers;
}
