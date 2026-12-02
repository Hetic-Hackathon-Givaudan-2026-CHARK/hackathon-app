# 0022. Service Data hébergé sur Modal : une URL fixe, un réveil au démarrage de l'API, des délais client inchangés

- Statut : acceptée ; URL Modal, en-tête ngrok et maintien éveillé remplacés par [0028](0028-service-data-par-tunnel-ngrok-pour-la-demo.md)
- Date : 2026-12-01
- Décideurs : Bryan (tech), avec l'équipe Data

## Contexte

Jusqu'ici, le service RAG de l'équipe Data tournait sur un poste de l'équipe, derrière un tunnel ngrok gratuit ([0008](0008-integration-du-service-data.md)). L'URL changeait à chaque redémarrage du tunnel, le poste devait rester allumé, et chaque appel portait l'en-tête `ngrok-skip-browser-warning`.

L'équipe Data a déployé le même service sur Modal, une plateforme qui lance le serveur à la demande. Il garde son contrat 2.0.0 et répond à une URL fixe : `https://nadiner28--equipe10-rag-api-web.us-east.modal.run` (Swagger sur `/docs`, contrat sur `/openapi.json`). Il expose aussi `POST /analytics/refresh` et `GET /analytics/snapshot`, au format d'échange 1.0 de [`docs/contrats/analytics-contrat.md`](../contrats/analytics-contrat.md) ([0021](0021-pipeline-pandas-et-actualisation-des-kpi.md)). Le déploiement consomme les crédits gratuits de l'équipe Data.

Mesures du 2026-12-01, transmises par l'équipe :

- `/health` répond 200 en 0,15 s environ quand le service est éveillé. Il renvoie `indexed_documents` (123), `llm_model` (`qwen2.5:3b`) et `embedding_model` (`qwen3-embedding:4b`).
- `/search` répond en 4,3 s au premier appel, puis en 0,4 s environ.
  - Corps de la requête : `{question, domain: "fragrance" | "dairy_aroma" | "all", top_k}`.
  - Chaque source porte `doc_id`, `document_type`, `domain`, `text`, `score`, `rank_score` et `metadata` (`product_id`, `client_id`, `reference`…).
- `/analytics/snapshot` répond en 0,7 s environ.
- `/analytics/refresh` répond au format 1.0 : `projects_fact`, `kpis` à plat, entonnoir cumulatif. Il conserve les pseudonymes `app-…` et les `data_quality_flags`.
- Le serveur s'endort après 5 min sans requête (`scaledown_window = 300`) et met 1 à 2 min à se réveiller. Une seule instance tourne (`max_containers = 1`).
- L'URL est publique, sans authentification.

Vérifications du même jour depuis le dev container :

- `/health` : 7,4 s au premier appel, puis 0,36 s.
- Une première recherche : 4,9 s, puis 0,8 s pour une autre question. Les métadonnées `product_id`, `client_id` et `reference` sont présentes.
- Le contrat (`/openapi.json`) précise, pour `/analytics/refresh` : « Rien n'est écrit sur disque : le résultat est gardé en mémoire pour GET /analytics/snapshot ».
- Un réveil à froid, après 9 min sans requête, avec le code de cette décision :
  - le réveil de l'API (`/health` puis une recherche) a abouti en 12,3 s ;
  - un brief client lancé en même temps est passé par le repli au bout de 8,0 s ;
  - le brief suivant a reçu ses sources en 0,6 s, filtrées pour son client.

  Le réveil peut donc durer bien moins que 1 à 2 min. Le délai de 180 s couvre le cas le plus long mesuré par l'équipe Data.

Les délais de l'API datent de ngrok : 8 s pour une recherche (`DATA_API_TIMEOUT_MS`), 30 s pour « Actualiser » (`DATA_ANALYTICS_TIMEOUT_MS`). Un réveil de 1 à 2 min dépasse les deux. La chauffe au démarrage (`warmUpData`) reprenait le délai de 8 s : sur un serveur endormi, elle échouait.

## Options

1. **Garder ngrok sur un poste de l'équipe Data :** rien à changer, mais l'URL est à recopier à chaque redémarrage, le poste doit rester allumé et chaque appel porte un en-tête propre à ngrok.
2. **Passer à Modal en allongeant tous les délais :** le premier brief après une pause attendrait jusqu'à 2 min, à rebours du critère de succès (moins de 3 min pour demander un échantillon en autonomie).
3. **Passer à Modal, avec un réveil au démarrage de l'API dans un délai qui lui est propre, sans toucher aux délais du client (retenue).**
4. **Passer à Modal avec une instance toujours chaude (`min_containers = 1`) :** plus aucun réveil à froid, mais les crédits de l'équipe Data partent en continu. Ce réglage relève de leur déploiement, pas de notre API.

## Décision

Nous choisissons l'option 3.

