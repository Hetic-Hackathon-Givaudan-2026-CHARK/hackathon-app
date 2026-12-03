// Les questions de la conversation, tirées du pack de données Data (ADR 0030,
// #86) : `conversation` du pack, précompilée par l'équipe Data, en français
// (`nodes`), anglais et allemand (`translations`), avec les mêmes
// identifiants et les mêmes valeurs dans les trois langues.
//
// On part du produit fini (`entries[univers].by_application[produit]`) et on
// suit la réponse du client à chaque question (`option.next`) jusqu'à un
// résultat (`result`) ou une orientation expert (`expert`). Rien n'est
// stocké en plus : les réponses sont dans `qualification`, sous la clé de leur
// question, et l'API rejoue le chemin à chaque fois qu'elle en a besoin.
import type { Universe } from './catalogue.js';
import type { UnmetReason } from './compatibility.js';
import { type Lang, LANGS } from './i18n.js';
import { normalize } from './lexicon.js';
import { dataPack } from './pack.js';

// --- Le format du pack (docs/AGENT.md de l'équipe Data) ---

type PackOption = {
  value: string;
  label: string;
  count: number;
  expert: boolean;
  next: string;
};

type PackQuestion = {
  type: 'question';
  key: string;
  question: string;
  why: string;
  options: PackOption[];
};

type PackCheck = { criterion: string; label: string; detail: string };

type PackResult = {
  type: 'result';
  summary: string;
  recommendations: {
    product_id: string;
    checks: PackCheck[];
    warnings: string[];
    orderable: boolean;
  }[];
  // Le brief couvre-t-il les causes de retouche des échantillons ?
  qualification?: {
    qualified: boolean;
    open_risks?: { criterion: string; reworks: number }[];
    message?: string;
  };
  sample?: { advice?: string; policy?: string };
  complement?: {
    product_id: string;
    reference: string;
    name: string;
    explanation: string;
  };
};

type PackExpert = {
  type: 'expert';
  summary: string;
  message: string;
  unmet_reason: UnmetReason;
  // `without` : le critère auquel il faudrait renoncer
  alternatives: { product_id: string; text: string; without?: string }[];
};

type PackNode = PackQuestion | PackResult | PackExpert;

type PackConversation = {
  entries: Record<
    Universe,
    { application_question: string; by_application: Record<string, string> }
  >;
  nodes: Record<string, PackNode>;
  translations: Record<'en' | 'de', Record<string, PackNode>>;
};

// --- Ce que l'API renvoie (openapi.yaml, ConversationNode) ---

export type ConversationQuestion = {
  type: 'question';
  key: string;
  question: string;
  why: string;
  options: { value: string; label: string; count: number; expert: boolean }[];
};

export type ConversationCheck = PackCheck;

export type ConversationResult = {
  type: 'result';
  summary: string;
  recommendations: {
    productId: string;
    checks: ConversationCheck[];
    warnings: string[];
    orderable: boolean;
  }[];
  // #108 (C2) : « Brief qualifié » si le brief couvre les causes de retouche
  // observées sur les échantillons ; sinon, les critères restés ouverts
  qualification?: { qualified: boolean; message: string; openRisks: string[] };
  // Le conseil d'échantillon qui en découle
  sampleAdvice?: string;
  complement?: { productId: string; name: string; explanation: string };
};

export type ConversationExpert = {
  type: 'expert';
  summary: string;
  message: string;
  unmetReason: UnmetReason;
  alternatives: { productId: string; text: string; without?: string }[];
};

export type ConversationNode =
  ConversationQuestion | ConversationResult | ConversationExpert;

export type ConversationOutcome = ConversationResult | ConversationExpert;

// Une question déjà posée, avec la réponse du client. ADR 0033 : une réponse
// lue dans le brief (`fromBrief`) n'a pas été posée dans le chat.
export type ConversationStep = {
  key: string;
  question: string;
  why: string;
  value: string;
  answer: string;
  fromBrief?: boolean;
};

export type Replay = {
  steps: ConversationStep[];
  // La question à poser maintenant, ou l'issue de la conversation
  node: ConversationNode;
  // Clé d'une réponse que la question ne connaît pas
  invalid?: string;
};

// Les questions d'entrée (univers, produit fini) ne sont pas des réponses
// enregistrées : le projet a déjà son univers et son produit
const ENTRY_KEYS = new Set(['univers', 'application']);

function conversation(): PackConversation | null {
  const pack = dataPack();
  const value = pack?.conversation as PackConversation | undefined;
  return value?.entries && value.nodes ? value : null;
}

// Le texte d'une étape dans une langue : `nodes` en français, sinon la
// traduction de même identifiant (repli sur le français si elle manque)
function nodeIn(id: string, lang: Lang): PackNode | undefined {
  const pack = conversation();
  if (!pack) return undefined;
  return (lang !== 'fr' && pack.translations?.[lang]?.[id]) || pack.nodes[id];
}

