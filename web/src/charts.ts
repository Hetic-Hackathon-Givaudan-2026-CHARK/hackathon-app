// Graphiques du tableau de bord CHARK Intelligence (ADR 0020), en SVG écrit
// à la main, sans bibliothèque. Couleurs vérifiées avec le validateur de
// palette (lisibles en vision des couleurs altérée, contraste ≥ 3:1 sur
// blanc) : Arômes #BE5800, Parfums #257DE0. Chaque marque a son infobulle
// (<title>) et sa valeur écrite : la couleur ne porte jamais seule
// l'information. Arômes et parfums ne sont jamais mélangés dans une série.
import type { Universe } from './kpi';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const UNIVERSE_COLORS: Record<Universe, string> = {
  flavor: '#be5800',
  fragrance: '#257de0',
};

const INK = '#111111';
const MUTED = '#555555';
const GRID = '#e2ddd5';
const EMPTY = '#f4f1ed';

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

const title = (text: string) => svg('title', {}, text);

// Un libellé trop long est coupé ; il reste entier dans l'infobulle
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

// Taille naturelle en pixels ; le CSS ne fait que réduire sur petit écran
function frame(width: number, height: number, label: string) {
  return svg('svg', {
    class: 'chart',
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': label,
  });
}

// Mélange une couleur avec le blanc (t = 0 : blanc, t = 1 : la couleur)
function tint(hex: string, t: number): string {
  const channel = (index: number) =>
    parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  const mix = (index: number) =>
    Math.round(255 + (channel(index) - 255) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(0)}${mix(1)}${mix(2)}`;
}

export type Series = {
  label: string;
  color: string;
  values: number[];
};

// Barres horizontales groupées : une ligne par catégorie, une barre par
// série (l'entonnoir : une barre par univers à chaque étape)
export function groupedBars(options: {
  categories: string[];
  series: Series[];
  label: string;
  format?: (value: number) => string;
  width?: number;
  labelWidth?: number;
}): SVGSVGElement {
  const { categories, series } = options;
  const format = options.format ?? String;
  const labelWidth = options.labelWidth ?? 210;
  const valueWidth = 40;
  const width = options.width ?? 720;
  const bar = 14;
  const gap = 3;
  const groupGap = 14;
  const groupHeight = series.length * (bar + gap) - gap;
  const height = categories.length * (groupHeight + groupGap) + 8;
  const max = Math.max(1, ...series.flatMap((item) => item.values));
  const scale = (value: number) =>
    ((width - labelWidth - valueWidth) * value) / max;

  const chart = frame(width, height, options.label);
  chart.append(
    svg('line', {
      x1: labelWidth,
      x2: labelWidth,
      y1: 0,
      y2: height - 8,
      stroke: GRID,
    }),
  );
  categories.forEach((category, row) => {
    const top = 4 + row * (groupHeight + groupGap);
    chart.append(
      svg(
        'text',
        {
          x: labelWidth - 10,
          y: top + groupHeight / 2 + 4,
          'text-anchor': 'end',
          fill: INK,
          'font-size': 13,
        },
        category,
      ),
    );
    series.forEach((item, index) => {
      const value = item.values[row] ?? 0;
      const y = top + index * (bar + gap);
      const length = scale(value);
      chart.append(
        svg(
          'rect',
          {
            x: labelWidth,
            y,
            width: Math.max(length, value > 0 ? 2 : 0),
            height: bar,
            rx: 3,
            fill: item.color,
          },
          title(`${item.label} · ${category} : ${format(value)}`),
        ),
        svg(
          'text',
          {
            x: labelWidth + length + 6,
            y: y + bar - 3,
            fill: MUTED,
            'font-size': 12,
          },
          format(value),
        ),
      );
    });
  });
  return chart;
}

// Barres horizontales d'une seule série (familles recherchées d'un univers)
export function bars(options: {
  items: { label: string; value: number }[];
  color: string;
  label: string;
}): SVGSVGElement {
  return groupedBars({
    width: 360,
    labelWidth: 110,
    categories: options.items.map((item) => clip(item.label, 18)),
    series: [
      {
        label: options.label,
        color: options.color,
        values: options.items.map((item) => item.value),
      },
    ],
    label: options.label,
  });
}

// Carte de chaleur : une ligne par application, une colonne par famille ;
// l'intensité de la couleur de l'univers suit le nombre de projets
export function heatmap(options: {
  rows: string[];
  columns: string[];
  value: (row: string, column: string) => number;
  color: string;
  label: string;
  describe: (row: string, column: string, value: number) => string;
}): SVGSVGElement {
  const { rows, columns } = options;
  const labelWidth = 200;
  const headHeight = 34;
  const cell = 66;
  const cellHeight = 34;
  const width = labelWidth + columns.length * cell;
  const height = headHeight + rows.length * cellHeight;
  const values = rows.flatMap((row) =>
    columns.map((column) => options.value(row, column)),
  );
  const max = Math.max(1, ...values);

  const chart = frame(width, height, options.label);
  columns.forEach((column, index) => {
    chart.append(
      svg(
        'text',
        {
          x: labelWidth + index * cell + cell / 2,
          y: headHeight - 12,
          'text-anchor': 'middle',
          fill: MUTED,
          'font-size': 11,
        },
        clip(column, 11),
        title(column),
      ),
    );
  });
  rows.forEach((row, rowIndex) => {
    const y = headHeight + rowIndex * cellHeight;
    chart.append(
      svg(
        'text',
        {
          x: labelWidth - 10,
          y: y + cellHeight / 2 + 4,
          'text-anchor': 'end',
          fill: INK,
          'font-size': 12,
        },
        clip(row, 28),
        title(row),
      ),
    );
    columns.forEach((column, index) => {
      const value = options.value(row, column);
      const strength = value > 0 ? 0.2 + (0.8 * value) / max : 0;
      chart.append(
        svg(
          'rect',
          {
            x: labelWidth + index * cell + 1,
            y: y + 1,
            width: cell - 2,
            height: cellHeight - 2,
            rx: 4,
            fill: value > 0 ? tint(options.color, strength) : EMPTY,
          },
          title(options.describe(row, column, value)),
        ),
      );
      if (value > 0) {
        chart.append(
          svg(
            'text',
            {
              x: labelWidth + index * cell + cell / 2,
              y: y + cellHeight / 2 + 4,
              'text-anchor': 'middle',
              'font-size': 12,
              'font-weight': 600,
              fill: strength > 0.6 ? '#ffffff' : INK,
              'pointer-events': 'none',
            },
            String(value),
          ),
        );
      }
    });
  });
  return chart;
}
