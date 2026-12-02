// Langues de l'interface client (ADR 0025) : français par défaut, anglais et
// allemand. Comme avec gettext, le texte français du code sert de clé :
// t('Nouvelle conversation') rend « New conversation » en anglais. en.ts et
// de.ts traduisent chaque texte ; {nom} marque une valeur. Un test vérifie
// qu'aucun texte ne manque (web/test/i18n.test.ts).
import { DE } from './de';
import { EN } from './en';

export type Lang = 'fr' | 'en' | 'de';

// Chaque langue se présente dans sa propre langue
export const LANGUAGES: { code: Lang; name: string }[] = [
  { code: 'fr', name: 'Français' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
];

const DICTIONARIES: Record<Exclude<Lang, 'fr'>, Record<string, string>> = {
  en: EN,
  de: DE,
};

const LOCALES: Record<Lang, string> = {
  fr: 'fr-FR',
  en: 'en-GB',
  de: 'de-DE',
};

const KEY = 'gv-lang';

const isLang = (value: unknown): value is Lang =>
  value === 'fr' || value === 'en' || value === 'de';

// Hors navigateur (tests), il n'y a ni page ni stockage : le français
const page = typeof document === 'undefined' ? undefined : document;

// Une page peut fixer sa langue (CHARK Intelligence, interne : data-lang="fr")
function initial(): Lang {
  if (!page) return 'fr';
  const pinned = page.documentElement.dataset.lang;
  if (isLang(pinned)) return pinned;
  try {
    const chosen = localStorage.getItem(KEY);
    return isLang(chosen) ? chosen : 'fr';
  } catch {
    return 'fr';
  }
}

let current: Lang = initial();
if (page) page.documentElement.lang = current;

export const lang = (): Lang => current;
export const locale = (): string => LOCALES[current];

export function setLang(next: Lang) {
  current = next;
  if (page) page.documentElement.lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Stockage indisponible : le choix vaut pour cette page
  }
}

export type Params = Record<string, string | number>;

export function t(text: string, params: Params = {}): string {
  const template =
    current === 'fr' ? text : (DICTIONARIES[current][text] ?? text);
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

// Marque un texte à traduire à l'affichage, pas à sa définition : il est
// rangé tel quel dans une table, et t() le traduit quand on le montre
export const N_ = (text: string): string => text;
