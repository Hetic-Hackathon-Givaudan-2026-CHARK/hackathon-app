# 0030. Les questions de la conversation viennent du pack Data, et seules les références de son résultat sont proposées

- Statut : acceptée ; précisée par [0033](0033-le-brief-pre-remplit-les-questions-du-pack.md) (le brief pré-remplit les questions) et [0034](0034-autre-demande-le-produit-precis.md) (« Autre ») ; ordre d'un résultat quand le brief cite une référence remplacé par [0035](0035-un-produit-cite-passe-en-tete.md)
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe Data

## Contexte

Le jury a jugé les questions du chat « très génériques ». La conversation de l'étape « Votre idée » pose aujourd'hui le produit fini, puis les quatre questions de l'[ADR 0016](0016-qualifier-le-projet-avant-l-echantillon.md) : contrainte prioritaire, premier marché, volume annuel, lancement. Les trois références proposées viennent ensuite du classement de l'[ADR 0013](0013-assistant-local-ollama.md) sur tout le catalogue de l'univers.

Le pack de données de l'équipe Data ([0027](0027-pack-de-donnees-data-embarque.md)) apporte sa conversation précompilée, en français, anglais et allemand (`conversation`, 891 étapes) :

- on part du produit fini (`entries[univers].by_application[produit fini]`), puis on suit `option.next` jusqu'à un résultat (`result`) ou une orientation expert (`expert`) ;
- trois questions au plus, choisies parmi procédé, allergènes, certification, naturalité, profil et masquant ; chacune a son « pourquoi », tiré des retouches d'échantillons réelles, et chaque réponse le nombre de références restantes (`count`) ;
- un résultat donne au plus trois références qui respectent toutes les contraintes du client, avec la preuve tirée de leur fiche ; une orientation expert donne la raison (`unmet_reason`, mêmes codes que les KPI de l'[ADR 0020](0020-chark-intelligence-et-north-star.md)) et les alternatives.

Cette conversation ne lit pas le texte libre du brief : pour Léa (boisson protéinée, pasteurisation, sans lait), elle ne connaît pas la vanille-caramel demandée.

## Options

1. **Questions du pack, puis notre classement limité aux références du résultat (retenue) :** le pack vérifie les contraintes, notre classement (recherche Data, puis mots du brief) ordonne selon le brief.
2. **Questions du pack et références du résultat dans l'ordre du pack :** plus simple, mais l'ordre du pack (références commandables d'abord, puis délai) ignore le brief.
3. **Garder les questions de l'ADR 0016 :** rien à changer, mais les questions restent génériques.

## Décision

Nous choisissons l'option 1, acceptée par l'équipe Data le 2 décembre.

**La conversation**

- Après le produit fini, l'assistant pose les questions du pack, chacune avec un lien « Pourquoi cette question ? » qui montre son « pourquoi », et chaque réponse avec son nombre de références.
- Une réponse à 0 référence (`expert: true`) mène à l'orientation expert.
- Il pose ensuite le premier marché, le volume annuel et le lancement de l'[ADR 0016](0016-qualifier-le-projet-avant-l-echantillon.md) : le pack ne les pose pas, et l'offre d'échantillon en dépend.
- La contrainte prioritaire de l'ADR 0016 n'est plus posée : les questions du pack la remplacent. Un brief se valide avec les trois réponses restantes ; la contrainte d'un projet plus ancien reste lue.
- Les textes viennent du pack, dans la langue du client (`nodes` en français, `translations.en` et `.de`).

**L'API rejoue la conversation, sans rien stocker de plus**

- Les réponses aux questions du pack s'enregistrent dans `qualification`, avec la clé de la question (`procede`, `allergenes`…). L'API n'accepte que les valeurs que le pack connaît pour cette clé.
- À partir du produit fini et de ces réponses, l'API rejoue la conversation depuis son entrée. Une route renvoie l'étape suivante dans la langue de la requête ; le projet renvoie les questions déjà posées et leur issue. Le navigateur n'invente donc aucun résultat, et aucune migration de la base n'est nécessaire.

**L'issue de la conversation**

- **Résultat :** seules ses références sont proposées, ordonnées par le classement de l'[ADR 0013](0013-assistant-local-ollama.md) (recherche Data, puis mots du brief). Elles peuvent être moins de trois.
- **Orientation expert :** l'assistant donne la raison et les alternatives du pack. Le projet est marqué « besoin non couvert », avec le code `unmet_reason` du pack ([0020](0020-chark-intelligence-et-north-star.md)), et l'expert passe en premier. Les références proches restent affichées, classées sur tout le catalogue de l'univers, comme pour un besoin non couvert aujourd'hui.
- **Conversation incomplète** (projet antérieur, produit hors des familles du pack) : le classement porte sur tout le catalogue de l'univers, comme avant.

## Conséquences

- Positives :
  - des questions précises, justifiées par des données Givaudan, dans les trois langues ;
  - les contraintes du client sont vérifiées avant l'échantillon ;
  - le brief garde son rôle : il ordonne les références ;
  - aucune migration de la base.
- Négatives, à accepter :
  - la conversation peut compter jusqu'à sept questions au lieu de cinq ;
  - le pack ne lit pas le brief : une contrainte déjà écrite dans le brief (« sans allergène à déclarer ») est reposée ;
  - avec le catalogue synthétique de 30 références, beaucoup de chemins aboutissent à une ou deux références, ou à un expert.
- Remplace la partie « questions » de l'[ADR 0016](0016-qualifier-le-projet-avant-l-echantillon.md) (la contrainte prioritaire). L'offre d'échantillon de l'ADR 0016 ne change pas.
- Précise l'[ADR 0013](0013-assistant-local-ollama.md) : le classement porte sur les références du résultat quand la conversation en a un.
- Précise l'[ADR 0020](0020-chark-intelligence-et-north-star.md) : l'orientation expert du pack marque le besoin comme non couvert.
