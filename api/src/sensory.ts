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

// Les niveaux des curseurs (schéma Adjustments), du pôle bas au pôle haut
export const SLIDER_LEVELS: Record<SliderKey, readonly string[]> = {
  temperature: ['fresh', 'balanced', 'warm'],
  sweetness: ['discreet', 'moderate', 'pronounced'],
  naturalness: ['none', 'moderate', 'high'],
};
const LEVEL_POSITIONS = [LOW, MID, HIGH];
const MIDDLE_LEVEL = 1;

// ADR 0032 : sans réglage enregistré, un curseur part du niveau le plus
// proche de la position de la référence sur son axe ; à égalité, du milieu
export function startLevel(position: number): number {
  const gaps = LEVEL_POSITIONS.map((level) => Math.abs(level - position));
  const nearest = Math.min(...gaps);
  return gaps[MIDDLE_LEVEL] === nearest ? MIDDLE_LEVEL : gaps.indexOf(nearest);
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
  };
  adjustments?: Partial<Record<SliderKey, string>> | null;
  // ADR 0025 : langue des libellés et des indices, le français par défaut
  lang?: Lang;
};

export type SensoryLevel = {
  value: string;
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
  // ADR 0032 : le niveau d'où part le curseur sans réglage enregistré
  start?: string;
  levels?: SensoryLevel[];
  weight: number;
  contribution: number;
  maxContribution: number;
};

export type Sensory = { score: number; axes: SensoryAxis[]; notice: string };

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

// Le niveau enregistré d'un curseur, ou undefined sans réglage
function savedLevel(
  slider: SliderKey,
  value: string | undefined,
): number | undefined {
  const index = SLIDER_LEVELS[slider].indexOf(value ?? '');
  return index === -1 ? undefined : index;
}

export function sensoryProfile(input: SensoryInput): Sensory {
  const sliders = SLIDER_OF[input.universe];
  const placed = AXIS_ORDER.map((key) => {
    const reference = referenceOf(key, input);
    const need = needOf(key, input);
    const slider = sliders[key];
    const start = startLevel(reference.position);
    const level = slider
      ? (savedLevel(slider, input.adjustments?.[slider]) ?? start)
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
      start: SLIDER_LEVELS[axis.slider][axis.start],
      levels: SLIDER_LEVELS[axis.slider].map((value, level) => ({
        value,
        position: LEVEL_POSITIONS[level],
        contribution: points(index, LEVEL_POSITIONS[level]),
      })),
    }),
    weight: Math.round((weights[index] / total) * 1000) / 1000,
    contribution: points(index, axis.custom),
    maxContribution: round1((100 * weights[index]) / total),
  }));

  // Le score est la somme des contributions affichées, arrondie : le
  // navigateur retrouve la même valeur en additionnant celles des niveaux
  return {
    score: Math.round(axes.reduce((sum, axis) => sum + axis.contribution, 0)),
    axes,
    notice: NOTICES[input.lang ?? 'fr'],
  };
}
