// Types et appels du contrat openapi.yaml. Le navigateur ne parle qu'à /api
// (ADR 0007) et n'envoie jamais d'identifiant de client : la session est dans
// un cookie HttpOnly posé par l'API (ADR 0011).
import { type Lang, lang, t } from './i18n';

export type Universe = 'fragrance' | 'flavor';

export type Status =
  | 'draft'
  | 'brief_validated'
  | 'sample_preparing'
  | 'shipped'
  | 'testing'
  | 'validated'
  | 'ordered'
  | 'expert_requested';

export type Client = { id: string; name: string; company: string };

export type Product = {
  id: string;
  reference: string;
  name: string;
  universe: Universe;
  family?: string;
  profile?: string;
  application?: string;
  badges?: string[];
  status?: 'approved' | 'restricted' | 'development';
  statusNote?: string;
  naturalness?: string;
  intensity?: string;
  allergens?: string;
  certifications?: string[];
  priceEurKg?: number;
  moqKg?: number;
  leadTimeDays?: number;
  markets?: string[];
};

// Compatibilité avec le besoin, à part du radar (ADR 0020)
export type CompatibilityCriterion = {
  key: 'universe' | 'application' | 'allergens' | 'certifications' | 'status';
  label: string;
  ok: boolean;
  detail: string;
};

export type Compatibility = {
  compatible: boolean;
  criteria: CompatibilityCriterion[];
};

export type UnmetReason =
  'no_match' | 'allergen' | 'certification' | 'application' | 'status';

export type ProjectCompatibility = {
  hasCompatibleReference: boolean;
  unmetReason?: UnmetReason;
};

export type Proposition = {
  product: Product;
  matchScore: number;
  summary: string;
  profileHighlight?: string;
  glossary?: { term: string; plain: string }[];
  reason: string;
  compatibility?: Compatibility;
  // ADR 0031 : preuves et alertes du résultat du pack Data
  proofs?: {
    checks: ConversationCheck[];
    warnings: string[];
    orderable: boolean;
  };
};

// ADR 0036 : trois curseurs de style et un cran par note du profil, de 1 à 5
export type Adjustments = {
  temperature?: number;
  sweetness?: number;
  naturalness?: number;
  notes?: Record<string, number>;
};

// Un curseur de style
export type StyleKey = 'temperature' | 'sweetness' | 'naturalness';

// Les réponses du client : premier marché, volume et lancement (ADR 0016),
// et celles des questions du pack Data, sous la clé de leur question
// (ADR 0030). La contrainte d'un projet plus ancien reste lue.
export type Qualification = {
  market?: string;
  volume?: string;
  launch?: string;
  constraint?: string;
  [packKey: string]: string | undefined;
};

// Une référence de la fenêtre « Catalogue Givaudan » (#94)
export type CatalogueItem = {
  id: string;
  reference: string;
  name: string;
  description: string;
  profile: string;
};

// Les questions du pack Data (ADR 0030) : une question, ou l'issue de la
// conversation (résultat ou orientation expert)
export type ConversationQuestion = {
  type: 'question';
  key: string;
  question: string;
  why: string;
  options: { value: string; label: string; count: number; expert: boolean }[];
};

export type ConversationCheck = {
  criterion: string;
  label: string;
  detail: string;
};

