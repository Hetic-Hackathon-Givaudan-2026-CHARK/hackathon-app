# 0034. « Autre » demande le produit précis, qui ouvre sa conversation

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : Bryan (tech), équipe Data (#108)

## Contexte

- **Le chat propose quatre produits finis par univers, plus « Autre »** ([0016](0016-qualifier-le-projet-avant-l-echantillon.md), [0030](0030-questions-du-pack-data-dans-la-conversation.md)). Avec « Autre » ou un produit hors de ces familles, l'ADR 0030 renonçait à la conversation du pack, et le classement portait sur tout le catalogue de l'univers.
- **Le pack connaît pourtant ces produits.** Sa première question (`entries[univers].application_question`) a une réponse `autre`, qui mène à « Quel est votre produit ? ». Les réponses de cette question sont les applications du catalogue hors des familles : 9 en arômes (chips, smoothie, sauce…) et 9 en parfums (crème solaire, shampooing, parfum fin…). Chacune a son entrée (`by_application["autre:chips"]`) et sa conversation.
- **Les tests du 3 décembre** (écart 5) : « Autre » sautait la question du produit précis. « Un arôme fraise », puis Autre, puis chips, doit mener à Fumé Barbecue (FLV-216).

## Options

1. **Poser la question du pack, et faire de la réponse le produit fini (retenue).**
2. **Ajouter ces produits aux choix de la première question :** 13 réponses au lieu de 5, et une liste à tenir à jour à côté du pack.
3. **Garder le comportement de l'ADR 0030 :** aucune vérification des contraintes pour ces produits.

## Décision

Nous choisissons l'option 1.

- Avec `application` « Autre », `POST /api/conversation` renvoie la question « Quel est votre produit ? » du pack, de clé `application`. Elle a son « pourquoi » et le nombre de références de chaque réponse, dans les trois langues.
- La réponse du client (`autre:chips`) remplace « Autre » comme produit fini, et sa conversation commence. Ce n'est pas une réponse à enregistrer dans `qualification`.
- À la création du projet, le produit s'enregistre sans préfixe (`application: chips`). C'est le mot des applications du catalogue :
  - le critère d'application de la compatibilité ([0020](0020-chark-intelligence-et-north-star.md)) le retrouve ;
  - « Produit : chips. » s'ajoute au brief du classement.
- Un produit hors des familles ouvre sa conversation, qu'il ait son préfixe ou non, ou qu'il soit tapé librement (« des chips »). Quand plusieurs conviennent, le nom le plus long l'emporte : « boisson végétale » plutôt que « boisson ».
- Un produit que le pack ne connaît pas garde le comportement de l'ADR 0030 : pas de conversation, classement sur tout le catalogue.

## Conséquences

- Positives :
  - les 18 produits hors familles ont leurs questions, leurs preuves et leur résultat vérifié ;
  - « un arôme pour des chips » mène à Fumé Barbecue, et « un parfum coco pour une crème solaire » à Coco Monoï ;
  - aucune liste de produits ne s'ajoute côté application.
- Négatives, à accepter :
  - une question de plus pour ces produits ;
  - le produit enregistré reste en français (« chips »), comme les fiches du catalogue ([0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md)). Dans le chat, il s'affiche traduit (« crisps »).
- Précise l'[ADR 0030](0030-questions-du-pack-data-dans-la-conversation.md) (« produit hors des familles du pack »).
