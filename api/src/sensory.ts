// Radar et score sensoriels (ADR 0019). Module pur : ni base, ni réseau, ni
// horloge. Mêmes entrées, même résultat.
//
// - Quatre axes sensoriels ; la compatibilité (allergènes, certifications,
//   application, statut) n'y entre jamais (ADR 0020).
// - Trois tracés : le besoin initial (brief et réponses), la référence
//   recommandée (sa fiche), le profil personnalisé (les curseurs).
// - Le score mesure la similarité pondérée entre le profil personnalisé et le
//   besoin initial. Il ne change pas l'ordre des références (ranking.ts).
import type { Universe } from './catalogue.js';
import type { Lang } from './i18n.js';
import { packProduct } from './pack.js';
import {
  type AxisKey,
  BRIEF_CUES,
  FAMILY_POSITIONS,
  findCues,
  FLAVOR_NATURALNESS,
  HIGH,
  INTENSITY_LEVELS,
  LOW,
  MID,
  NATURAL_PERCENT,
  normalize,
  PROFILE_CUES,
  QUALIFICATION_CUES,
} from './lexicon.js';

export type { AxisKey } from './lexicon.js';

// --- Les poids : hypothèses de départ, à étalonner sur les tests
// sensoriels de Givaudan. Ils ne vivent qu'ici. ---

// Importance de chaque axe, à égalité faute de données
export const AXIS_WEIGHTS: Record<AxisKey, number> = {
  intensity: 1,
  naturalness: 1,
  warmth: 1,
  sweetness: 1,
};
// Un axe dont le client a parlé compte plein…
export const EXPRESSED_WEIGHT = 1;
// …un axe dont il n'a rien dit (aligné sur la référence) compte moitié moins
export const INFERRED_WEIGHT = 0.5;

// L'avertissement du radar, dans chaque langue (ADR 0025)
const NOTICES: Record<Lang, string> = {
  fr: "Indicateur d'aide à la décision, sans validation scientifique",
  en: 'Decision-support indicator, not scientifically validated',
  de: 'Entscheidungshilfe, nicht wissenschaftlich validiert',
};

export const SENSORY_NOTICE = NOTICES.fr;

// Ordre des axes sur le radar, dans le sens des aiguilles d'une montre
export const AXIS_ORDER: AxisKey[] = [
  'intensity',
  'warmth',
  'sweetness',
  'naturalness',
];

export type SliderKey = 'temperature' | 'sweetness' | 'naturalness';

// ADR 0036 (#106) : cinq crans par curseur, de 1 à 5, sur l'échelle 0 / 25 /
// 50 / 75 / 100 du radar. Les mêmes pour les notes du profil.
export const SLIDER_LEVELS = [1, 2, 3, 4, 5] as const;
const LEVEL_POSITIONS = [LOW, 25, MID, 75, HIGH];
const MIDDLE_LEVEL = 2;
// Une note part du milieu : « comme dans la référence »
export const NOTE_START = 3;

// Les réglages enregistrés avant l'ADR 0036, sur trois niveaux, se lisent sur
// les crans 1, 3 et 5
export const LEGACY_LEVELS: Record<SliderKey, Record<string, number>> = {
  temperature: { fresh: 1, balanced: 3, warm: 5 },
  sweetness: { discreet: 1, moderate: 3, pronounced: 5 },
  naturalness: { none: 1, moderate: 3, high: 5 },
};

// ADR 0032 : sans réglage enregistré, un curseur part du cran le plus proche
// de la position de la référence sur son axe ; à égalité, du plus proche du
// milieu. Renvoie l'indice du cran (0 à 4).
export function startLevel(position: number): number {
  const gaps = LEVEL_POSITIONS.map((level) => Math.abs(level - position));
  const nearest = Math.min(...gaps);
  return gaps
    .map((gap, index) => (gap === nearest ? index : -1))
    .filter((index) => index !== -1)
    .sort((a, b) => Math.abs(a - MIDDLE_LEVEL) - Math.abs(b - MIDDLE_LEVEL))[0];
}

// Un cran enregistré (1 à 5, ou un ancien niveau), en indice de 0 à 4
export function levelIndexOf(
  slider: SliderKey,
  value: unknown,
): number | undefined {
  const level =
    typeof value === 'string' ? LEGACY_LEVELS[slider][value] : value;
  return typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= SLIDER_LEVELS.length
    ? level - 1
    : undefined;
}

