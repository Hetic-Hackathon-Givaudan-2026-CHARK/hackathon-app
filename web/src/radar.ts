// Radar et score sensoriels de l'affinage (ADR 0019). L'API calcule tout
// (api/src/sensory.ts) ; ce module dessine, et suit les curseurs sans
// attendre le réseau en additionnant les contributions des niveaux qu'elle a
// renvoyés. Aucune formule ici. SVG écrit à la main, sans bibliothèque.
import type { Adjustments, Sensory, SensoryAxis } from './api';
import { locale, t } from './i18n';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Rayon du radar pour la position 100 (unités du viewBox)
const RADIUS = 96;
const RINGS = [25, 50, 75, 100];

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(
    ...children.filter((child): child is Node | string => Boolean(child)),
  );
  return element;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  ...children: (Node | string)[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  element.append(...children);
  return element;
}

// Les nombres dans la langue choisie (ADR 0025)
const points = (value: number) =>
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value);

// Le profil personnalisé pour des réglages donnés : la position et la
// contribution du cran choisi, renvoyées par l'API pour chaque curseur ; sans
// réglage, le cran de départ (ADR 0032)
export function tuned(sensory: Sensory, adjustments: Adjustments) {
  const axes = sensory.axes.map((axis) => {
    const level =
      axis.slider && axis.levels
        ? (axis.levels.find(
            (item) => item.value === adjustments[axis.slider!],
          ) ??
          axis.levels.find((item) => item.value === axis.start) ??
          axis.levels[Math.floor(axis.levels.length / 2)])
        : undefined;
    return {
      axis,
      custom: level?.position ?? axis.custom,
      contribution: level?.contribution ?? axis.contribution,
    };
  });
  // Même somme, dans le même ordre, que l'API : même score
  const score = Math.round(
    axes.reduce((sum, item) => sum + item.contribution, 0),
  );
  return { axes, score };
}

// ADR 0036 : le point de départ du dosage pour les réglages en cours. L'API
// donne le point de chaque cran d'intensité ; entre deux crans (moyenne des
// notes), on prend le point entre les deux.
export function dosageStart(
  sensory: Sensory,
  adjustments: Adjustments,
): number | undefined {
  const dosage = sensory.dosage;
  if (!dosage) return undefined;
  let intensity = 3;
  if (dosage.driver === 'intensity') {
    const axis = sensory.axes.find((item) => item.key === 'intensity');
    intensity =
      (axis?.slider ? adjustments[axis.slider] : undefined) ?? axis?.start ?? 3;
  } else if (sensory.notes.length > 0) {
    const levels = sensory.notes.map(
      (note) => adjustments.notes?.[note.name] ?? note.level,
    );
    intensity = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  }
  const at = Math.min(4, Math.max(0, intensity - 1));
  const low = Math.floor(at);
  const high = Math.min(4, low + 1);
  const value =
    dosage.points[low] +
    (dosage.points[high] - dosage.points[low]) * (at - low);
  return Math.round(value * 1000) / 1000;
}

// Un taux en %, dans la langue choisie : « 0,25 % », « 0.25% »
export const percent = (value: number) =>
  new Intl.NumberFormat(locale(), {
    style: 'percent',
    minimumFractionDigits: value < 1 ? 2 : 0,
    maximumFractionDigits: 3,
  }).format(value / 100);

// La même dose par kilo ou par litre : % × 10
export const perUnit = (value: number) =>
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(
    value * 10,
  );

