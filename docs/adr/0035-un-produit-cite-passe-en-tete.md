# 0035. Un produit cité dans le brief passe en tête, puis les plus proches au goût

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : Bryan (tech), équipe Data (#108)

## Contexte

- **Les tests du 3 décembre.** « Je cherche quelque chose de proche de Pêche Abricot FLV-208 », puis « Biscuit ou confiserie » : le chat posait la question du profil de goût, et l'ordre des références ne tenait pas compte du produit cité.
- **L'ordre actuel.** Quand la conversation du pack aboutit à un résultat, ses références sont ordonnées par le classement de l'[ADR 0013](0013-assistant-local-ollama.md) : recherche Data, puis mots du brief ([0030](0030-questions-du-pack-data-dans-la-conversation.md)). Ce classement ne sait pas ce que veut dire « proche de ».
- **Ce que livre le pack 1.3 :**
  - `brief_cues` donne le profil du produit cité : la question du profil n'est plus posée ([0033](0033-le-brief-pre-remplit-les-questions-du-pack.md)) ;
  - `catalogue[id].sensory` mesure chaque référence sur quatre axes (fraîcheur-chaleur, sucrosité, acidité, amertume), de 0 à 100.
- **La règle de l'agent de l'équipe Data** (`agent.py`, `_rank`) : le produit cité d'abord, puis les autres par écart sensoriel croissant.

## Options

1. **Le produit cité en tête s'il est dans le résultat, puis les plus proches au goût (retenue) :** la règle de l'agent Data.
2. **Garder le classement de l'ADR 0013 :** le produit cité arrive souvent en tête grâce à ses mots, mais les suivants ne sont pas ordonnés par le goût, et un produit cité hors du résultat ne laisse aucune trace.
3. **Proposer le produit cité même hors du résultat :** il ne tient pas forcément le produit fini ni les contraintes vérifiées par le pack (Pêche Abricot n'est pas prévu pour un biscuit).

## Décision

Nous choisissons l'option 1.

- **Le produit cité** est une référence du catalogue de l'univers, nommée dans le brief par sa référence (FLV-208), son identifiant (PR-008) ou son nom (« Pêche Abricot »). La recherche se fait en mot entier, sans accents.
  - Si le brief en cite plusieurs, aucun n'est retenu : on ne choisit pas à la place du client.
  - Le masquant (famille « Fonctionnel ») ne compte pas : il s'ajoute à un arôme.
- **L'ordre, quand la conversation aboutit à un résultat :**
  1. le produit cité, s'il fait partie du résultat ;
  2. les autres, par écart croissant avec lui : la somme des écarts sur les axes de `sensory` mesurés pour les deux ;
  3. à égalité, l'ordre de l'ADR 0013.
- **« Pourquoi cette référence ? »** commence par la raison de cet ordre, dans les trois langues : « C'est la référence que vous citez. » ou « Proche au goût de Pêche Abricot (FLV-208), que vous citez. »
- Sans résultat (orientation expert, conversation incomplète), rien ne change.

## Conséquences

- Positives :
  - Pêche Abricot et biscuit donnent Fraise des Bois (FLV-204), la plus proche des références prévues pour un biscuit ;
  - Pêche Abricot et produit laitier mettent FLV-208 en tête ;
  - le client lit pourquoi cette référence vient en premier.
- Négatives, à accepter :
  - l'écart additionne quatre axes de même échelle, sans poids : c'est une hypothèse, celle de l'équipe Data ;
  - un produit cité hors du résultat n'est pas proposé ; seules les références proches au goût le rappellent.
- Remplace, dans l'[ADR 0030](0030-questions-du-pack-data-dans-la-conversation.md), « ordonnées par le classement de l'ADR 0013 » quand le brief cite une référence. Précise l'[ADR 0013](0013-assistant-local-ollama.md).
