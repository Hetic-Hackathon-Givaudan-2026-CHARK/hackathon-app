# 0026. Le service Data filtre par client avant sa recherche, l'API garde son filtre

- Statut : acceptée
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe Data

## Contexte

Le service Data renvoie, pour une recherche, les projets, échantillons, commandes et fiches de tous les clients. Depuis sa V2.2, chaque document porte `document_type` et `client_id`, et l'API écarte ceux des autres clients (`keepForClient`, [0008](0008-integration-du-service-data.md)). Ce filtre arrive après la recherche :

- les 10 sources demandées peuvent contenir des documents d'autres clients, écartés ensuite : il en reste moins de 10 ;
- `POST /ask` est inutilisable : le LLM du service Data lirait les données des autres clients avant tout filtre de l'API ;
- les réponses directes de `/ask` donnent le statut et le montant d'une commande à quiconque cite son numéro.

L'application veut à terme une IA plus conversationnelle, ce qui passe par `/ask` (#31).

## Options

1. **Filtre côté Data, appliqué avant la recherche, et filtre de l'API gardé (retenue) :** le service ne lit que ce que le client a le droit de voir ; l'API garde une seconde barrière.
2. **Filtre côté Data seul :** moins de code chez nous, mais une erreur côté Data exposerait directement des données d'un autre client, et le cache précalculé (sans `client_id`) ne serait plus filtré.
3. **Filtre côté API seul (situation actuelle) :** suffit pour `/search`, jamais pour `/ask`.

## Décision

Option 1, sur le contrat suivant, rédigé avec l'équipe Data (version 2.1.0 de leur API) :

- `POST /search` et `POST /ask` acceptent un champ facultatif `client_id`, au format `^CL-\d{3}$` (422 sinon).
- Les types `client`, `project`, `sample` et `order` sont propres à un client. Avec `client_id`, un document de ces types n'est gardé que si son `client_id` est celui de la requête. Les autres types ne changent pas.
- Le filtre s'applique avant le `top_k` et avant le reclassement.
- Un `client_id` inconnu n'est pas une erreur : aucun document propre à un client n'est renvoyé.
- Avec `client_id`, une question sur une commande qui n'est pas celle du client, ou qui n'existe pas, reçoit la même réponse : « Je ne trouve pas cette commande dans votre compte. »
- Sans `client_id`, le service se comporte comme avant.

Côté API :

- `searchData` envoie toujours le `client_id` de la session. Un service plus ancien ignore ce champ.
- `keepForClient` reste en place : seconde barrière pour le service, seule barrière pour le cache de recherche précalculé, dont les sources ont été calculées sans `client_id`.
- `/ask` n'est pas branché par cet ADR. Son usage (questions libres du client) fera l'objet d'un ADR qui précise [0023](0023-pas-de-llm-cote-tech.md).

## Conséquences

- Positives : un client ne reçoit plus, même en transit, les données d'un autre ; les 10 sources demandées sont toutes utilisables ; `/ask` devient possible.
- Négatives, à accepter : l'identifiant `CL-…` du client est envoyé au service Data à chaque recherche. Ce sont des identifiants du jeu de données synthétique partagé, pas des données réelles. Les KPI de [0020](0020-chark-intelligence-et-north-star.md) restent pseudonymisés.
- Livré par l'équipe Data le 2026-12-02 (`equipe10`, PR #14, API 2.1.0, 216 tests dont `tests/test_client_filter.py`). La copie du contrat [`docs/contrats/data-api.openapi.json`](../contrats/data-api.openapi.json) est en 2.1.0. Contrôlé sur le service réel le même jour, par le tunnel ngrok de l'équipe Data (API 2.1.0) : avec `client_id`, une recherche de Marc (`CL-001`) ne renvoie que ses documents, celle de Léa (`CL-002`) que les siens ; sans `client_id`, les deux reviennent, comme avant.
- Précise : [0008](0008-integration-du-service-data.md), pour le cloisonnement.