function corner(index: number, count: number, position: number) {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
  const radius = (RADIUS * position) / 100;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

const outline = (positions: number[]) =>
  positions
    .map((position, index) =>
      corner(index, positions.length, position)
        .map((value) => value.toFixed(1))
        .join(','),
    )
    .join(' ');

// Le nom court écrit au bout de chaque branche : le pôle haut (le centre du
// radar est le pôle bas : « Frais » pour l'axe fraîcheur ↔ chaleur)
function tip(axis: SensoryAxis): string {
  switch (axis.key) {
    case 'warmth':
      return axis.ends[1];
    case 'sweetness':
      return t('Douceur');
    default:
      return axis.label;
  }
}

export type SensoryPanel = {
  element: HTMLElement;
  // Redessine pour de nouveaux réglages, ou un nouveau calcul de l'API
  update: (sensory: Sensory, adjustments: Adjustments) => void;
};

export function sensoryPanel(
  sensory: Sensory,
  adjustments: Adjustments,
  referenceName: string,
): SensoryPanel {
  const count = sensory.axes.length;
  const grid = svg(
    'g',
    { class: 'radar-grid' },
    ...RINGS.map((ring) =>
      svg('polygon', { points: outline(sensory.axes.map(() => ring)) }),
    ),
    ...sensory.axes.map((_, index) => {
      const [x, y] = corner(index, count, 100);
      return svg('line', { x1: 0, y1: 0, x2: x.toFixed(1), y2: y.toFixed(1) });
    }),
  );
  const labels = svg('g', { class: 'radar-labels' });
  const reference = svg('polygon', { class: 'trace trace-reference' });
  const custom = svg('polygon', { class: 'trace trace-custom' });
  const need = svg('polygon', { class: 'trace trace-need' });
  const dots = svg('g', { class: 'radar-dots' });
  const chart = svg(
    'svg',
    {
      class: 'radar',
      viewBox: '-185 -128 370 262',
      role: 'img',
    },
    grid,
    reference,
    custom,
    need,
    dots,
    labels,
  );

  const legend = el(
    'ul',
    'radar-legend',
    el('li', '', el('span', 'key key-need'), t('Votre besoin initial')),
    el(
      'li',
      '',
      el('span', 'key key-reference'),
      t('Référence : {name}', { name: referenceName }),
    ),
    el('li', '', el('span', 'key key-custom'), t('Votre profil personnalisé')),
  );

  const scoreValue = el('strong', 'score-value');
  const delta = el('span', 'score-delta');
  // ADR 0036 : le dosage conseillé, à côté du score
  const dosage = el('div', 'dosage');
  dosage.setAttribute('aria-live', 'polite');
  const head = el(
    'div',
    'sensory-head',
    el(
      'div',
      '',
      el('h2', '', t('Profil sensoriel')),
      el(
        'p',
        'muted small',
        t(
          'Proximité entre votre profil personnalisé et votre demande de départ.',
        ),
      ),
    ),
    dosage,
    el(
      'p',
      'sensory-score',
      scoreValue,
      el('span', 'score-max', '/100'),
      delta,
    ),
  );
  head.querySelector('.sensory-score')!.setAttribute('aria-live', 'polite');

  const list = el('ul', 'sensory-axes');
  const notice = el('p', 'sensory-notice');

  const element = el(
    'section',
    'card sensory',
    head,
    el('div', 'sensory-body', chart, legend),
    list,
    notice,
  );
  element.setAttribute('aria-label', t('Profil sensoriel'));

  let shown: number | null = null;

  function update(next: Sensory, settings: Adjustments) {
    const profile = tuned(next, settings);
    const axes = next.axes;

    reference.setAttribute(
      'points',
      outline(axes.map((axis) => axis.reference)),
    );
    need.setAttribute('points', outline(axes.map((axis) => axis.need)));
    custom.setAttribute(
      'points',
      outline(profile.axes.map((item) => item.custom)),
    );

    dots.replaceChildren(
      ...profile.axes.map((item, index) => {
        const [x, y] = corner(index, count, item.custom);
        return svg(
          'circle',
          { cx: x.toFixed(1), cy: y.toFixed(1), r: 4 },
          svg(
            'title',
            {},
            t(
              'Votre profil · {axis} : {custom} (besoin {need}, référence {reference})',
              {
                axis: item.axis.label,
                custom: points(item.custom),
                need: points(item.axis.need),
                reference: points(item.axis.reference),
              },
            ),
          ),
        );
      }),
    );

    labels.replaceChildren(
      ...axes.map((axis, index) => {
        const [x, y] = corner(index, count, 118);
        const anchor = x > 1 ? 'start' : x < -1 ? 'end' : 'middle';
        return svg(
          'text',
          {
            x: x.toFixed(1),
            y: (y + (y > 1 ? 10 : y < -1 ? -2 : 4)).toFixed(1),
            'text-anchor': anchor,
          },
          tip(axis),
        );
      }),
    );

    chart.setAttribute(
      'aria-label',
      t('Radar sensoriel. {axes}.', {
        axes: profile.axes
          .map((item) =>
            t(
              '{axis} : besoin {need}, référence {reference}, profil {custom}',
              {
                axis: item.axis.label,
                need: points(item.axis.need),
                reference: points(item.axis.reference),
                custom: points(item.custom),
              },
            ),
          )
          .join('. '),
      }),
    );

    scoreValue.textContent = String(profile.score);
    if (shown !== null && profile.score !== shown) {
      const change = profile.score - shown;
      delta.textContent = `${change > 0 ? '+' : '−'}${
        Math.abs(change) > 1
          ? t('{count} pts', { count: Math.abs(change) })
          : t('{count} pt', { count: Math.abs(change) })
      }`;
      delta.className = `score-delta ${change > 0 ? 'is-up' : 'is-down'}`;
    } else if (shown === null) {
      delta.textContent = t('Bougez un curseur : le score suit.');
      delta.className = 'score-delta is-hint';
    }
    shown = profile.score;

    // La vue tableau du radar : chaque axe, ses trois positions et ses points
    list.replaceChildren(
      ...profile.axes.map((item) => {
        const { axis } = item;
        const share = axis.maxContribution
          ? (100 * item.contribution) / axis.maxContribution
          : 0;
        const bar = el('span', 'axis-bar', el('span', ''));
        (bar.firstElementChild as HTMLElement).style.width =
          `${share.toFixed(0)}%`;
        return el(
          'li',
          '',
          el(
            'div',
            'axis-head',
            el('strong', '', axis.label),
            el('span', 'muted small', `${axis.ends[0]} → ${axis.ends[1]}`),
            el(
              'span',
              'axis-points',
              t('{points} / {max} pts', {
                points: points(item.contribution),
                max: points(axis.maxContribution),
              }),
            ),
          ),
          bar,
          el(
            'p',
            'muted small',
            `${t(
              'Besoin {need} · référence {reference} · votre profil {custom}.',
              {
                need: points(axis.need),
                reference: points(axis.reference),
                custom: points(item.custom),
              },
            )} `,
            axis.needExpressed
              ? t('Votre demande : {cues}.', { cues: axis.needCues.join(', ') })
              : t(
                  'Votre demande n’en dit rien : aligné sur la référence, compte moitié moins.',
                ),
            ` ${t('Fiche : {cues}.', { cues: axis.referenceCues.join(', ') })}`,
            axis.slider ? '' : ` ${t('Aucun curseur ne règle cet axe.')}`,
          ),
        );
      }),
    );

    notice.textContent = t(
      '{notice}. Le classement des références n’en dépend pas.',
      { notice: next.notice },
    );

    // Le dosage : le point de départ, la fourchette de la fiche, la mention
    const start = dosageStart(next, settings);
    dosage.hidden = start === undefined;
    if (next.dosage && start !== undefined) {
      const { min, max, unit, context, driver } = next.dosage;
      // Sans mention (parfums), rien n'est ajouté
      const parts: (HTMLElement | null)[] = [
        el('span', 'dosage-title', t('Dosage conseillé')),
        el(
          'p',
          'dosage-value',
          el('strong', '', percent(start)),
          ` (${perUnit(start)} ${unit})`,
        ),
        el(
          'p',
          'muted small',
          `${t('Fiche : {min} à {max}', {
            min: percent(min),
            max: percent(max),
          })}${context ? ` ${context}` : ''}`,
        ),
        el(
          'p',
          'muted small',
          driver === 'notes'
            ? t(
                'Il suit l’intensité de vos notes. À confirmer avec l’aromaticien.',
              )
            : t('Il suit le curseur Intensité. À confirmer avec le parfumeur.'),
        ),
        next.mention
          ? el(
              'p',
              'dosage-mention',
              t('Mention : {mention}', {
                mention: next.mention,
              }),
            )
          : null,
      ];
      dosage.replaceChildren(
        ...parts.filter((part): part is HTMLElement => part !== null),
      );
    }
  }

  update(sensory, adjustments);
  return { element, update };
}