export type ConversationResult = {
  type: 'result';
  summary: string;
  recommendations: {
    productId: string;
    checks: ConversationCheck[];
    warnings: string[];
    orderable: boolean;
  }[];
  // #108 : le brief couvre-t-il les causes de retouche des échantillons ?
  qualification?: { qualified: boolean; message: string; openRisks: string[] };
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

// ADR 0033 : une réponse lue dans le brief (`fromBrief`) n'a pas été posée
export type ConversationStep = {
  key: string;
  question: string;
  why: string;
  value: string;
  answer: string;
  fromBrief?: boolean;
};

export type ProjectConversation = {
  steps: ConversationStep[];
  outcome?: ConversationResult | ConversationExpert;
};

// La réponse de POST /api/conversation : l'étape suivante dans les trois
// langues, et les réponses lues dans le brief qui ont servi (ADR 0033)
export type ConversationNext = {
  node: Record<Lang, ConversationNode> | null;
  fromBrief: { key: string; value: string; answer: Record<Lang, string> }[];
};

export type SampleOffer = {
  decision: 'free' | 'paid' | 'expert';
  reasons: string[];
};

// Une version d'échantillon (V1, V2…) et l'avis du client
export type SampleVersion = {
  version: number;
  orderedAt: string;
  request?: string;
  score?: number;
  comment?: string;
  decision?: 'validate' | 'modify';
  fee: number;
};

// Commande et devis (ADR 0017) : prix et dates calculés par l'API
export type Quote = {
  productId: string;
  quantityKg: number;
  unitPriceEurKg: number;
  discountPct: number;
  amountEur: number;
  moqKg: number;
  estimatedDelivery: string;
};

export type OrderStatus =
  | 'confirmed'
  | 'preparing'
  | 'producing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type Order = Quote & {
  id: string;
  product: { id: string; reference: string; name: string; universe: Universe };
  market: string;
  projectId?: string;
  status: OrderStatus;
  orderedAt: string;
  reorderable?: boolean;
};

export type ProjectSummary = {
  id: string;
  name: string;
  status: Status;
  updatedAt: string;
  universe?: Universe;
  productName?: string;
  version?: number;
};

// Radar et score sensoriels (ADR 0019), calculés par l'API
export type SensoryLevel = {
  value: number;
  position: number;
  contribution: number;
};

export type SensoryAxis = {
  key: 'intensity' | 'naturalness' | 'warmth' | 'sweetness';
  label: string;
  ends: [string, string];
  need: number;
  needExpressed: boolean;
  needCues: string[];
  reference: number;
  referenceCues: string[];
  custom: number;
  slider?: StyleKey;
  // ADR 0032 : le cran d'où part le curseur sans réglage enregistré
  start?: number;
  levels?: SensoryLevel[];
  weight: number;
  contribution: number;
  maxContribution: number;
};

// ADR 0036 : une note du profil, son cran et son poids relatif perçu (part
// de son cran dans la somme des crans), qui règle la taille de sa sphère
export type SensoryNote = { name: string; level: number; weight: number };

// ADR 0036 : le dosage conseillé (fourchette de la fiche, en %, et point de
// départ pour une intensité de 1 à 5)
export type Dosage = {
  min: number;
  max: number;
  unit: 'mL/L' | 'g/kg';
  context?: string;
  driver: 'intensity' | 'notes';
  points: number[];
  start: number;
};

export type Sensory = {
  score: number;
  axes: SensoryAxis[];
  notice: string;
  notes: SensoryNote[];
  dosage?: Dosage;
  mention?: string;
};

// D'où vient la recherche qui a classé les propositions : le service Data en
// direct, son cache quand il ne répond pas (ADR 0027), ou aucun des deux (le
// classement suit alors les mots du brief)
export type DataOrigin = 'live' | 'cache' | 'none';

export type Project = ProjectSummary & {
  brief: string;
  universe: Universe;
  propositions: Proposition[];
  selectedProductId?: string;
  adjustments?: Adjustments;
  qualification?: Qualification;
  sampleOffer?: SampleOffer;
  sampleTerms?: 'free' | 'paid';
  versions?: SampleVersion[];
  estimatedDelivery?: string;
  sensory?: Sensory;
  application?: string;
  // Seulement dans la réponse de la création ou de la relance des
  // propositions : le chat le précise
  dataSearch?: DataOrigin;
  compatibility?: ProjectCompatibility;
  recommendationConfirmedAt?: string;
  // #78 : date de la demande à un expert
  expertRequestedAt?: string;
  // ADR 0030 : les questions du pack déjà posées, et leur issue
  conversation?: ProjectConversation;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    // ADR 0025 : l'API rédige ses textes dans la langue de l'interface
    headers: {
      'Accept-Language': lang(),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.error ?? t('Erreur {status}', { status: response.status }),
    );
  }
  return data as T;
}