function view(node: PackNode): ConversationNode {
  switch (node.type) {
    case 'question':
      return {
        type: 'question',
        key: node.key,
        question: node.question,
        why: node.why,
        options: node.options.map(({ value, label, count, expert }) => ({
          value,
          label,
          count,
          expert,
        })),
      };
    case 'result':
      return {
        type: 'result',
        summary: node.summary,
        recommendations: node.recommendations.map((item) => ({
          productId: item.product_id,
          checks: item.checks,
          warnings: item.warnings,
          orderable: item.orderable,
        })),
        ...(node.qualification && {
          qualification: {
            qualified: node.qualification.qualified,
            message: node.qualification.message ?? '',
            openRisks: (node.qualification.open_risks ?? []).map(
              ({ criterion }) => criterion,
            ),
          },
        }),
        ...(node.sample?.advice && { sampleAdvice: node.sample.advice }),
        ...(node.complement && {
          complement: {
            productId: node.complement.product_id,
            name: node.complement.name,
            explanation: node.complement.explanation,
          },
        }),
      };
    case 'expert':
      return {
        type: 'expert',
        summary: node.summary,
        message: node.message,
        unmetReason: node.unmet_reason,
        alternatives: node.alternatives.map(
          ({ product_id, text, without }) => ({
            productId: product_id,
            text,
            ...(without && { without }),
          }),
        ),
      };
  }
}

// L'entrée de la conversation pour un produit fini de l'application, ou
// undefined si le pack ne le connaît pas (produit libre).
// ADR 0034 : « Autre » ouvre la question « Quel est votre produit ? » du pack,
// dont les réponses sont les produits du catalogue hors des familles
// (`autre:chips`…). Un de ces produits, avec ou sans son préfixe, ouvre sa
// propre conversation.
function entryOf(universe: Universe, application?: string | null) {
  const pack = conversation();
  const entries = pack?.entries[universe];
  const name = application?.trim();
  if (!pack || !entries || !name) return undefined;
  if (normalize(name) === 'autre') {
    const first = pack.nodes[entries.application_question];
    return first?.type === 'question'
      ? first.options.find(({ value }) => value === 'autre')?.next
      : undefined;
  }
  const exact =
    entries.by_application[name] ?? entries.by_application[`autre:${name}`];
  if (exact) return exact;
  // Un produit tapé librement qui nomme l'un d'eux (« des chips ») : le nom
  // le plus long l'emporte (« boisson végétale » avant « boisson »)
  const words = ` ${normalize(name).replace(/[^a-z0-9]+/g, ' ')} `;
  const named = Object.keys(entries.by_application)
    .filter((key) => key.startsWith('autre:'))
    .map((key) => ({
      key,
      plain: normalize(key.slice('autre:'.length)).replace(/[^a-z0-9]+/g, ' '),
    }))
    .filter(({ plain }) => words.includes(` ${plain.trim()} `))
    .sort((a, b) => b.plain.length - a.plain.length)[0];
  return named && entries.by_application[named.key];
}

// Rejoue la conversation : null si le pack n'a pas de conversation pour ce
// produit. Le chemin suit les réponses en français ; les textes sont rendus
// dans la langue demandée.
// ADR 0033 : `prefilled`, les réponses lues dans le brief, sert quand le
// client n'a pas répondu lui-même. Une réponse lue qui n'est pas une option
// de la question est ignorée : la question est posée.
export function replay(
  universe: Universe,
  application: string | null | undefined,
  answers: Record<string, unknown> | null | undefined,
  lang: Lang = 'fr',
  prefilled: Record<string, string> = {},
): Replay | null {
  const pack = conversation();
  const entry = entryOf(universe, application);
  if (!pack || !entry) return null;
  let id: string = entry;
  const steps: ConversationStep[] = [];
  // Au plus 50 étapes : un pack mal formé ne fait pas boucler l'API
  for (let guard = 0; guard < 50; guard++) {
    const node: PackNode | undefined = pack.nodes[id];
    if (!node) return null;
    const shown = nodeIn(id, lang) ?? node;
    if (node.type !== 'question') return { steps, node: view(shown) };
    const given = answers?.[node.key];
    const guessed = given === undefined ? prefilled[node.key] : undefined;
    const answer = given ?? guessed;
    if (answer === undefined) return { steps, node: view(shown) };
    const index = node.options.findIndex((option) => option.value === answer);
    if (index === -1) {
      if (guessed !== undefined) return { steps, node: view(shown) };
      return { steps, node: view(shown), invalid: node.key };
    }
    const question = shown as PackQuestion;
    steps.push({
      key: node.key,
      question: question.question,
      why: question.why,
      value: node.options[index].value,
      answer: question.options[index]?.label ?? node.options[index].label,
      ...(guessed !== undefined && { fromBrief: true }),
    });
    id = node.options[index].next;
  }
  return null;
}

