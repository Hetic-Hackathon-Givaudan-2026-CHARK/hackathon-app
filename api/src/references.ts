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

// « Arôme gourmand · vanille crémeuse », dans chaque langue
const DESCRIPTION: Record<
  Lang,
  (universe: Universe, family: string, note: string) => string
> = {
  fr: (universe, family, note) =>
    `${universe === 'flavor' ? 'Arôme' : 'Parfum'} ${family.toLowerCase()} · ${note}`,
  en: (universe, family, note) =>
    `${family} ${universe === 'flavor' ? 'flavour' : 'fragrance'} · ${note}`,
  de: (universe, family, note) =>
    `${universe === 'flavor' ? 'Aroma' : 'Duft'} ${family} · ${note}`,
};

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
        // Famille et notes traduites par le pack Data, sinon en français
        const shown =
          lang === 'fr'
            ? undefined
            : packProduct(product.id)?.translations?.[lang];
        const family = shown?.family || product.family;
        const note = (shown?.profile || product.profile).split(',')[0].trim();
        return {
          id: product.id,
          reference: product.reference,
          name: product.name,
          description: DESCRIPTION[lang](universe as Universe, family, note),
          profile: product.profile,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  );
});