// Le curseur qui règle chaque axe. En parfums, la clé `sweetness` s'affiche
// « Intensité » (ADR 0018) : elle règle l'axe intensité, et la douceur vient
// de la fiche. En arômes, aucun curseur ne règle l'intensité.
export const SLIDER_OF: Record<
  Universe,
  Partial<Record<AxisKey, SliderKey>>
> = {
  flavor: {
    warmth: 'temperature',
    sweetness: 'sweetness',
    naturalness: 'naturalness',
  },
  fragrance: {
    warmth: 'temperature',
    intensity: 'sweetness',
    naturalness: 'naturalness',
  },
};

type AxisText = Record<
  AxisKey,
  { label: string; ends: Record<Universe, [string, string]> }
>;

const both = (
  low: string,
  high: string,
): Record<Universe, [string, string]> => ({
  flavor: [low, high],
  fragrance: [low, high],
});

const AXIS_TEXT: Record<Lang, AxisText> = {
  fr: {
    intensity: { label: 'Intensité', ends: both('Discrète', 'Prononcée') },
    warmth: {
      label: 'Fraîcheur ↔ chaleur',
      ends: { flavor: ['Frais', 'Gourmand'], fragrance: ['Frais', 'Chaud'] },
    },
    sweetness: {
      label: 'Douceur / gourmandise',
      ends: both('Discrète', 'Prononcée'),
    },
    naturalness: { label: 'Naturalité', ends: both('Faible', 'Élevée') },
  },
  en: {
    intensity: { label: 'Intensity', ends: both('Subtle', 'Pronounced') },
    warmth: {
      label: 'Freshness ↔ warmth',
      ends: { flavor: ['Fresh', 'Indulgent'], fragrance: ['Fresh', 'Warm'] },
    },
    sweetness: {
      label: 'Sweetness / indulgence',
      ends: both('Subtle', 'Pronounced'),
    },
    naturalness: { label: 'Naturalness', ends: both('Low', 'High') },
  },
  de: {
    intensity: { label: 'Intensität', ends: both('Dezent', 'Ausgeprägt') },
    warmth: {
      label: 'Frische ↔ Wärme',
      ends: { flavor: ['Frisch', 'Genussvoll'], fragrance: ['Frisch', 'Warm'] },
    },
    sweetness: {
      label: 'Süße / Genuss',
      ends: both('Dezent', 'Ausgeprägt'),
    },
    naturalness: { label: 'Natürlichkeit', ends: both('Niedrig', 'Hoch') },
  },
};

// Ce qui place la référence ou le besoin sur un axe, dit au client. Les
// valeurs de la fiche (famille, notes, naturalité) restent en français.
const CUES: Record<
  Lang,
  {
    intensity: (value: string) => string;
    noIntensity: string;
    naturalness: (value: string) => string;
    noNaturalness: string;
    family: (value: string) => string;
    note: (value: string) => string;
    neither: string;
    // ADR 0031 : la position mesurée par l'équipe Data
    measured: string;
    answers: Record<string, string>;
  }
> = {
  fr: {
    intensity: (value) => `intensité : ${value}`,
    noIntensity: 'intensité non renseignée : milieu',
    naturalness: (value) => `naturalité : ${value}`,
    noNaturalness: 'naturalité non renseignée : milieu',
    family: (value) => `famille : ${value}`,
    note: (value) => `note : ${value}`,
    neither: 'ni famille ni note marquée : milieu',
    measured: 'profil sensoriel mesuré par l’équipe Data',
    answers: {},
  },
  en: {
    intensity: (value) => `intensity: ${value}`,
    noIntensity: 'intensity not specified: middle',
    naturalness: (value) => `naturalness: ${value}`,
    noNaturalness: 'naturalness not specified: middle',
    family: (value) => `family: ${value}`,
    note: (value) => `note: ${value}`,
    neither: 'no marked family or note: middle',
    measured: 'sensory profile measured by the Data team',
    answers: { no_sugar: 'answer “no added sugar”' },
  },
  de: {
    intensity: (value) => `Intensität: ${value}`,
    noIntensity: 'Intensität nicht angegeben: Mitte',
    naturalness: (value) => `Natürlichkeit: ${value}`,
    noNaturalness: 'Natürlichkeit nicht angegeben: Mitte',
    family: (value) => `Familie: ${value}`,
    note: (value) => `Note: ${value}`,
    neither: 'weder Familie noch ausgeprägte Note: Mitte',
    measured: 'vom Data-Team gemessenes Sensorikprofil',
    answers: { no_sugar: 'Antwort „ohne Zuckerzusatz“' },
  },
};

