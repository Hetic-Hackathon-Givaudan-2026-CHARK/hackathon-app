# 0037. En repli, une référence qui ne tient pas une contrainte du client ne passe pas en tête

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : Bryan (tech), équipe Data (#108)

## Contexte

- **La recette du #108** demande, pour « Je cherche un arôme vanille pour un yaourt bio sans lactose » : une orientation expert, et « jamais FLV-203 ». Vanille Bourbon Crème (FLV-203) contient du lait et n'est pas bio.
- **Service Data branché, la recette passe.** Depuis sa recherche V2.4, l'équipe Data applique une règle (`equipe10/docs/TESTS_COMPREHENSION.md`) : « une fiche qui ne tient pas une contrainte explicite (allergène, certification) ne passe jamais en tête, s'il existe une alternative conforme pour ce produit fini ». Le 2026-12-03, Pêche Abricot (FLV-208) arrive en tête.
- **Service Data coupé, elle échoue.** Le repli ([0027](0027-pack-de-donnees-data-embarque.md)) reprend la réponse précalculée du brief le plus proche, qui ne dit rien du lactose. Vanille Bourbon Crème arrive alors en tête.
- **L'[ADR 0020](0020-chark-intelligence-et-north-star.md)** évalue la compatibilité après le classement, sans le changer. L'[ADR 0013](0013-assistant-local-ollama.md) fait suivre au classement l'ordre de la recherche Data, puis les mots du brief.

## Options

1. **En repli seulement, l'API applique la règle V2.4 (retenue) :** le repli se comporte comme la recherche qu'il remplace.
2. **Partout, après notre classement :** la garantie ne dépend plus du service Data. Mais l'API appliquerait une seconde fois une règle que la recherche en direct applique déjà, et pourrait un jour la contredire.
3. **Ne rien changer :** l'écart reste, documenté. La compatibilité affiche déjà « non conforme », et le bandeau expert s'affiche aussi.

## Décision

Nous choisissons l'option 1, retenue par Bryan le 2026-12-03.

- **Quand :** la recherche vient du cache du pack ou des seuls mots du brief, et non du service Data en direct.
- **Les contraintes explicites du client :** les allergènes et la certification, écrits dans le brief (règles `brief_cues`, [0033](0033-le-brief-pre-remplit-les-questions-du-pack.md)) ou répondus dans le chat, qui l'emporte. « Peu importe » n'en est pas une.
- **La règle :** si la première référence classée ne tient pas une de ces contraintes, la première référence qui les tient toutes passe devant, à condition qu'elle soit prévue pour le produit fini (critère d'application de l'ADR 0020). Les autres gardent leur ordre.
  - La vérification se fait sur les codes de la fiche du pack (`certification_codes`, `food_allergens_eu`, `fragrance_allergens_eu`), comme pour les alternatives d'expert ([0033](0033-le-brief-pre-remplit-les-questions-du-pack.md)).
  - Sans référence conforme, rien ne bouge : l'orientation expert et la compatibilité « non conforme » le disent déjà.
- **En direct,** rien ne change : la recherche Data applique la règle elle-même.

## Conséquences

- Positives :
  - la recette passe en entier, service branché comme service coupé ;
  - le client ne voit pas en tête une référence qui contredit ce qu'il a écrit ;
  - le repli suit la recherche qu'il remplace.
- Négatives, à accepter :
  - en repli, la compatibilité change l'ordre de la première proposition. C'est une exception à l'ADR 0020, limitée au repli ;
  - seules la certification et les allergènes comptent ; un procédé ou un marché n'écarte rien ;
  - la règle suit celle de l'équipe Data : il faudra la revoir si la recherche V2.4 change.
- Précise l'[ADR 0027](0027-pack-de-donnees-data-embarque.md) (le repli) et l'[ADR 0020](0020-chark-intelligence-et-north-star.md) (exception en repli).
