// Le logo Givaudan (#99) : l'emblème « G » et le logotype, dessinés en SVG
// dans la page. Aucun fichier à charger, donc aucun lien à casser. Une seule
// couleur, currentColor : le logo prend l'encre du thème, sombre sur fond
// clair, clair sur fond sombre, et la couleur système en contraste élevé.
// Tracés des fichiers joints au ticket (logotype : Wikimedia Commons ;
// emblème : logosandtypes.com), cadrés au plus près de leur contenu.
const SVG = 'http://www.w3.org/2000/svg';

type Mark = { viewBox: string; d: string };

const EMBLEM: Mark = {
  viewBox: '7.3 8.2 134.4 133.8',
  d: 'M141.17,68.86h-37.9c-2.71-15.12-15.59-23.52-29.59-23.62-14.37-.19-29.5,10.45-29.5,30.8,0,17.08,16.61,28.66,30.52,28.66,9.05,0,25.2-7.37,25.2-19.32,0-8.59-15.03-7.84-16.05-7.84l-22.77-1.03v-1.03h80.55v3.55c-2.43,38.36-37.06,65.24-69.91,62.82C10.31,136.53,7.32,79.87,7.32,75.02,7.6,38.71,36.35,8.28,74.9,8.28c29.78,0,61.98,21.75,66.27,60.58',
};

const LOGOTYPE: Mark = {
  viewBox: '10 9.2 580.1 116.6',
  d: 'm547.28 66.73v-8.3387h-12.446v64.734h12.446v-33.551c0-3.285 0.16182-7.0095 0.66089-9.7669 1.3566-7.5675 7.8202-12.723 16.027-12.723 8.1987 0 12.854 4.3384 13.494 12.433 0.14962 1.696 0.13104 3.1745 0.13104 4.6134v38.994h12.436v-41.77c0-2.707-0.16183-6.0959-0.70795-8.4138-2.3306-9.7006-9.7886-16.183-22.55-16.183-7.8898 0-15.7 4.4128-19.072 9.9717zm-237.73-8.3387h-12.649v38.378c0 2.7958 0.18385 5.833 0.548 7.911 2.2999 13.046 12.518 20.669 27.041 20.669 14.527 0 24.748-7.6233 27.054-20.687 0.34973-2.0596 0.54404-5.1048 0.54404-7.8926v-38.378h-12.661v39.176c0 9.9906-4.0922 17.054-14.937 17.054-10.855 0-14.941-7.0631-14.941-17.054zm110.25 55.169h-0.50923c-4.0288 6.7633-13.017 11.341-22.167 11.341-19.79 0-31.299-15.247-31.299-34.056 0-18.231 12.719-33.839 31.293-33.839 9.2033 0 17.343 4.0482 22.174 11.484h0.50923v-59.241h11.941v113.88h-11.941zm-20.837 0.71934c13.803 0 21.028-10.788 21.028-23.524 0-12.587-7.3537-23.239-21.028-23.239-12.88 0-20.486 11.22-20.486 23.239 0 12.707 6.5373 23.524 20.486 23.524zm-152.76 0c13.832 0 21.032-10.788 21.032-23.524 0-12.587-7.3434-23.239-21.032-23.239-12.856 0-20.469 11.22-20.469 23.239 0 12.176 7.3373 23.524 20.469 23.524zm21.146-0.80727h-0.50334c-4.2477 6.7721-12.381 11.429-22.17 11.429-19.786 0-31.595-15.375-31.595-34.456 0-17.704 12.761-33.439 31.579-33.439 9.2362 0 17.138 3.8268 22.186 11.484h0.50334v-10.099h11.552v64.734h-11.552zm212.78 0.80727c13.821 0 21.026-10.788 21.026-23.524 0-12.587-7.3455-23.239-21.026-23.239-12.868 0-20.461 11.22-20.461 23.239 0 12.176 7.3168 23.524 20.461 23.524zm21.138-0.80727h-0.49939c-4.2436 6.7721-12.379 11.429-22.178 11.429-19.782 0-31.58-15.375-31.58-34.456 0-17.704 12.749-33.439 31.567-33.439 9.2464 0 17.148 3.8268 22.19 11.484h0.49939v-10.099h11.552v64.734h-11.552zm-323.89-13.49-18.537-41.591h-14.477l32.813 67.358 32.748-67.358h-13.875zm-41.861 23.143v-64.734h-12.444v64.734zm2.349-92.322c0-4.8323-3.8714-8.7064-8.5737-8.7064-4.7013 0-8.5815 3.8741-8.5815 8.7064 0 4.7052 3.8802 8.4402 8.5815 8.4402 4.7023 0 8.5737-3.735 8.5737-8.4402zm-28.948 41.51v3.8477c0 26.026-16.911 49.082-47.737 49.082-30.541 0-51.142-24.815-51.142-52.962 0-29.489 21.526-52.704 51.278-52.704 16.034 0 31.465 6.8344 41.765 19.782l-8.9108 8.6024c-7.3981-10.14-20.15-16.815-32.618-16.815-22.822 0-38.071 17.928-38.071 40.726 0 21.882 14.064 41.608 38.498 41.608 19.591 0 32.038-14.443 32.96-30.196h-28.016v-10.971h41.993',
};

// Décoratif : le nom « Givaudan » vient du bouton ou du conteneur qui porte
// le logo (aria-label)
function draw({ viewBox, d }: Mark, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  const attributes: Record<string, string> = {
    class: className,
    viewBox,
    fill: 'currentColor',
    'aria-hidden': 'true',
    focusable: 'false',
  };
  for (const [key, value] of Object.entries(attributes)) {
    svg.setAttribute(key, value);
  }
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

// L'emblème « G » : à gauche du logotype, seul dans la barre repliée, en
// grand sur les écrans de connexion
export const emblem = (size: 'small' | 'big' = 'small'): SVGSVGElement =>
  draw(EMBLEM, size === 'big' ? 'brand-emblem big' : 'brand-emblem');

// Le logotype « Givaudan », à droite de l'emblème
export const logotype = (className = ''): SVGSVGElement =>
  draw(LOGOTYPE, `brand-logotype ${className}`.trim());

// Remplace les emplacements du logo écrits dans le HTML statique (barre du
// téléphone, page CHARK Intelligence). Ils ont déjà la taille du logo : rien
// ne bouge quand il apparaît.
export function fillBrandSlots(root: ParentNode = document): void {
  for (const slot of root.querySelectorAll<HTMLElement>('[data-brand]')) {
    const kind = slot.dataset.brand;
    slot.replaceWith(
      kind === 'logotype'
        ? logotype()
        : emblem(slot.classList.contains('big') ? 'big' : 'small'),
    );
  }
}
