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
  alternatives: { product_id: string; text: string }[];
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
  complement?: { productId: string; name: string; explanation: string };
};

export type ConversationExpert = {
  type: 'expert';
  summary: string;
  message: string;
  unmetReason: UnmetReason;
  alternatives: { productId: string; text: string }[];
};

export type ConversationNode =
  ConversationQuestion | ConversationResult | ConversationExpert;

export type ConversationOutcome = ConversationResult | ConversationExpert;

// Une question déjà posée, avec la réponse du client
export type ConversationStep = {
  key: string;
  question: string;
  why: string;
  answer: string;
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
        alternatives: node.alternatives.map(({ product_id, text }) => ({
          productId: product_id,
          text,
        })),
      };
  }
}

// L'entrée de la conversation pour un produit fini de l'application, ou
// undefined si le pack ne le connaît pas (« Autre », produit libre)
function entryOf(universe: Universe, application?: string | null) {
  if (!application) return undefined;
  return conversation()?.entries[universe]?.by_application[application];
}

// Rejoue la conversation : null si le pack n'a pas de conversation pour ce
// produit. Le chemin suit les réponses en français ; les textes sont rendus
// dans la langue demandée.
export function replay(
  universe: Universe,
  application: string | null | undefined,
  answers: Record<string, unknown> | null | undefined,
  lang: Lang = 'fr',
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
    const answer = answers?.[node.key];
    if (answer === undefined) return { steps, node: view(shown) };
    const index = node.options.findIndex((option) => option.value === answer);
    if (index === -1) {
      return { steps, node: view(shown), invalid: node.key };
    }
    const question = shown as PackQuestion;
    steps.push({
      key: node.key,
      question: question.question,
      why: question.why,
      answer: question.options[index]?.label ?? node.options[index].label,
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

// L'étape suivante dans les trois langues : un message du chat se retraduit
// quand le client change de langue (ADR 0025)
export function nextStep(
  universe: Universe,
  application: string | null | undefined,
  answers: Record<string, unknown>,
): { node: Record<Lang, ConversationNode> | null; invalid?: string } {
  const replays = LANGS.map(
    (lang) => [lang, replay(universe, application, answers, lang)] as const,
  );
  const [, first] = replays[0];
  if (!first) return { node: null };
  if (first.invalid) return { node: null, invalid: first.invalid };
  return {
    node: Object.fromEntries(
      replays.map(([lang, result]) => [lang, result!.node]),
    ) as Record<Lang, ConversationNode>,
  };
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
