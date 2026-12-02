// Icônes au trait de la maquette V2 (style Lucide, trait de 1,5 px), dessinées
// en SVG : ni police d'icônes ni dépendance. Toujours décoratives : le nom
// accessible vient du bouton qui les porte (aria-label).
const SVG = 'http://www.w3.org/2000/svg';

const PATHS = {
  arrowUp: ['m5 12 7-7 7 7', 'M12 19V5'],
  plus: ['M5 12h14', 'M12 5v14'],
} satisfies Record<string, string[]>;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 20): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  const attributes: Record<string, string> = {
    viewBox: '0 0 24 24',
    width: String(size),
    height: String(size),
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  };
  for (const [key, value] of Object.entries(attributes)) {
    svg.setAttribute(key, value);
  }
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
