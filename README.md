# Hackathon App

**Lien public : <https://hackathon-app-d0tm.onrender.com>** (tableau de bord interne : <https://hackathon-app-d0tm.onrender.com/intelligence>). Après une pause, la première page peut mettre une minute à s'afficher, le temps que le serveur se réveille ([ADR 0024](./docs/adr/0024-deploiement.md)).

Prototype de commande accompagnée pour les petites entreprises clientes de Givaudan (thématique 2) :

- le client décrit son besoin avec ses mots et reçoit trois références expliquées simplement ;
- il affine le profil en suivant un radar sensoriel ([ADR 0019](./docs/adr/0019-radar-et-score-sensoriel.md)) ;
- il confirme que la recommandation lui convient, puis commande un échantillon (offert, facturé ou préparé avec un expert, [ADR 0016](./docs/adr/0016-qualifier-le-projet-avant-l-echantillon.md)) ou demande un expert.

Côté Givaudan, le tableau de bord interne **CHARK Intelligence** suit la North Star et les besoins que le catalogue ne couvre pas ([ADR 0020](./docs/adr/0020-chark-intelligence-et-north-star.md), [ADR 0021](./docs/adr/0021-pipeline-pandas-et-actualisation-des-kpi.md)).

Stack : Node 24, Express 5 (TypeScript), Vite + TypeScript sans framework, PostgreSQL 17 et le service RAG de l'équipe Data, servi pour la démo par son tunnel ngrok et appelé par l'API ([ADR 0008](./docs/adr/0008-integration-du-service-data.md), [ADR 0028](./docs/adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md)). Pas de LLM côté Tech à ce stade : le classement explique chaque référence, et un LLM compatible `/chat/completions` (Ollama) ne se branche que pour les tests ([ADR 0023](./docs/adr/0023-pas-de-llm-cote-tech.md)). Architecture du prototype : [ADR 0007](./docs/adr/0007-architecture-du-prototype.md). Contrat d'API : [`openapi.yaml`](./openapi.yaml).

Pour le détail et la justification des choix techniques, consultez le registre d'architecture : [docs/adr/](./docs/adr/).

---

## 1. Prérequis sur la machine hôte

