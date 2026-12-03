# 0027. Le pack de données de l'équipe Data est embarqué dans l'API, en repli de sa recherche

- Statut : acceptée ; ordre du repli précisé par [0037](0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md)
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe Data

## Contexte

Le service Data ([0008](0008-integration-du-service-data.md)) n'a plus d'hébergement stable : Modal est coupé depuis le 1er décembre (crédits épuisés). L'équipe Data le sert depuis un poste, derrière un tunnel ngrok qui ne répond que lorsque ce poste est allumé. Sans réponse, l'API classait les références sur les seuls mots du brief ([0012](0012-repli-propositions-figees.md)) : la démo perdait la recherche de l'équipe Data.

L'équipe Data livre un pack de données (dépôt `equipe10`, `data/export/chark_data_pack.json`, documenté dans `docs/PACK_TECH.md`) : les résultats de son IA, précalculés.

- `search_cache` : la réponse de `POST /search` pour 362 briefs, en français, anglais et allemand, au format exact de `/search`, sans filtre par client ;
- `keyword_rule` : la règle de rapprochement d'un brief avec ce cache ;
- `conversation` : les questions de qualification par produit fini, avec leur « pourquoi », jusqu'à des recommandations vérifiées ou une orientation expert ;
- `catalogue` : les 30 fiches enrichies, dont les positions du radar ;
- `references` : les familles de produit fini et les allergènes réglementaires de l'UE.

Une première version (194 briefs en français) a servi au repli dès le 2 décembre (#80, copie allégée). Le pack a ensuite changé sans changer de numéro ; à notre demande, l'équipe Data l'a numéroté 1.1, avec un historique (`changelog`).

## Options

1. **Copie à l'identique du pack, lue au démarrage (retenue) :** une seule source, vérifiable par son empreinte, pour le repli de la recherche puis pour les étapes suivantes.
2. **Copie allégée, limitée à ce que l'API lit (solution de #80) :** 1,4 Mo au lieu de 8,7 Mo, mais une copie retravaillée ne se compare plus au fichier de l'équipe Data, et chaque nouvel usage demande une nouvelle extraction.
3. **Téléchargement du pack depuis GitHub au démarrage :** toujours à jour, mais la démo dépendrait d'un appel réseau de plus, et un changement côté Data modifierait l'application sans revue.

## Décision

Nous choisissons l'option 1.

**Le fichier :** `docs/contrats/chark_data_pack.json`, copie à l'octet près du fichier de l'équipe Data.

- Version **1.3** (#108, 2026-12-03), empreinte SHA-256 `8a33770a99bf430d6970bffbdd4ec677fb5a64482d9fd9ef0b3156e334f1bd46`, calculée sur le fichier tel que GitHub le sert (fins de ligne LF). Une copie Windows en CRLF donne une autre empreinte : seule celle-ci fait foi. La version 1.1 (`61a89884…`) a servi du 2 au 3 décembre.
- Il est exclu de Prettier (`.prettierignore`), qui le reformaterait.
- `api/test/pack.test.ts` vérifie l'empreinte et la version : un fichier modifié ou reformaté fait échouer la CI.
- Il remplace `docs/contrats/data-search-cache.json`, la copie allégée de #80.

**Le chargement :** `api/src/pack.ts` lit le pack une seule fois, au démarrage de l'API (environ 0,3 s et 36 Mo de mémoire), avec un type TypeScript.

- Le journal affiche « Pack de données Data 1.3 : 362 recherches précalculées ».
- Un pack absent ou illisible n'arrête pas l'API : on retombe sur le classement par les mots du brief.
- `DATA_PACK_FILE` change le chemin du fichier.

**Le repli de la recherche** (`api/src/search-cache.ts`, appelé par `searchData`) :

- Quand `/search` ne répond pas (pas d'URL, erreur, délai dépassé), l'API prend, parmi les briefs du même domaine, celui dont les mots-clés recouvrent le mieux ceux du brief. La règle est celle de `keyword_rule` : mots de 4 lettres ou plus, sans accents, sans « s » ou « x » final, sans mots vides ; indice de Jaccard d'au moins 0,3.
- Ses sources sont traitées exactement comme une réponse de `/search` : `keepForClient`, car le pack n'est pas filtré par client ([0026](0026-cloisonnement-par-client-dans-le-service-data.md)), puis le classement de [0013](0013-assistant-local-ollama.md).
- Sans brief assez proche, le classement repose sur les mots du brief, comme avant.
- Quand `/search` répond, rien ne change.

**L'ordre des replis** devient : service Data, puis pack, puis mots du brief. Il précise [0012](0012-repli-propositions-figees.md) (les 3 références viennent toujours du classement de 0013, nourri par la recherche Data, en direct ou précalculée) et la colonne « Si le service dort » de [0022](0022-service-data-heberge-sur-modal.md).

**Les autres parties du pack** seront lues par les étapes suivantes, chacune avec son ADR : `conversation` pour les questions du chat, `catalogue` pour le radar et les preuves de compatibilité.

**La mise à jour :** quand l'équipe Data publie une nouvelle version, on remplace le fichier, puis on met à jour la version et l'empreinte dans `pack.test.ts` et dans cet ADR, dans la même PR. Côté Data, toute modification du pack change son numéro (`docs/PACK_TECH.md`, section « Versions »).

## Conséquences

- Positives :
  - la démo garde la recherche de l'équipe Data, même service coupé, dans les trois langues de l'application ([0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md)) ;
  - le fichier est le même des deux côtés, et son empreinte le prouve ;
  - aucun appel réseau de plus.
- Négatives, à accepter :
  - 8,7 Mo de plus dans le dépôt et dans l'image, à chaque nouvelle version ;
  - les réponses précalculées sont figées à la date du pack ;
  - le texte des sources est coupé à 400 caractères, assez pour les extraits d'historique de l'explication, qui en gardent 220 ;
  - un brief éloigné de tous les briefs précalculés retombe sur les mots du brief.
- À revoir si le service Data retrouve un hébergement stable (#32). Le pack reste alors utile comme repli.