- `DATA_API_URL` vaut l'URL Modal, sans `/docs` ni `/` final. `api/.env.example` la donne comme valeur par défaut.
- L'en-tête `ngrok-skip-browser-warning` est supprimé. Tous les appels au service Data passent par une seule fonction, `callData` (`api/src/data.ts`), qui fixe l'URL de base et le corps JSON. Chaque usage lui passe son propre délai :

| Usage                               | Délai                               | Si le service dort                                                              |
| ----------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| Recherche pour le brief d'un client | `DATA_API_TIMEOUT_MS`, 8 s          | classement sur les mots du brief ([0012](0012-repli-propositions-figees.md))    |
| `/api/health`                       | 3 s                                 | `data: "indisponible"`                                                          |
| « Actualiser » (CHARK Intelligence) | `DATA_ANALYTICS_TIMEOUT_MS`, 30 s   | repli de [0021](0021-pipeline-pandas-et-actualisation-des-kpi.md), même message |
| Réveil au démarrage de l'API        | `DATA_API_WARMUP_TIMEOUT_MS`, 180 s | journal « Service Data en cours de réveil »                                     |

- **Le réveil au démarrage** (`warmUpData`) ne retarde pas l'écoute du port.
  - Il appelle `GET /health`, puis lance une petite recherche (« arôme vanille », un résultat) qui charge le modèle d'embeddings. Les deux appels partagent le délai `DATA_API_WARMUP_TIMEOUT_MS`.
  - Le journal affiche « Service Data prêt (N s) ».
  - Si le délai est dépassé, il affiche « Service Data en cours de réveil ».
  - Pour toute autre erreur (réponse HTTP en erreur, adresse injoignable), il affiche « Service Data indisponible ».
- **Le maintien éveillé** est une option.
  - Avec `DATA_API_KEEPALIVE_MS` supérieur à 0, l'API appelle `/health` toutes les N ms : le serveur Modal ne s'endort pas tant que l'API tourne.
  - Pendant une démo, la valeur conseillée est 240000 (4 min, sous les 5 min de mise en veille).
  - L'option est désactivée par défaut, car chaque minute éveillée consomme les crédits Modal de l'équipe Data.
- **Ce qui ne change pas :**
  - le contrat de notre API (`openapi.yaml`) et `/api/health` (`data: "ok" | "indisponible"`) ;
  - le classement ([0013](0013-assistant-local-ollama.md)) ;
  - le cloisonnement par client ([0008](0008-integration-du-service-data.md), [0011](0011-comptes-de-demo-et-cloisonnement.md)) ;
  - les replis, le radar et CHARK Intelligence.
- **Le contrat du service Data** ([`docs/contrats/data-api.openapi.json`](../contrats/data-api.openapi.json)) est une copie du `/openapi.json` de Modal, formatée par Prettier. Le test `api/test/contract.test.ts` vérifie que les champs lus par l'API y figurent :
  - pour une source de recherche : `document_type`, `text`, `metadata` ;
  - pour le pipeline : `contract_version`, `generated_at`, `projects_fact`, `kpis`.
- **Les données envoyées :**
  - `/search` reçoit le texte du brief, sans identifiant de client ([0020](0020-chark-intelligence-et-north-star.md)) ;
  - `/analytics/refresh` reçoit des lignes pseudonymisées ;
  - rien d'autre ne part vers Modal.

## Conséquences

- Positives :
  - plus d'URL à recopier, plus de poste à garder allumé ;
  - `docker compose up` ([0014](0014-tranche-verticale-docker-compose.md)) n'a plus besoin d'un tunnel ;
  - un client n'attend jamais le service Data plus de 8 s, même quand il dort.
- Négatives, à accepter :
  - **Réveil à froid :** après 5 min sans requête, le serveur met 1 à 2 min à se réveiller. Pendant ce temps, les briefs passent par le repli, et « Actualiser » aussi. Avant une démo, attendez « Service Data prêt » dans le journal, ou activez le maintien éveillé.
  - **Une seule instance :** les requêtes de plusieurs postes passent l'une après l'autre.
  - **URL publique, sans authentification :** on n'y envoie que des données synthétiques ou pseudonymisées, jamais de vraies données client (`AGENTS.md`).
  - **Crédits gratuits de l'équipe Data :** s'ils s'épuisent, le service s'arrête et les replis s'appliquent.
  - **Résultat du pipeline gardé en mémoire :** le service Data perd le résultat de `/analytics/refresh` quand le serveur s'endort. Les instantanés de l'application (`kpi_snapshots`, [0021](0021-pipeline-pandas-et-actualisation-des-kpi.md)) restent la mémoire du tableau de bord. `GET /analytics/snapshot` n'est pas utilisé.
- À revoir si :
  - l'URL change ou les crédits s'épuisent : seul `DATA_API_URL` est à changer ;
  - l'équipe Data garde une instance chaude : le maintien éveillé devient inutile ;
  - le service doit recevoir de vraies données client : il faudra une authentification et un hébergement validés par Givaudan.
