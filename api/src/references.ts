// La fenêtre « Catalogue Givaudan » de l'accueil de l'assistant (#94) : les
// références d'un univers (ADR 0010), avec une description courte dans la
// langue du client. Le profil reste en français : il choisit le visuel de la
// référence (ADR 0029).
import { Router } from 'express';
import { type Universe, UNIVERSES } from './catalogue.js';
import { type Lang, langOf } from './i18n.js';
import { packProduct } from './pack.js';
import { loadCatalogue } from './propositions.js';

export const references = Router();

// Le type de produit dans chaque langue : « Arôme gourmand », « Indulgent
// flavour », « Genussvolles Aroma ». En allemand, l'adjectif précède le nom
// et s'accorde (Aroma est neutre, Duft masculin) ; un nom comme Zitrus forme
// un mot composé (« Zitrusaroma »).
const GERMAN_ADJECTIVE = /(?:ig|isch|lich|voll|haft|ell|er)$/;

const TYPE: Record<Lang, (universe: Universe, family: string) => string> = {
  fr: (universe, family) =>
    `${universe === 'flavor' ? 'Arôme' : 'Parfum'} ${family.toLowerCase()}`,
  en: (universe, family) =>
    `${family} ${universe === 'flavor' ? 'flavour' : 'fragrance'}`,
  de: (universe, family) => {
    const noun = universe === 'flavor' ? 'Aroma' : 'Duft';
    return GERMAN_ADJECTIVE.test(family)
      ? `${family}${universe === 'flavor' ? 'es' : 'er'} ${noun}`
      : `${family}${noun.toLowerCase()}`;
  },
};

// La note mise en avant : la première du profil, si elle tient en trois mots
// (« zeste de citron »). Un profil rédigé en phrase, comme celui du masquant,
// laisse le type seul : la description reste courte (#94).
const MAX_NOTE_WORDS = 3;

export function describeReference(
  universe: Universe,
  lang: Lang,
  family: string,
  profile: string,
): string {
  const type = TYPE[lang](universe, family);
  const note = profile.split(',')[0].trim();
  return note && note.split(/\s+/).length <= MAX_NOTE_WORDS
    ? `${type} · ${note}`
    : type;
}

references.get('/', async (req, res) => {
  const universe = req.query.universe;
  if (!UNIVERSES.includes(universe as Universe)) {
    res.status(400).json({ error: 'Univers inconnu (fragrance ou flavor)' });
    return;
  }
  const lang = langOf(res);
  const products = await loadCatalogue(universe as Universe);
  res.json(
    products
      .map((product) => {
        // Famille et notes traduites par le pack Data ; sans traduction, la
        // description reste entière en français
        const shown =
          lang === 'fr'
            ? undefined
            : packProduct(product.id)?.translations?.[lang];
        return {
          id: product.id,
          reference: product.reference,
          name: product.name,
          description: shown?.family
            ? describeReference(
                universe as Universe,
                lang,
                shown.family,
                shown.profile || product.profile,
              )
            : describeReference(
                universe as Universe,
                'fr',
                product.family,
                product.profile,
              ),
          profile: product.profile,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  );
});