export type SensoryInput = {
  universe: Universe;
  brief: string;
  qualification?: { constraint?: string } | null;
  // La fiche de la référence recommandée (champs du catalogue)
  product: {
    // ADR 0031 : pour lire ses positions mesurées dans le pack
    id?: string;
    family?: string;
    profile?: string;
    intensity?: string;
    naturalness?: string;
    // ADR 0036 : la fourchette de dosage de la fiche (« 0,10 à 0,20 % »)
    dosage?: string;
  };
  adjustments?:
    | (Partial<Record<SliderKey, string | number>> & {
        notes?: Record<string, number>;
      })
    | null;
  // ADR 0036 : le produit fini, pour l'unité du dosage (mL/L pour une
  // boisson, g/kg sinon)
  application?: string | null;
  // ADR 0025 : langue des libellés et des indices, le français par défaut
  lang?: Lang;
};

export type SensoryLevel = {
  value: number;
  position: number;
  contribution: number;
};

export type SensoryAxis = {
  key: AxisKey;
  label: string;
  ends: [string, string];
  need: number;
  needExpressed: boolean;
  needCues: string[];
  reference: number;
  referenceCues: string[];
  custom: number;
  slider?: SliderKey;
  // ADR 0032 : le cran d'où part le curseur sans réglage enregistré
  start?: number;
  levels?: SensoryLevel[];
  weight: number;
  contribution: number;
  maxContribution: number;
};

// ADR 0036 : une note du profil de la référence, son cran (1 à 5, 3 au
// départ) et son poids relatif perçu : la part de son cran dans la somme des
// crans. C'est un ressenti réglé par le client, pas une part de la formule.
export type SensoryNote = { name: string; level: number; weight: number };

// ADR 0036 : le dosage conseillé. La fourchette vient de la fiche ; le point
// de départ s'y déplace avec l'intensité demandée (hypothèse à étalonner).
export type Dosage = {
  // % massique, bornes de la fiche
  min: number;
  max: number;
  // mL/L pour une boisson (densité prise à 1), g/kg sinon : % × 10
  unit: 'mL/L' | 'g/kg';
  // Précision de la fiche (« en parfum fin »), dans la langue du client
  context?: string;
  // Ce qui règle l'intensité : le curseur Intensité (parfums) ou la moyenne
  // des crans des notes (arômes)
  driver: 'intensity' | 'notes';
  // Le point de départ (%) pour une intensité de 1 à 5
  points: number[];
  // Le point de départ (%) pour les réglages enregistrés
  start: number;
};

export type Sensory = {
  score: number;
  axes: SensoryAxis[];
  notice: string;
  notes: SensoryNote[];
  dosage?: Dosage;
  // ADR 0036 : la mention réglementaire déduite de la fiche (arômes)
  mention?: string;
};

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

// Position du besoin sur un axe : les mots du brief, puis les réponses
function needOf(
  axis: AxisKey,
  input: SensoryInput,
): { position: number; cues: string[] } | undefined {
  const found = findCues(input.brief, BRIEF_CUES[input.universe][axis]);
  const constraint = input.qualification?.constraint ?? '';
  const answer = QUALIFICATION_CUES[input.universe][constraint];
  if (answer?.axis === axis) {
    const word = CUES[input.lang ?? 'fr'].answers[constraint] ?? answer.word;
    found.push({ position: answer.position, word });
  }
  if (found.length === 0) return undefined;
  return {
    position: mean(found.map((cue) => cue.position)),
    cues: [...new Set(found.map((cue) => cue.word))],
  };
}

// Position de la référence sur un axe. ADR 0031 : la position mesurée par
// l'équipe Data (pack de données) quand elle existe ; sinon, celle que les
// champs de la fiche donnent (ADR 0019). L'intensité et la naturalité gardent
// leur indice tiré de la fiche ; la fraîcheur et la douceur citent la mesure.
function referenceOf(
  axis: AxisKey,
  input: SensoryInput,
): { position: number; cues: string[] } {
  const deduced = deducedReference(axis, input);
  const measured = input.product.id
    ? packProduct(input.product.id)?.radar?.[axis]
    : undefined;
  if (typeof measured !== 'number') return deduced;
  return {
    position: Math.min(HIGH, Math.max(LOW, measured)),
    cues:
      axis === 'warmth' || axis === 'sweetness'
        ? [CUES[input.lang ?? 'fr'].measured]
        : deduced.cues,
  };
}

