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

export const SENSORY_NOTICE =
  "Indicateur d'aide à la décision, sans validation scientifique";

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
// Sans réglage, un curseur est au milieu (DEFAULT_ADJUSTMENTS du front)
const DEFAULT_LEVEL = 1;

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

const AXIS_TEXT: Record<
  AxisKey,
  { label: string; ends: Record<Universe, [string, string]> }
> = {
  intensity: {
    label: 'Intensité',
    ends: {
      flavor: ['Discrète', 'Prononcée'],
      fragrance: ['Discrète', 'Prononcée'],
    },
  },
  warmth: {
    label: 'Fraîcheur ↔ chaleur',
    ends: { flavor: ['Frais', 'Gourmand'], fragrance: ['Frais', 'Chaud'] },
  },
  sweetness: {
    label: 'Douceur / gourmandise',
    ends: {
      flavor: ['Discrète', 'Prononcée'],
      fragrance: ['Discrète', 'Prononcée'],
    },
  },
  naturalness: {
    label: 'Naturalité',
    ends: { flavor: ['Faible', 'Élevée'], fragrance: ['Faible', 'Élevée'] },
  },
};

export type SensoryInput = {
  universe: Universe;
  brief: string;
  qualification?: { constraint?: string } | null;
  // La fiche de la référence recommandée (champs du catalogue)
  product: {
    family?: string;
    profile?: string;
    intensity?: string;
    naturalness?: string;
  };
  adjustments?: Partial<Record<SliderKey, string>> | null;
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
  const answer =
    QUALIFICATION_CUES[input.universe][input.qualification?.constraint ?? ''];
  if (answer?.axis === axis) {
    found.push({ position: answer.position, word: answer.word });
  }
  if (found.length === 0) return undefined;
  return {
    position: mean(found.map((cue) => cue.position)),
    cues: [...new Set(found.map((cue) => cue.word))],
  };
}

// Position de la référence sur un axe : les champs de sa fiche
function referenceOf(
  axis: AxisKey,
  input: SensoryInput,
): { position: number; cues: string[] } {
  const { product, universe } = input;
  if (axis === 'intensity') {
    const level = INTENSITY_LEVELS[normalize(product.intensity ?? '')];
    return level === undefined
      ? { position: MID, cues: ['intensité non renseignée : milieu'] }
      : { position: level, cues: [`intensité : ${product.intensity}`] };
  }
  if (axis === 'naturalness') {
    const text = normalize(product.naturalness ?? '');
    const percent = NATURAL_PERCENT.exec(text);
    if (universe === 'fragrance' && percent) {
      const value = Number(percent[1].replace(',', '.'));
      return {
        position: Math.min(HIGH, Math.max(LOW, value)),
        cues: [`naturalité : ${product.naturalness}`],
      };
    }
    const level = FLAVOR_NATURALNESS.find(([pattern]) => pattern.test(text));
    return level
      ? { position: level[1], cues: [`naturalité : ${product.naturalness}`] }
      : { position: MID, cues: ['naturalité non renseignée : milieu'] };
  }
  // Fraîcheur et douceur : la famille, puis les notes du profil
  const votes: { position: number; word: string }[] = [];
  const family = FAMILY_POSITIONS[product.family ?? '']?.[axis];
  if (family !== undefined) {
    votes.push({ position: family, word: `famille : ${product.family}` });
  }
  for (const cue of findCues(
    product.profile ?? '',
    PROFILE_CUES[universe][axis],
  )) {
    votes.push({ position: cue.position, word: `note : ${cue.word}` });
  }
  if (votes.length === 0) {
    return { position: MID, cues: ['ni famille ni note marquée : milieu'] };
  }
  return {
    position: mean(votes.map((vote) => vote.position)),
    cues: [...new Set(votes.map((vote) => vote.word))],
  };
}

function levelIndex(slider: SliderKey, value: string | undefined): number {
  const index = SLIDER_LEVELS[slider].indexOf(value ?? '');
  return index === -1 ? DEFAULT_LEVEL : index;
}

export function sensoryProfile(input: SensoryInput): Sensory {
  const sliders = SLIDER_OF[input.universe];
  const placed = AXIS_ORDER.map((key) => {
    const reference = referenceOf(key, input);
    const need = needOf(key, input);
    const slider = sliders[key];
    return {
      key,
      reference,
      need: need ?? { position: reference.position, cues: [] },
      expressed: need !== undefined,
      slider,
      custom: slider
        ? LEVEL_POSITIONS[levelIndex(slider, input.adjustments?.[slider])]
        : reference.position,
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

  const axes: SensoryAxis[] = placed.map((axis, index) => ({
    key: axis.key,
    label: AXIS_TEXT[axis.key].label,
    ends: AXIS_TEXT[axis.key].ends[input.universe],
    need: round1(axis.need.position),
    needExpressed: axis.expressed,
    needCues: axis.need.cues,
    reference: round1(axis.reference.position),
    referenceCues: axis.reference.cues,
    custom: round1(axis.custom),
    ...(axis.slider && {
      slider: axis.slider,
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
    notice: SENSORY_NOTICE,
  };
}
