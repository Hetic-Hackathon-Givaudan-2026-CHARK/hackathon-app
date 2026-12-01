// Radar et score sensoriels de l'affinage (ADR 0019). L'API calcule tout
// (api/src/sensory.ts) ; ce module dessine, et suit les curseurs sans
// attendre le réseau en additionnant les contributions des niveaux qu'elle a
// renvoyés. Aucune formule ici. SVG écrit à la main, sans bibliothèque.
import type { Adjustments, Sensory, SensoryAxis } from './api';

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

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const points = (value: number) => decimal.format(value);

// Le profil personnalisé pour des réglages donnés : la position et la
// contribution du niveau choisi, renvoyées par l'API pour chaque curseur
export function tuned(sensory: Sensory, adjustments: Adjustments) {
  const axes = sensory.axes.map((axis) => {
    const level =
      axis.slider && axis.levels
        ? (axis.levels.find(
            (item) => item.value === adjustments[axis.slider!],
          ) ?? axis.levels[1])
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
      return 'Douceur';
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
    el('li', '', el('span', 'key key-need'), 'Votre besoin initial'),
    el(
      'li',
      '',
      el('span', 'key key-reference'),
      `Référence : ${referenceName}`,
    ),
    el('li', '', el('span', 'key key-custom'), 'Votre profil personnalisé'),
  );

  const scoreValue = el('strong', 'score-value');
  const delta = el('span', 'score-delta');
  const head = el(
    'div',
    'sensory-head',
    el(
      'div',
      '',
      el('h2', '', 'Profil sensoriel'),
      el(
        'p',
        'muted small',
        'Proximité entre votre profil personnalisé et votre demande de départ.',
      ),
    ),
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
  element.setAttribute('aria-label', 'Profil sensoriel');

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
            `Votre profil · ${item.axis.label} : ${points(item.custom)} (besoin ${points(item.axis.need)}, référence ${points(item.axis.reference)})`,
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
      `Radar sensoriel. ${profile.axes
        .map(
          (item) =>
            `${item.axis.label} : besoin ${points(item.axis.need)}, référence ${points(item.axis.reference)}, profil ${points(item.custom)}`,
        )
        .join('. ')}.`,
    );

    scoreValue.textContent = String(profile.score);
    if (shown !== null && profile.score !== shown) {
      const change = profile.score - shown;
      delta.textContent = `${change > 0 ? '+' : '−'}${Math.abs(change)} pt${Math.abs(change) > 1 ? 's' : ''}`;
      delta.className = `score-delta ${change > 0 ? 'is-up' : 'is-down'}`;
    } else if (shown === null) {
      delta.textContent = 'Bougez un curseur : le score suit.';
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
              `${points(item.contribution)} / ${points(axis.maxContribution)} pts`,
            ),
          ),
          bar,
          el(
            'p',
            'muted small',
            `Besoin ${points(axis.need)} · référence ${points(axis.reference)} · votre profil ${points(item.custom)}. `,
            axis.needExpressed
              ? `Votre demande : ${axis.needCues.join(', ')}.`
              : 'Votre demande n’en dit rien : aligné sur la référence, compte moitié moins.',
            ` Fiche : ${axis.referenceCues.join(', ')}.`,
            axis.slider ? '' : ' Aucun curseur ne règle cet axe.',
          ),
        );
      }),
    );

    notice.textContent = `${next.notice}. Le classement des références n’en dépend pas.`;
  }

  update(sensory, adjustments);
  return { element, update };
}