// L'issue de la conversation (résultat ou orientation expert), si elle est
// atteinte
export function outcomeOf(
  universe: Universe,
  application: string | null | undefined,
  answers: Record<string, unknown> | null | undefined,
  lang: Lang = 'fr',
): ConversationOutcome | undefined {
  const node = replay(universe, application, answers, lang)?.node;
  return node && node.type !== 'question' ? node : undefined;
}

// Une réponse lue dans le brief et retenue sur le chemin (ADR 0033), avec
// son libellé dans les trois langues
export type BriefAnswer = {
  key: string;
  value: string;
  answer: Record<Lang, string>;
};

// L'étape suivante dans les trois langues : un message du chat se retraduit
// quand le client change de langue (ADR 0025)
export function nextStep(
  universe: Universe,
  application: string | null | undefined,
  answers: Record<string, unknown>,
  prefilled: Record<string, string> = {},
): {
  node: Record<Lang, ConversationNode> | null;
  invalid?: string;
  fromBrief: BriefAnswer[];
} {
  const replays = LANGS.map(
    (lang) =>
      [lang, replay(universe, application, answers, lang, prefilled)] as const,
  );
  const [, first] = replays[0];
  if (!first) return { node: null, fromBrief: [] };
  if (first.invalid) {
    return { node: null, invalid: first.invalid, fromBrief: [] };
  }
  const fromBrief = first.steps.flatMap((step, index) =>
    step.fromBrief
      ? [
          {
            key: step.key,
            value: step.value,
            answer: Object.fromEntries(
              replays.map(([lang, result]) => [
                lang,
                result?.steps[index]?.answer ?? step.answer,
              ]),
            ) as Record<Lang, string>,
          },
        ]
      : [],
  );
  return {
    node: Object.fromEntries(
      replays.map(([lang, result]) => [
        lang,
        withoutBriefConflicts(result!.node, result!.steps, prefilled),
      ]),
    ) as Record<Lang, ConversationNode>,
    fromBrief,
  };
}

// Les codes de la fiche enrichie qui prouvent une contrainte (pack Data)
type PackCodes = {
  certification_codes?: string[];
  food_allergens_eu?: string[];
  fragrance_allergens_eu?: string[];
};

// Une référence tient-elle une contrainte du brief ? Seules la certification
// et les allergènes se vérifient sur les codes de la fiche ; une autre clé
// (procédé, marché…) ne fait rien écarter.
export function holdsConstraint(
  productId: string,
  key: string,
  value: string,
): boolean {
  const codes = dataPack()?.catalogue[productId] as PackCodes | undefined;
  if (!codes || value === 'peu_importe') return true;
  if (key === 'certification') {
    return codes.certification_codes?.includes(value) ?? true;
  }
  if (key === 'allergenes') {
    if (value === 'aucun_declare') {
      return (codes.fragrance_allergens_eu ?? []).length === 0;
    }
    return !(codes.food_allergens_eu ?? []).includes(value);
  }
  return true;
}

// ADR 0033 : une orientation expert peut arriver avant la question d'une
// contrainte que le brief pose déjà (« bio » dans « un yaourt bio sans
// lactose »). Ses alternatives qui ne tiennent pas cette contrainte ne sont
// pas proposées : le client l'a écrite.
export function withoutBriefConflicts(
  node: ConversationNode,
  steps: ConversationStep[],
  fromBrief: Record<string, string>,
): ConversationNode {
  if (node.type !== 'expert') return node;
  const reached = new Set(steps.map(({ key }) => key));
  const pending = Object.entries(fromBrief).filter(
    ([key]) => !reached.has(key),
  );
  if (pending.length === 0) return node;
  return {
    ...node,
    alternatives: node.alternatives.filter(({ productId, without }) =>
      pending.every(
        ([key, value]) =>
          key === without || holdsConstraint(productId, key, value),
      ),
    ),
  };
}

// ADR 0033 : à la relecture d'un projet, les réponses que son brief donnait
// déjà sont signalées, comme dans le chat. La question correspondante n'a pas
// été posée : une réponse du client à cette question serait une autre valeur.
export function markBriefSteps(
  steps: ConversationStep[],
  fromBrief: Record<string, string>,
): ConversationStep[] {
  return steps.map((step) =>
    fromBrief[step.key] === step.value ? { ...step, fromBrief: true } : step,
  );
}

// Les valeurs que le pack connaît pour chaque clé de question : seules
// celles-ci s'enregistrent dans `qualification`
let known: Map<string, Set<string>> | undefined;

export function packAnswerValues(): Map<string, Set<string>> {
  if (known) return known;
  known = new Map();
  for (const node of Object.values(conversation()?.nodes ?? {})) {
    if (node.type !== 'question' || ENTRY_KEYS.has(node.key)) continue;
    const values = known.get(node.key) ?? new Set<string>();
    for (const option of node.options) values.add(option.value);
    known.set(node.key, values);
  }
  return known;
}
