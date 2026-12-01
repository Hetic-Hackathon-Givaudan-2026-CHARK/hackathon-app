// Lexique sensoriel (ADR 0019) : comment un mot du brief ou un champ de la
// fiche catalogue devient une position sur un axe du radar.
//
// Échelle : celle des curseurs de l'affinage (ADR 0016), à trois niveaux.
// Pôle bas 0, milieu 50, pôle haut 100 ; une position est la moyenne des
// indices trouvés. Seule exception : le pourcentage d'origine naturelle des
// parfums, déjà un nombre. Les textes sont comparés sans accents ni
// majuscules. Toute position du radar vient d'ici : aucune n'est codée en
// dur ailleurs.
import type { Universe } from './catalogue.js';

export const LOW = 0;
export const MID = 50;
export const HIGH = 100;

export type AxisKey = 'intensity' | 'naturalness' | 'warmth' | 'sweetness';

// Un indice : un motif (sur le texte sans accents) et la position qu'il donne
export type Cue = { pattern: RegExp; position: number };

export const normalize = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

// Un motif s'arrête souvent sur une racine (« vanill ») : on montre les
// mots entiers (« vanille »)
const LETTER = /[\p{L}'’-]/u;
function wholeWords(text: string, start: number, end: number): string {
  while (start > 0 && LETTER.test(text[start - 1])) start -= 1;
  while (end < text.length && LETTER.test(text[end])) end += 1;
  return text.slice(start, end).toLowerCase();
}

// Les mots trouvés, tels que le client les a écrits (accents compris)
export function findCues(
  text: string,
  cues: Cue[],
): { position: number; word: string }[] {
  const original = text.normalize('NFC');
  const plain = normalize(text);
  // Sans accents, la longueur ne change pas pour le français : on peut
  // relire le mot d'origine au même endroit
  const sameLength = plain.length === original.length;
  const found: { position: number; word: string }[] = [];
  for (const { pattern, position } of cues) {
    const flags = pattern.flags.includes('g')
      ? pattern.flags
      : `${pattern.flags}g`;
    for (const match of plain.matchAll(new RegExp(pattern.source, flags))) {
      const start = match.index ?? 0;
      found.push({
        position,
        word: sameLength
          ? wholeWords(original, start, start + match[0].length)
          : match[0],
      });
    }
  }
  return found;
}

// --- Le besoin : mots du brief ---

// Fraîcheur ↔ chaleur. En arômes, le pôle haut est « gourmand » (curseur
// « Frais / Gourmand ») ; en parfums, « chaud » (curseur « Frais / Chaud »).
const FRESH_WORDS: Cue[] = [
  {
    pattern: /\bfrais\b|\bfraiches?\b|fraicheur|rafraich|desalter/,
    position: LOW,
  },
  { pattern: /menthe|mentho/, position: LOW },
  {
    pattern:
      /citron|agrumes?\b|zeste|yuzu|bergamote|pamplemousse|mandarine|hesperid/,
    position: LOW,
  },
  { pattern: /acidul|petillant/, position: LOW },
  { pattern: /\bmarine?s?\b|aquatique|\biode/, position: LOW },
  { pattern: /\bpropre\b|\blinge\b/, position: LOW },
  { pattern: /\bverte?s?\b/, position: LOW },
];

const WARM_WORDS: Record<Universe, Cue[]> = {
  flavor: [
    { pattern: /gourmand/, position: HIGH },
    {
      pattern:
        /vanill|caramel|chocolat|cacao|biscuit|cookie|praline|noisette|amande|\bmiel\b|patisser|brioche|toffee|\bcafe\b|moka/,
      position: HIGH,
    },
    { pattern: /reconfort|cocon|enveloppant/, position: HIGH },
  ],
  fragrance: [
    { pattern: /\bchaude?s?\b|chaleur/, position: HIGH },
    {
      pattern: /boise|santal|cedre|vetiver|patchouli|\bcuir\b|encens|fume/,
      position: HIGH,
    },
    {
      pattern:
        /ambre|oriental|vanill|tonka|epice|cannelle|gourmand|caramel|praline/,
      position: HIGH,
    },
    { pattern: /reconfort|cocon|enveloppant/, position: HIGH },
  ],
};

// Douceur / gourmandise. En arômes, l'axe est la sucrosité perçue : seuls
// les mots sur le sucre comptent (« vanille » est une note, placée sur
// l'axe gourmand). En parfums, c'est la douceur de la senteur.
const SWEETNESS_WORDS: Record<Universe, Cue[]> = {
  flavor: [
    {
      pattern:
        /sans sucres?|zero sucre|0 ?% (de )?sucre|allegee?s? en sucre|faibles? en sucre|reduite? en sucre|sucre reduit|(peu|moins|pas trop) sucree?s?\b|\blight\b/,
      position: LOW,
    },
    {
      pattern: /(?<!sans |zero |peu |moins |trop |en |de )\bsucree?s?\b/,
      position: HIGH,
    },
  ],
  fragrance: [
    {
      pattern:
        /gourmand|vanill|caramel|praline|tonka|\bmiel\b|douceur|\bdoux\b|\bdouces?\b|poudre|cocon|\bsucree?s?\b/,
      position: HIGH,
    },
    { pattern: /pas (trop )?sec(he)?s?\b/, position: MID },
    {
      pattern: /(?<!pas |trop |sans )\bsec(he)?s?\b|\bamer|herbac|piquant/,
      position: LOW,
    },
  ],
};

const INTENSITY_WORDS: Cue[] = [
  {
    pattern:
      /\bintenses?\b|plus d.intensite|manque d.intensite|puissant|\bfortes?\b|prononcee?s?\b|(bien|tres|plus) marquee?s?\b|\bfranc(he)?s?\b|tenace|longue tenue|qui (dure|tient)|longtemps|se remarque|sillage|percutant/,
    position: HIGH,
  },
  {
    pattern:
      /\blegere?s?\b|subtil|\bdiscrete?s?\b|\bdelicate?s?\b|proche de la peau/,
    position: LOW,
  },
];

const NATURALNESS_WORDS: Cue[] = [
  {
    pattern:
      /\bnaturel(le)?s?\b|origine naturelle|\bbio\b|biologique|clean label|ecolo|ecolabel|sans (additifs?|conservateurs?|colorants?)|vrais? fruits?/,
    position: HIGH,
  },
  { pattern: /nature[- ]identique|synthetique|artificiel/, position: LOW },
];

export const BRIEF_CUES: Record<Universe, Record<AxisKey, Cue[]>> = {
  flavor: {
    intensity: INTENSITY_WORDS,
    naturalness: NATURALNESS_WORDS,
    warmth: [...FRESH_WORDS, ...WARM_WORDS.flavor],
    sweetness: SWEETNESS_WORDS.flavor,
  },
  fragrance: {
    intensity: INTENSITY_WORDS,
    naturalness: NATURALNESS_WORDS,
    warmth: [...FRESH_WORDS, ...WARM_WORDS.fragrance],
    sweetness: SWEETNESS_WORDS.fragrance,
  },
};

// Réponses de qualification qui disent quelque chose d'un axe. Seule « sans
// sucre ajouté » est sensorielle ; les allergènes sont un critère de
// compatibilité (ADR 0020), et la tenue ou la stabilité ne sont pas des
// sensations.
export const QUALIFICATION_CUES: Record<
  Universe,
  Record<string, { axis: AxisKey; position: number; word: string }>
> = {
  flavor: {
    no_sugar: {
      axis: 'sweetness',
      position: LOW,
      word: 'réponse « sans sucre ajouté »',
    },
  },
  fragrance: {},
};

// --- La référence : champs de la fiche ---

// Champ `intensity` du catalogue
export const INTENSITY_LEVELS: Record<string, number> = {
  faible: LOW,
  moyenne: MID,
  forte: HIGH,
};

// Champ `naturalness` des arômes : échelle ordinale, pas une mesure.
// « Nature-identique » : molécule de synthèse identique à la naturelle ;
// « naturel » : substances aromatisantes naturelles ; « 100 % naturel » :
// entièrement tiré de la source nommée. Les parfums donnent un pourcentage
// d'origine naturelle, lu tel quel.
export const FLAVOR_NATURALNESS: [RegExp, number][] = [
  [/^100 ?% naturel/, HIGH],
  [/nature[- ]identique/, LOW],
  [/^naturel/, MID],
];

export const NATURAL_PERCENT = /(\d+(?:[.,]\d+)?) ?% d.origine naturelle/;

// Famille du catalogue : pôle qu'elle donne sur les axes fraîcheur et
// douceur. Une famille sans pôle net (Fruité, Floral, Tropical…) ne vote
// pas : seules ses notes comptent.
export const FAMILY_POSITIONS: Record<
  string,
  Partial<Record<'warmth' | 'sweetness', number>>
> = {
  Frais: { warmth: LOW },
  Agrume: { warmth: LOW, sweetness: LOW },
  Hespéridé: { warmth: LOW, sweetness: LOW },
  Aquatique: { warmth: LOW },
  Propre: { warmth: LOW },
  Aromatique: { sweetness: LOW },
  Gourmand: { warmth: HIGH, sweetness: HIGH },
  Oriental: { warmth: HIGH, sweetness: HIGH },
  Boisé: { warmth: HIGH },
  Salé: { sweetness: LOW },
};

// Notes du profil : les mêmes mots que pour le brief, plus les notes sucrées
// des arômes (une fiche dit « caramel », pas « sucré »)
export const PROFILE_CUES: Record<
  Universe,
  Record<'warmth' | 'sweetness', Cue[]>
> = {
  flavor: {
    warmth: BRIEF_CUES.flavor.warmth,
    sweetness: [
      ...SWEETNESS_WORDS.flavor,
      { pattern: /caramel|\bmiel\b|praline|confiserie|toffee/, position: HIGH },
      { pattern: /zeste|amertume|\bsel\b|sale\b/, position: LOW },
    ],
  },
  fragrance: {
    warmth: BRIEF_CUES.fragrance.warmth,
    sweetness: BRIEF_CUES.fragrance.sweetness,
  },
};