- **Git**
- **Docker Desktop** (lancé et en cours d'exécution)
- **Visual Studio Code** avec l'extension **[Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)**

Le service Data ne demande rien sur la machine : l'équipe Data le sert depuis un de ses postes, derrière un tunnel ngrok (section 3). Aucun LLM n'est nécessaire ([ADR 0023](./docs/adr/0023-pas-de-llm-cote-tech.md)). Pour tester avec un LLM, installez [Ollama](https://ollama.com) sur la machine hôte (`ollama pull llama3.2:1b`) et renseignez `AI_BASE_URL` et `AI_MODEL` (section 3) ; le conteneur l'appelle par `host.docker.internal:11434`. Sans service Data, le prototype tourne quand même (voir la section 4).

---

## 2. Lancer l'environnement (Dev Container)

1. Clonez le dépôt et ouvrez le dossier dans VS Code :
   ```bash
   git clone git@github.com:Hetic-Hackathon-Givaudan-2026-CHARK/hackathon-app.git
   code hackathon-app
   ```
2. Lorsque l'invite apparaît (ou via `F1` / `Ctrl+Shift+P`), sélectionnez **Dev Containers: Reopen in Container**.
3. VS Code démarre la stack Docker (`compose.yaml`) et s'y connecte.
4. À la création, les dépendances `npm` sont installées et `api/.env` est copié depuis `api/.env.example`.

Tout se fait dans le dev container, jamais sur l'hôte Windows.

---

## 3. Configurer `api/.env`

Le fichier n'est jamais commité. Les valeurs par défaut sont dans [`api/.env.example`](./api/.env.example).

| Variable                     | Rôle                                                                                                                                  | Valeur pour la démo                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `DATABASE_URL`               | Connexion PostgreSQL                                                                                                                  | `postgres://app:app@db:5432/app`                    |
| `AI_BASE_URL`                | Pour les tests seulement : API compatible `/chat/completions`, par exemple Ollama sur l'hôte (`http://host.docker.internal:11434/v1`) | vide : pas de LLM                                   |
| `AI_MODEL`                   | Pour les tests seulement : modèle du LLM (`llama3.2:1b` avec Ollama)                                                                  | vide                                                |
| `AI_API_KEY`                 | Inutile avec Ollama                                                                                                                   | vide                                                |
| `AI_TIMEOUT_MS`              | Attente maximale du LLM, s'il est branché, avant la phrase du classement                                                              | `30000`                                             |
| `DATA_API_URL`               | URL du service Data (tunnel ngrok de l'équipe Data), sans `/docs` ni `/` final                                                        | `https://overture-eccentric-finicky.ngrok-free.dev` |
| `DATA_API_TIMEOUT_MS`        | Délai maximal d'une recherche pour le brief d'un client ; au-delà, repli                                                              | `8000`                                              |
| `DATA_ANALYTICS_TIMEOUT_MS`  | Délai maximal du calcul des KPI par le pipeline Data (« Actualiser »)                                                                 | `30000`                                             |
| `DATA_API_WARMUP_TIMEOUT_MS` | Au démarrage de l'API, délai pour réveiller le service Data (1 à 2 min après 5 min sans requête)                                      | `180000`                                            |
| `DATA_API_KEEPALIVE_MS`      | `/health` toutes les N ms garde éveillé un serveur qui s'endort (Modal) ; inutile avec le tunnel ngrok                                | `0` (désactivé)                                     |
| `COOKIE_SECURE`              | En production seulement : `1` marque le cookie de session `Secure` (HTTPS)                                                            | vide en local                                       |
| `PSEUDONYM_KEY`              | Clé HMAC des pseudonymes de client envoyés au service Data ; sans elle, ils changent à chaque redémarrage                             | `openssl rand -hex 32`                              |
| `DEMO_SHIPPING_DELAY_MS`     | Simulation de démo : délai avant qu'un échantillon commandé passe à « expédié » (0 = jamais)                                          | `6000`                                              |

Le service Data vit dans un dépôt séparé : [Hetic-Hackathon-Givaudan-2026-CHARK/equipe10](https://github.com/Hetic-Hackathon-Givaudan-2026-CHARK/equipe10). Modal, son hébergement depuis le 1er décembre ([ADR 0022](./docs/adr/0022-service-data-heberge-sur-modal.md)), est coupé (crédits épuisés). Pour la démo, l'équipe Data le sert depuis un de ses postes, derrière un tunnel ngrok ([ADR 0028](./docs/adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md)) ; sa documentation Swagger est sur [`/docs`](https://overture-eccentric-finicky.ngrok-free.dev/docs) quand le tunnel répond. Son contrat est copié dans [`docs/contrats/data-api.openapi.json`](./docs/contrats/data-api.openapi.json).

Si votre `api/.env` contient encore l'URL Modal (`…modal.run`), remplacez-la par l'URL du tunnel ci-dessus, puis relancez l'API. Quand le tunnel est coupé, ngrok répond aussitôt une erreur, et l'application passe par le pack de données de l'équipe Data (section 4).

---

## 4. Lancer l'application

### Démonstration : la tranche verticale en une commande

Depuis un terminal de la **machine hôte** (PowerShell ou terminal macOS/Linux), dans le dossier du dépôt, Docker Desktop lancé :

```bash
docker compose up --build
```

Ouvrez ensuite [http://localhost:8080](http://localhost:8080). L'image construit l'API et le front ; l'API sert les deux sur ce port et se connecte à PostgreSQL et au service Data ([ADR 0014](./docs/adr/0014-tranche-verticale-docker-compose.md)). La configuration vient de `api/.env` (section 3) ; sans ce fichier, l'application tourne avec ses replis.

Au premier lancement, PostgreSQL joue `db/init/` : les comptes Léa et Marc et leurs projets de démo sont prêts.

### Développement

Dans un terminal du conteneur :

```bash
npm run dev
```

- **Interface Web :** [http://localhost:5173](http://localhost:5173)
- **API :** [http://localhost:3000](http://localhost:3000)
- **Tableau de bord interne CHARK Intelligence :** [http://localhost:5173/intelligence](http://localhost:5173/intelligence) (avec `docker compose` : [http://localhost:8080/intelligence](http://localhost:8080/intelligence))
- **PostgreSQL :** `localhost:5432` (utilisateur `app`, mot de passe `app`, base `app`)

Après un `git pull` qui ajoute un fichier à `db/init/` (ici `003` à `005`), remettez la base à jour : `npm run db:reset -w api`. Ces scripts sont rejouables : ils s'appliquent aussi à une base existante avec `psql -f`.

Sous Windows, les changements de fichiers ne sont pas toujours détectés dans le conteneur : après un `git pull` ou un changement de branche, arrêtez puis relancez `npm run dev`.

### Parcours de démo

L'interface suit le prototype haute fidélité de l'équipe produit ([ADR 0018](./docs/adr/0018-interface-du-prototype-haute-fidelite.md)) : 6 étapes et un tableau de bord. Depuis sa V2 ([ADR 0025](./docs/adr/0025-interface-v2-barre-laterale-theme-sombre-langues.md)), une barre latérale remplace l'en-tête :

- en haut : « + Nouveau projet », Tableau de bord, Projets enregistrés, Commandes, Parler à un expert ;
- au milieu : les conversations, une par projet. Un clic rouvre le projet à son étape, et « Votre idée » retrace l'échange ;
- en bas : Mode sombre (par défaut, le thème du système), Réglages, et le profil.

Elle se replie en rail d'icônes. Après le choix du compte, le client arrive avec la barre repliée (#102) : le logo la déplie. Sur téléphone, elle s'ouvre en tiroir depuis la barre du haut.

**Langues** (#64) : français par défaut, anglais et allemand, à choisir dans **Réglages**. Le choix est gardé dans le navigateur, et changer de langue ne fait pas quitter l'étape en cours.

- **Interface :** chaque texte passe par `t()`. Le texte français sert de clé, comme avec gettext, et `web/src/i18n/en.ts` et `de.ts` le traduisent. Un test (`web/test/i18n.test.ts`) refuse un texte sans traduction.
- **API :** l'assistant comprend aussi un brief écrit en anglais ou en allemand. L'API rédige dans la langue reçue par `Accept-Language` les explications, « En clair », le radar, la compatibilité, l'offre d'échantillon et les erreurs.
- **Restent en français :** les fiches du catalogue ([ADR 0025](./docs/adr/0025-interface-v2-barre-laterale-theme-sombre-langues.md)) et CHARK Intelligence.

1. Ouvrez [http://localhost:5173](http://localhost:5173) et choisissez **Continuer en tant que Léa** (NutriPeak Foods, `CL-002`).
2. **Univers** : « Taste & Wellbeing » (arômes) ou « Fragrance & Beauty » (parfums) : deux parcours distincts dès le premier écran.
3. **Votre idée** : décrivez le projet à l'assistant, par exemple « Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée, vendue en France ». Il redit ce qu'il a compris (type de produit, marché, volume, échéance), puis pose les questions précises du pack de l'équipe Data pour ce produit fini ([ADR 0030](./docs/adr/0030-questions-du-pack-data-dans-la-conversation.md)) : arrière-goût à masquer, procédé, allergènes… Chaque question a son « Pourquoi cette question ? » et chaque réponse le nombre de références qu'elle laisse. Une question à laquelle la phrase répond déjà n'est pas reposée : « … pour une boisson protéinée pasteurisée, avec un masquant » règle le masquant et le procédé, et l'assistant le redit ([ADR 0033](./docs/adr/0033-le-brief-pre-remplit-les-questions-du-pack.md)). « Autre » fait choisir le produit précis parmi ceux du catalogue (chips, smoothie, crème solaire…, [ADR 0034](./docs/adr/0034-autre-demande-le-produit-precis.md)). L'assistant annonce le résultat (les références qui tiennent toutes les contraintes) ou oriente vers un expert, puis pose les questions de qualification restantes ([ADR 0016](./docs/adr/0016-qualifier-le-projet-avant-l-echantillon.md)) : ici, le volume annuel et le lancement. Les réponses se donnent en un clic. Sous les trois façons de commencer, « Repartir d'une de vos références » propose les produits déjà commandés ou testés par le client.
4. **Propositions** : les références du résultat (trois au plus), classées selon le brief, et la scène de leurs notes. Un brief qui cite une référence (« proche de Pêche Abricot FLV-208 ») la met en tête si elle convient, puis les plus proches au goût ([ADR 0035](./docs/adr/0035-un-produit-cite-passe-en-tete.md)). Chaque carte se lit d'un coup d'œil : le nom et les notes ; ouverte, les tags (naturalité, certifications, statut s'il limite l'échantillon), « En clair », « Pourquoi cette référence ? » et les notes de la fiche. Ni score, ni prix, ni conformité sur la carte : la compatibilité s'affiche à l'affinage, le prix au devis de commande. Le petit assistant accepte un détail (« plutôt pour une gamme bio ») et relance la recherche. Sous son message, une étiquette précise d'où vient la recherche : le service Data en direct, son cache quand il ne répond pas ([ADR 0027](./docs/adr/0027-pack-de-donnees-data-embarque.md)), ou les mots du brief.
5. **Affinage** : trois réglages de style indépendants, à cinq crans chacun, avec un libellé par cran, et la synthèse en direct ([ADR 0036](./docs/adr/0036-curseurs-a-cinq-crans-notes-et-dosage.md)). Chaque note du profil (vanille crémeuse, amande, biscuit…) a aussi son curseur : les notes s'équilibrent entre elles, et la taille de leurs sphères suit leur poids relatif. À côté du score, le **dosage conseillé** : la fourchette de la fiche en %, en g/kg ou en mL/L pour une boisson, et un point de départ qui suit l'intensité demandée, avec la mention d'étiquetage déduite (« Arôme naturel »). Aucune composition n'est affichée. Le marché, le volume et le lancement restent corrigeables, y compris ceux que l'assistant a déduits de la phrase. Sur grand écran (#113), l'écran tient dans la fenêtre : la scène et le radar à gauche, les réglages à droite, chaque colonne avec son propre défilement. Un séparateur règle leur largeur (glisser, flèches, double-clic pour revenir), et la compatibilité se déplie à la demande.
   - Le **radar sensoriel** ([ADR 0019](./docs/adr/0019-radar-et-score-sensoriel.md)) superpose trois tracés : le besoin initial, la référence recommandée et le profil personnalisé.
   - Le **score** dit en points ce que chaque axe apporte. Bouger un curseur met à jour la scène, le radar, le score (« +17 pts ») et le dosage, sans rechargement.
   - La **compatibilité** (application, allergènes, certifications, statut) est affichée à part, en conforme / non conforme, avec ce que la fiche prouve pour chaque réponse aux questions du pack et ses alertes ([ADR 0031](./docs/adr/0031-preuves-alertes-et-radar-tires-du-pack-data.md)), puis l'état « Brief qualifié » : le brief couvre-t-il les causes de retouche des échantillons ? Le radar place la référence selon les mesures de l'équipe Data, et les curseurs partent de cette position tant que le client ne les a pas bougés ([ADR 0032](./docs/adr/0032-curseurs-au-depart-de-la-reference.md)).
6. **Échantillon** : le résumé de la demande, puis la confirmation « Oui, cette recommandation correspond à mon besoin ». Cette confirmation est horodatée et ouvre la demande d'échantillon ([ADR 0020](./docs/adr/0020-chark-intelligence-et-north-star.md)). L'état « Brief qualifié » et les alertes de la référence sont visibles avant la commande.
   - Ensuite, trois choix : l'échantillon (offert, facturé ou expert d'abord selon les réponses), un expert, ou enregistrer le projet.
   - Avec « Vanille Amande » (diffusion restreinte), l'écran oriente vers un expert.
7. **Suivi** : la frise passe à « Expédié » après quelques secondes (simulation de démo). Ouvrez ensuite « Shake mangue passion allégé en sucre » depuis les conversations de la barre latérale. L'historique reprend les vrais retours du jeu de données Data (V1 notée 5/10, V2 notée 7/10). Notez la V3, puis validez-la, ou demandez une V4 : elle coûte 350 €, car V1 à V3 sont incluses d'après la FAQ Data.
8. **Commande et réassort** ([ADR 0017](./docs/adr/0017-commandes-et-reassorts.md)) : une fois la version validée, le suivi propose de commander, avec un devis recalculé à chaque changement (prix de la fiche, remise de 5 % dès 500 kg et de 10 % dès 1 000 kg, quantité minimale, livraison estimée). Dans le **Tableau de bord**, « Mes commandes » reprend les commandes du jeu Data, et « Commander à nouveau » relance un réassort en un clic.
9. **Tableau de bord** : « À suivre » rassemble les notifications proactives, calculées à partir des projets et commandes du client : avis attendu sur un échantillon, version validée à commander, commande en retard, livraison proche et prochain réassort estimé d'après le rythme des commandes passées (Léa : Mangue Passion tous les 75 jours environ, avec la quantité moyenne préremplie). Le compteur à côté de « Tableau de bord », dans la barre latérale, affiche ce qui demande une action.

Pour montrer le cloisonnement ([ADR 0011](./docs/adr/0011-comptes-de-demo-et-cloisonnement.md)) : **Réglages**, **Changer de compte**, puis **Continuer en tant que Marc** (Maison Éclat, `CL-001`). Sa liste de projets est différente, et aucun projet de Léa n'est accessible.

### CHARK Intelligence : le tableau de bord interne

Ouvrez [/intelligence](http://localhost:5173/intelligence) (lien aussi sous l'écran de connexion client), puis **Continuer avec le compte interne** (compte de démo `givaudan`, sans mot de passe).

Ce compte n'ouvre aucune route client, et un compte client reçoit 403 sur `/api/internal/*`.

Le tableau de bord montre :

- la North Star et trois KPI : conversion proposition → échantillon, temps médian avant échantillon, briefs sans référence compatible ;
- la validation de l'échantillon physique, en KPI distinct ;
- l'entonnoir, la carte de chaleur des besoins non couverts (application × famille, par univers), les familles recherchées et le tableau des briefs concernés.

Les filtres (période, univers, application, famille, statut) recalculent tout avec les formules du contrat commun (`web/src/kpi.ts`). La date et la source de l'instantané restent affichées en haut à droite. Les formules sont dans l'[ADR 0020](./docs/adr/0020-chark-intelligence-et-north-star.md).

**Actualiser** exporte les projets de l'application (client pseudonymisé) et appelle le pipeline Pandas de l'équipe Data (`POST {DATA_API_URL}/analytics/refresh`). L'API enregistre ensuite l'instantané.

Si le service Data ne répond pas en 30 s, l'API repart des lignes synthétiques du dernier instantané, sinon du fichier livré `docs/contrats/analytics-snapshot.json`. Elle y ajoute les projets de l'application exportés à l'instant et le signale dans l'encadré de l'instantané ([ADR 0021](./docs/adr/0021-pipeline-pandas-et-actualisation-des-kpi.md)). C'est le cas quand le serveur Modal dort : cliquez de nouveau sur **Actualiser** une fois qu'il est réveillé, quand `/api/health` affiche `data: "ok"`.

**Parcours 1, succès autonome :**

1. Sur `/intelligence`, notez la North Star.
2. Dans un autre onglet, en Léa (arômes), écrivez « Un arôme vanille-caramel sans sucre ajouté pour ma boisson protéinée, vendue en France ».
3. Choisissez une référence marquée « ✓ Compatible avec votre besoin ».
4. À l'affinage, passez « Frais / Gourmand » à « Plutôt gourmand » et « Sucrosité perçue » à « Discrète » : le radar et le score bougent.
5. Validez le brief, confirmez « Cette recommandation correspond à mon besoin », puis commandez l'échantillon, sans expert.
6. Revenez sur `/intelligence` et cliquez **Actualiser** : la North Star augmente.

**Parcours 2, besoin non couvert :**

1. En Marc (parfums), écrivez « Un parfum d'ambiance pour nos bougies, sans allergène à déclarer ».
2. Les trois références sont « non conformes : allergènes ». Le bandeau « Aucune référence ne couvre entièrement votre besoin » propose l'expert en premier : cliquez **Parler à un expert**.
3. Sur `/intelligence`, cliquez **Actualiser** : le besoin apparaît dans la carte de chaleur (Bougie ou parfum d'ambiance × famille) et dans le tableau des briefs, avec la raison « Allergènes » et le badge « application ».

### Comment l'assistant choisit et explique

La recherche sémantique du service Data et les mots du brief classent les références de l'univers ([ADR 0013](./docs/adr/0013-assistant-local-ollama.md)). Sans LLM, « Pourquoi cette référence ? » dit ce que ce classement sait de chaque fiche ([ADR 0023](./docs/adr/0023-pas-de-llm-cote-tech.md)) : son rang dans la recherche, les mots du brief qu'elle reprend (jamais un mot nié, comme « sucre » dans « sans sucre ») et ses applications. Par exemple : « Notre recherche dans le catalogue la place en tête pour votre brief, et sa fiche reprend vos mots « vanille » et « protéinée ». Application prévue : shake protéiné. » Les propositions arrivent en moins d'une seconde.

Avec un LLM branché pour les tests (`AI_BASE_URL`), il rédige cette phrase à la place, si la sienne est valable. Sur un poste sans GPU, comptez alors de 10 à 30 s.

Au démarrage, l'API réveille le service Data ; le journal affiche `Service Data prêt (N s)`, puis `Assistant prêt` si un LLM est branché. Attendez ces lignes avant de commencer une démo.

Le tunnel ngrok du service Data ne répond que lorsque le poste de l'équipe Data est allumé et connecté ([ADR 0028](./docs/adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md)). Le réveil au démarrage a son propre délai (`DATA_API_WARMUP_TIMEOUT_MS`, 3 min). Au-delà, le journal affiche `Service Data en cours de réveil`. Un client n'attend jamais : sa recherche garde ses 8 s, puis passe par le pack de données ([ADR 0027](./docs/adr/0027-pack-de-donnees-data-embarque.md)).

Avant une démo, vérifiez avec l'équipe Data que son poste reste allumé : `/api/health` affiche `data: "ok"` quand le tunnel répond.

### Si le service Data, ou le LLM de test, ne répond pas

La démo continue ([ADR 0012](./docs/adr/0012-repli-propositions-figees.md)) :

- sans service Data, l'API reprend la réponse de `/search` précalculée par l'équipe Data pour le brief le plus proche. Le pack de données [`docs/contrats/chark_data_pack.json`](./docs/contrats/chark_data_pack.json) (version 1.3, [ADR 0027](./docs/adr/0027-pack-de-donnees-data-embarque.md)) en contient 362, en français, anglais et allemand, dont les deux parcours et les projets de démo. La réponse est filtrée pour le client comme une vraie réponse, et le journal affiche `Recherche Data reprise du cache`. Comme la recherche en direct, le repli ne met pas en tête une référence qui contredit une contrainte du client (allergène, certification) quand une référence conforme existe ([ADR 0037](./docs/adr/0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md)) ;
- sans brief proche dans le pack (brief sans rapport), le classement repose sur les mots du brief, et la phrase « Pourquoi » ne cite que les mots repris par la fiche ;
- avec un LLM branché mais arrêté, chaque carte garde la phrase du classement.

Au démarrage, le journal de l'API affiche `Pack de données Data 1.1 : 362 recherches précalculées`. Pour chaque brief, il indique `Explications tirées du classement`, ou `Assistant : N/3 explications` avec un LLM. `/api/health` renvoie `data: "ok"` ou `"indisponible"`. Pour ne pas attendre `AI_TIMEOUT_MS` quand Ollama est arrêté, videz `AI_BASE_URL`.

### Ce qui est simulé

- **Le paiement** : un échantillon « facturé » n'est pas encaissé, seule la condition (`sample_terms`) est enregistrée ; une commande est enregistrée sans paiement ni ERP, et ses statuts n'avancent pas tout seuls.
- **L'expédition** : après « Commander mon échantillon », le projet passe à « Expédié » au bout de quelques secondes (`DEMO_SHIPPING_DELAY_MS`). Il n'y a pas de logistique derrière. L'écran le dit sous la frise.
- **La demande d'expert** : le projet passe à « Expert demandé », mais personne n'est prévenu. L'écran le dit aussi.
- **La connexion** : deux comptes clients de démo (Léa, Marc) et un compte interne (`givaudan`), sans mot de passe. Le cloisonnement, lui, est réel : chaque requête SQL filtre par client, et une session est soit client, soit interne ([ADR 0011](./docs/adr/0011-comptes-de-demo-et-cloisonnement.md), [ADR 0020](./docs/adr/0020-chark-intelligence-et-north-star.md)).
- **Les données synthétiques du tableau de bord** : les lignes `source = "synthetic"` viennent du jeu généré par l'équipe Data. Elles portent le badge « synthétique » ; seules les lignes « application » sont des parcours faits dans ce prototype.
  - Depuis le 2026-12-01, le service Data expose `/analytics/refresh` (contrat 1.0) : « Actualiser » fusionne les 100 projets synthétiques et ceux de l'application. S'il ne répond pas, le tableau de bord repart de l'instantané livré dans `docs/contrats/analytics-snapshot.json`.
- **Le score sensoriel** : un indicateur d'aide à la décision, sans validation scientifique. Ses positions viennent d'un lexique documenté (`api/src/lexicon.ts`), et ses poids sont des hypothèses à étalonner ([ADR 0019](./docs/adr/0019-radar-et-score-sensoriel.md)).
- **Les données** : 100 % fictives, générées à partir des CSV de l'équipe Data (10 clients, 30 références, 12 projets, 17 échantillons, 10 commandes). Le catalogue et les comptes sont dans PostgreSQL ; l'historique (projets, échantillons, commandes) est lu dans le service Data, filtré par client.
- **L'envoi d'un brief PDF** : le bouton est affiché mais désactivé.
- **Les replis** : sans service Data, la recherche vient du pack de données de l'équipe Data, sinon le classement repose sur les mots du brief ; sans rang dans la recherche ni mot repris, l'explication vient de la fiche ([ADR 0012](./docs/adr/0012-repli-propositions-figees.md), [ADR 0023](./docs/adr/0023-pas-de-llm-cote-tech.md)).

### Données de test

Le schéma et le seed de `db/init/` ne sont joués qu'au premier démarrage de PostgreSQL. Pour repartir d'une base propre avant une démo (efface tous les projets créés) :

```bash
npm run db:reset -w api
```

Le seed est généré à partir des CSV de l'équipe Data, pour que les identifiants (`CL-…`, `PR-…`) soient les mêmes des deux côtés :

```bash
git clone https://github.com/Hetic-Hackathon-Givaudan-2026-CHARK/equipe10 .scratch/equipe10
npm run db:generate-seed -w api
```

### Production : Render et Neon

La démo est en ligne sur <https://hackathon-app-d0tm.onrender.com>, hébergée par Render (image Docker), avec PostgreSQL chez Neon ([ADR 0024](./docs/adr/0024-deploiement.md)). Render redéploie à chaque fusion sur `main` ; pour revenir en arrière, « Rollback » dans sa console.

- **Variables, dans la console Render (jamais dans l'image) :** `DATABASE_URL` (Neon, avec `sslmode=require`), `DATA_API_URL`, `PSEUDONYM_KEY` (propre à la production), `NODE_ENV=production`, `COOKIE_SECURE=1`. Contrôle de santé : `/api/health`.
- **Base :** `db/init/` n'est pas joué sur une base managée. Une seule fois, dans l'ordre : `psql "$DATABASE_URL" -f db/init/001-schema.sql`, puis `002` à `005`. Si le port 5432 est bloqué, collez les scripts dans l'éditeur SQL de la console Neon.
- **Avant une démo :** ouvrez le lien et `/api/health` 10 minutes avant. Render et Neon se mettent en veille sans visite ; le tunnel du service Data dépend du poste de l'équipe Data.
- **Image :** `docker build -t app-prod .` ; la CI (job `image`) vérifie qu'elle ne contient ni secret ni fichier `.env`, et qu'elle ne tourne pas en root.

---

## 5. Vérifier la chaîne complète

1. **API, base et service Data :** [http://localhost:3000/api/health](http://localhost:3000/api/health) doit répondre `{"status":"ok", "db": "…", "data": "ok"}` (`"indisponible"` si le service Data est injoignable, ou s'il dort : il répond en moins d'une seconde une fois réveillé).
2. **Session et cloisonnement :**
   ```bash
   curl -c lea.txt -X POST localhost:3000/api/session -H 'Content-Type: application/json' -d '{"account":"lea"}'
   curl -b lea.txt localhost:3000/api/projects     # les 3 projets de démo de Léa
   curl -c marc.txt -X POST localhost:3000/api/session -H 'Content-Type: application/json' -d '{"account":"marc"}'
   curl -b marc.txt localhost:3000/api/projects/0b6f3a52-8c1d-4e7a-9f20-000000000201   # projet de Léa : 404
   ```
3. **Assistant :** déroulez le parcours de démo ci-dessus et regardez le journal de l'API.
4. **Tests :** `npm test`, dans le conteneur, avec la base démarrée. Il lance `node:test` avec `tsx`, sans dépendance de plus. Les tests couvrent :
   - radar et score ;
   - classement et phrase « Pourquoi cette référence ? » ;
   - compatibilité ;
   - formules des KPI et filtres ;
   - cloisonnement (403 croisés, aucune fuite entre clients) ;
   - les deux parcours de démo de bout en bout, avec un faux service Data qui respecte le contrat.

   Ils suppriment ce qu'ils créent. La CI les lance avec un service PostgreSQL 17. Les 12 cas de `docs/contrats/filter_cases.json` et l'instantané `docs/contrats/analytics-snapshot.json`, livrés par l'équipe Data, vérifient que le tableau de bord retrouve exactement les KPI calculés par Pandas.

5. **Accès interne :**
   ```bash
   curl -b lea.txt -o /dev/null -w '%{http_code}\n' localhost:3000/api/internal/kpi   # 403 : session client
   curl -c gv.txt -X POST localhost:3000/api/internal/session -H 'Content-Type: application/json' -d '{"account":"givaudan"}'
   curl -b gv.txt -o /dev/null -w '%{http_code}\n' localhost:3000/api/projects       # 403 : session interne
   ```

---

## 6. Workflow de contribution (GitFlow & Qualité)

- **Branche principale de travail :** `develop`
- **Branches protégées :** les push directs sur `main` et `develop` sont refusés par les règles du dépôt.
- **Pour toute contribution :**
  1. Créez une branche dédiée : `git checkout -b feature/ma-fonctionnalite develop`
  2. Si l'API change, modifiez d'abord `openapi.yaml`, dans la même PR.
  3. Validez le code localement :
     ```bash
     npm run lint
     npm run format:check
     npm run build
     ```
  4. Committez vos modifications (le hook Husky `pre-commit` bloque tout code non conforme).
  5. Poussez votre branche et ouvrez une Pull Request vers `develop`.
  6. La PR ne peut être fusionnée que si le check CI (`qualite`) est au vert.