// Position déduite des champs de la fiche (ADR 0019)
function deducedReference(
  axis: AxisKey,
  input: SensoryInput,
): { position: number; cues: string[] } {
  const { product, universe } = input;
  const cue = CUES[input.lang ?? 'fr'];
  if (axis === 'intensity') {
    const level = INTENSITY_LEVELS[normalize(product.intensity ?? '')];
    return level === undefined
      ? { position: MID, cues: [cue.noIntensity] }
      : { position: level, cues: [cue.intensity(product.intensity ?? '')] };
  }
  if (axis === 'naturalness') {
    const text = normalize(product.naturalness ?? '');
    const percent = NATURAL_PERCENT.exec(text);
    if (universe === 'fragrance' && percent) {
      const value = Number(percent[1].replace(',', '.'));
      return {
        position: Math.min(HIGH, Math.max(LOW, value)),
        cues: [cue.naturalness(product.naturalness ?? '')],
      };
    }
    const level = FLAVOR_NATURALNESS.find(([pattern]) => pattern.test(text));
    return level
      ? {
          position: level[1],
          cues: [cue.naturalness(product.naturalness ?? '')],
        }
      : { position: MID, cues: [cue.noNaturalness] };
  }
  // Fraîcheur et douceur : la famille, puis les notes du profil
  const votes: { position: number; word: string }[] = [];
  const family = FAMILY_POSITIONS[product.family ?? '']?.[axis];
  if (family !== undefined) {
    votes.push({ position: family, word: cue.family(product.family ?? '') });
  }
  for (const found of findCues(
    product.profile ?? '',
    PROFILE_CUES[universe][axis],
  )) {
    votes.push({ position: found.position, word: cue.note(found.word) });
  }
  if (votes.length === 0) {
    return { position: MID, cues: [cue.neither] };
  }
  return {
    position: mean(votes.map((vote) => vote.position)),
    cues: [...new Set(votes.map((vote) => vote.word))],
  };
}

// --- ADR 0036 : notes, dosage et mention ---

// Les notes du profil, comme la scène : les quatre premières
export const profileNotes = (profile = ''): string[] =>
  profile
    .split(',')
    .map((note) => note.trim())
    .filter(Boolean)
    .slice(0, 4);

const round3 = (value: number) => Math.round(value * 1000) / 1000;

function notesOf(input: SensoryInput): SensoryNote[] {
  const names = profileNotes(input.product.profile);
  const saved = input.adjustments?.notes ?? {};
  const levels = names.map((name) => {
    const level = saved[name];
    return Number.isInteger(level) && level >= 1 && level <= 5
      ? level
      : NOTE_START;
  });
  const total = levels.reduce((sum, level) => sum + level, 0);
  return names.map((name, index) => ({
    name,
    level: levels[index],
    weight: round3(levels[index] / total),
  }));
}

// « 0,10 à 0,20 % » ou « 10 à 15 % en parfum fin » : les bornes en %, et ce
// qui suit le signe %
function parseDosage(
  text: string | undefined,
): { min: number; max: number; context?: string } | undefined {
  const match =
    /(\d+(?:[.,]\d+)?)\s*(?:à|to|bis|-|–)\s*(\d+(?:[.,]\d+)?)\s*%\s*(.*)$/.exec(
      text ?? '',
    );
  if (!match) return undefined;
  const [min, max] = [match[1], match[2]].map((value) =>
    Number(value.replace(',', '.')),
  );
  if (!(min > 0) || !(max >= min)) return undefined;
  const context = match[3].trim();
  return { min, max, ...(context && { context }) };
}

// Une boisson se dose en mL/L, le reste en g/kg (#106)
const LIQUID =
  /boisson|drink|shake|smoothie|latte|cafe|soda|limonade|kombucha|sirop|getrank|\beau\b|the glace/;

function dosageOf(input: SensoryInput) {
  const range = parseDosage(input.product.dosage);
  if (!range) return undefined;
  const lang = input.lang ?? 'fr';
  // La précision de la fiche dans la langue du client (pack Data)
  const translated =
    lang === 'fr'
      ? undefined
      : parseDosage(
          (input.product.id
            ? packProduct(input.product.id)?.translations?.[lang]
            : undefined
          )?.dosage,
        );
  const context = translated ? translated.context : range.context;
  const unit =
    input.universe === 'flavor' &&
    LIQUID.test(normalize(input.application ?? ''))
      ? 'mL/L'
      : 'g/kg';
  const points = SLIDER_LEVELS.map((level) =>
    round3(range.min + ((range.max - range.min) * (level - 1)) / 4),
  );
  return { ...range, context, unit, points } as const;
}

// Le point de départ pour une intensité de 1 à 5, entre deux crans au besoin
export function dosageAt(points: number[], intensity: number): number {
  const at = Math.min(points.length - 1, Math.max(0, intensity - 1));
  const low = Math.floor(at);
  const high = Math.min(points.length - 1, low + 1);
  return round3(points[low] + (points[high] - points[low]) * (at - low));
}

