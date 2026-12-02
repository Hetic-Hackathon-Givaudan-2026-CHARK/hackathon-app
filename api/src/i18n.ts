// Langues de l'API (ADR 0025) : elle rédige ses textes dans la langue que le
// front envoie par Accept-Language (fr, en ou de), le français par défaut.
// Les fiches du catalogue (noms, notes) restent en français, sauf les
// applications, traduites par le pack Data (ADR 0031) ; CHARK Intelligence,
// interne, reste aussi en français.
import type { NextFunction, Request, Response } from 'express';
import { translateError } from './messages.js';

export const LANGS = ['fr', 'en', 'de'] as const;
export type Lang = (typeof LANGS)[number];

const isLang = (value: string): value is Lang =>
  (LANGS as readonly string[]).includes(value);

// « de-CH,de;q=0.9,en;q=0.8 » : la langue connue la mieux notée ; à qualité
// égale, la première citée
export function parseLang(header: string | undefined): Lang {
  const offers = (header ?? '')
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.split(';').map((item) => item.trim());
      const quality = params.find((param) => param.startsWith('q='));
      return {
        lang: tag.toLowerCase().split('-')[0],
        q: quality ? Number(quality.slice(2)) : 1,
        index,
      };
    })
    .filter((offer) => isLang(offer.lang) && offer.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  const [best] = offers;
  return best && isLang(best.lang) ? best.lang : 'fr';
}

export const langOf = (res: Response): Lang =>
  isLang(String(res.locals.lang)) ? (res.locals.lang as Lang) : 'fr';

// Pose la langue de la requête. Les routes gardent leurs messages d'erreur en
// français : le champ `error` des réponses est traduit ici, au départ.
export function language(req: Request, res: Response, next: NextFunction) {
  const lang = parseLang(req.headers['accept-language']);
  res.locals.lang = lang;
  res.vary('Accept-Language');
  if (lang !== 'fr') {
    const send = res.json.bind(res);
    res.json = (body?: unknown) => {
      if (
        body !== null &&
        typeof body === 'object' &&
        'error' in body &&
        typeof body.error === 'string'
      ) {
        return send({ ...body, error: translateError(body.error, lang) });
      }
      return send(body);
    };
  }
  next();
}

// Les marchés du catalogue, écrits en français dans les fiches
const COUNTRIES: Record<Exclude<Lang, 'fr'>, Record<string, string>> = {
  en: {
    France: 'France',
    Belgique: 'Belgium',
    Allemagne: 'Germany',
    Italie: 'Italy',
    'Pays-Bas': 'Netherlands',
    Espagne: 'Spain',
  },
  de: {
    France: 'Frankreich',
    Belgique: 'Belgien',
    Allemagne: 'Deutschland',
    Italie: 'Italien',
    'Pays-Bas': 'Niederlande',
    Espagne: 'Spanien',
  },
};

export const countryName = (market: string, lang: Lang): string =>
  lang === 'fr' ? market : (COUNTRIES[lang][market] ?? market);

// « a, b et c », « a, b and c », « a, b und c »
const AND: Record<Lang, string> = { fr: 'et', en: 'and', de: 'und' };

export const listOf = (items: string[], lang: Lang): string =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')} ${AND[lang]} ${items.at(-1)}`
    : (items[0] ?? '');