const MENTIONS: Record<Lang, { natural: string; plain: string }> = {
  fr: { natural: 'Arôme naturel', plain: 'Arôme' },
  en: { natural: 'Natural flavouring', plain: 'Flavouring' },
  de: { natural: 'Natürliches Aroma', plain: 'Aroma' },
};

// La mention d'étiquetage déduite de la naturalité de la fiche (règlement
// (CE) n° 1334/2008) : « naturel » et « 100 % naturel » donnent « Arôme
// naturel », « nature-identique » donne « Arôme ». Indicative : le service
// réglementaire de Givaudan la confirme.
function mentionOf(input: SensoryInput): string | undefined {
  if (input.universe !== 'flavor') return undefined;
  const text = normalize(input.product.naturalness ?? '');
  if (!text) return undefined;
  const words = MENTIONS[input.lang ?? 'fr'];
  if (/identique/.test(text)) return words.plain;
  return /naturel/.test(text) ? words.natural : undefined;
}

export function sensoryProfile(input: SensoryInput): Sensory {
  const sliders = SLIDER_OF[input.universe];
  const placed = AXIS_ORDER.map((key) => {
    const reference = referenceOf(key, input);
    const need = needOf(key, input);
    const slider = sliders[key];
    const start = startLevel(reference.position);
    const level = slider
      ? (levelIndexOf(slider, input.adjustments?.[slider]) ?? start)
      : undefined;
    return {
      key,
      reference,
      need: need ?? { position: reference.position, cues: [] },
      expressed: need !== undefined,
      slider,
      start,
      custom: level === undefined ? reference.position : LEVEL_POSITIONS[level],
    };
  });

  const weights = placed.map(
    ({ key, expressed }) =>
      AXIS_WEIGHTS[key] * (expressed ? EXPRESSED_WEIGHT : INFERRED_WEIGHT),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  // Points d'un axe pour une position du profil : sa part du score, moins
  // l'écart au besoin
  const points = (index: number, position: number) =>
    round1(
      ((100 * weights[index]) / total) *
        (1 - Math.abs(position - placed[index].need.position) / 100),
    );

  const text = AXIS_TEXT[input.lang ?? 'fr'];
  const axes: SensoryAxis[] = placed.map((axis, index) => ({
    key: axis.key,
    label: text[axis.key].label,
    ends: text[axis.key].ends[input.universe],
    need: round1(axis.need.position),
    needExpressed: axis.expressed,
    needCues: axis.need.cues,
    reference: round1(axis.reference.position),
    referenceCues: axis.reference.cues,
    custom: round1(axis.custom),
    ...(axis.slider && {
      slider: axis.slider,
      start: SLIDER_LEVELS[axis.start],
      levels: SLIDER_LEVELS.map((value, level) => ({
        value,
        position: LEVEL_POSITIONS[level],
        contribution: points(index, LEVEL_POSITIONS[level]),
      })),
    }),
    weight: Math.round((weights[index] / total) * 1000) / 1000,
    contribution: points(index, axis.custom),
    maxContribution: round1((100 * weights[index]) / total),
  }));

  // ADR 0036 : les notes et le dosage. L'intensité qui règle le dosage :
  // le curseur Intensité en parfums, la moyenne des crans des notes en arômes
  const notes = notesOf(input);
  const dosage = dosageOf(input);
  const driver = input.universe === 'fragrance' ? 'intensity' : 'notes';
  const intensitySlider = placed.find((axis) => axis.key === 'intensity');
  const intensity =
    driver === 'intensity'
      ? intensitySlider?.slider
        ? (levelIndexOf(
            intensitySlider.slider,
            input.adjustments?.[intensitySlider.slider],
          ) ?? intensitySlider.start) + 1
        : NOTE_START
      : notes.length > 0
        ? notes.reduce((sum, note) => sum + note.level, 0) / notes.length
        : NOTE_START;
  const mention = mentionOf(input);

  // Le score est la somme des contributions affichées, arrondie : le
  // navigateur retrouve la même valeur en additionnant celles des niveaux
  return {
    score: Math.round(axes.reduce((sum, axis) => sum + axis.contribution, 0)),
    axes,
    notice: NOTICES[input.lang ?? 'fr'],
    notes,
    ...(dosage && {
      dosage: {
        ...dosage,
        driver,
        start: dosageAt(dosage.points, intensity),
      },
    }),
    ...(mention && { mention }),
  };
}
