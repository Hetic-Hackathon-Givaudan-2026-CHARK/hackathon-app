# Rétrospective : l'IA

Équipe : CHARK (thématique 2, plateforme de commande BtoB conversationnelle)
Auteurs : Bryan

## Ce que j'ai appris

**L'IA du produit, côté Data** (dépôt `equipe10`) :

- un RAG : embeddings `qwen3-embedding:4b` et reclassement ;
- un LLM `qwen2.5:3b` pour `/ask` ;
- une évaluation sur 30 cas de référence et 10 cas inédits : MRR 1,000 en recherche V2.3 et V2.4 ;
- un agent de qualification par règles, précompilé en 891 étapes, dans trois langues.

**L'IA du produit, côté Tech, en quatre étapes :**

1. Un LLM pour expliquer les références : Ollama (ADR [0003](../adr/0003-fournisseur-ia-ollama.md)), puis Mistral ([0009](../adr/0009-fournisseur-llm-mistral.md)), puis Ollama `llama3.2:1b` en local ([0013](../adr/0013-assistant-local-ollama.md)).
2. Le 1er déc., plus de LLM côté Tech ([0023](../adr/0023-pas-de-llm-cote-tech.md)) : « Pourquoi cette référence ? » est tirée du classement. Les propositions arrivent en moins d'une seconde, sans prérequis d'IA au déploiement.
3. Le 2 déc., les résultats de l'IA Data sont précalculés et embarqués (pack, [0027](../adr/0027-pack-de-donnees-data-embarque.md)) : la démo garde l'IA même service coupé.
4. Le 3 déc., la compréhension du brief passe par des règles livrées en données (`brief_cues`, [0033](../adr/0033-le-brief-pre-remplit-les-questions-du-pack.md)), pas par un modèle.

Ce que je retiens de cette trajectoire : j'ai commencé par chercher le bon modèle, alors que la vraie question était de savoir si on avait besoin d'un modèle. Un LLM d'un milliard de paramètres, en local, était lent et ses réponses parfois inexploitables (ADR 0023). Le jour où l'explication a été tirée du classement, elle est devenue instantanée et toujours juste. L'équipe Data m'a aussi montré comment juger une IA : avec des cas de référence écrits à l'avance et une mesure (le MRR), pas avec une impression pendant une démo. C'est ce qu'on a fait ensuite avec la recette du #108.

## Ce que j'ai construit pour la Data/IA, ou avec elle

- **Le contrat :** copie versionnée de l'OpenAPI Data, testée (`api/test/contract.test.ts`).
- **Le cloisonnement :** `client_id` envoyé à `/search` (#82), plus un second filtre côté API (`keepForClient`, ADR [0026](../adr/0026-cloisonnement-par-client-dans-le-service-data.md)).
- **Le pack embarqué :** vérifié à l'octet près par son empreinte (`pack.test.ts`), avec un repli à trois niveaux : service, cache, mots du brief.
- **L'hébergement :** réveil d'un service endormi au démarrage (ADR [0022](../adr/0022-service-data-heberge-sur-modal.md)), puis l'en-tête ngrok (ADR [0028](../adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md)).
- **Dans le chat :** une étiquette dit d'où vient la recherche, service en direct ou cache (#104). La règle « jamais en tête » de la recherche V2.4 est reproduite en repli (ADR [0037](../adr/0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md), #114).
- **L'export des faits projet** vers le pipeline Data, pour les KPI de CHARK Intelligence (ADR [0021](../adr/0021-pipeline-pandas-et-actualisation-des-kpi.md)).

Ce qui a le plus servi, c'est le pack embarqué et le test du contrat : le premier a sauvé la démo, le second nous a prévenus à chaque changement de version côté Data. Ce qui était de trop, c'est le temps passé sur l'hébergement Modal, abandonné le jour même.

## Mes nouvelles compétences en IA

Il y a deux semaines, je ne savais pas :

- lire l'évaluation d'une recherche (MRR, cas de référence, cas inédits) ;
- prévoir le repli d'un service d'IA qui peut tomber ;
- cloisonner les données d'un RAG partagé entre plusieurs clients ;
- reconnaître quand des règles suffisent et qu'un LLM n'apporte rien.

## L'IA dans de futurs projets

Je pense que l'IA apporte de la valeur quand la tâche est floue et qu'on peut mesurer le résultat : retrouver la bonne référence à partir d'un brief écrit librement, par exemple, ce que la recherche de la Data fait bien. Elle ne vaut pas son coût quand la réponse peut se calculer : expliquer pourquoi une référence est proposée, alors qu'on connaît déjà le classement. Dans ce cas, le LLM était plus lent, moins fiable et plus lourd à déployer (ADR 0023). Dans un futur projet, je commencerais par écrire la version sans IA, puis j'ajouterais un modèle seulement là où les cas de test montrent qu'il fait mieux.

## L'IA pour coder

**Les outils et le cadre :**

- un agent de code ;
- un fichier `AGENTS.md`, avec ses règles : ADR avant tout changement de composant, « propose un nouvel ADR, puis arrête-toi », pas de `--no-verify`, pas de données clients vers une IA externe ;
- des garde-fous qui ne dépendent pas de l'agent : hook pre-commit, CI (`qualite`, `image`), `main` et `develop` protégées.

**Ce qui a marché :**

- Les décisions qui contredisent un ADR m'ont été remontées au lieu d'être codées : ADR 0032, 0036 et 0037, le 3 déc.
- Les vérifications dans un navigateur ont trouvé des défauts que les tests ne voyaient pas :
  - « null » affiché dans le bloc dosage d'un parfum (#112) ;
  - le nom d'une note masqué par sa sphère agrandie ;
  - le chevron mal placé dans l'accordéon (#115).
- La recette du #108 a été rejouée par script, en direct, en repli, puis en production : 10 scénarios sur 10.

**Ce qui a échoué ou coûté :**

- develop a été cassé par deux fusions invalides (blocs en double), le 12 nov. (#19) ;
- les PR de l'agent sont longues, et je n'ai pas relu chaque ligne avec la même attention, surtout le 3 déc. ;
- l'agent a voulu créer des tickets que je n'avais pas demandés : son mode automatique l'en a empêché ;
- certaines de ses commandes se sont interrompues elles-mêmes (`pkill` sur son propre shell).

Mon bilan : je déléguerais encore la mise en œuvre, les tests et les vérifications dans le navigateur. Je ne déléguerais plus la décision de fusionner : la vitesse de l'agent m'a poussé à fusionner plus vite que je ne relisais.

## Les risques à surveiller, en tech-lead

| Risque                      | Ce que j'ai observé ici                                                                                                                                                                                                                          | Ce que je mettrais en place                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Charge de relecture         | Le 3 déc., quatre PR fusionnées en 47 secondes (#109 à #112, 13 h 57), puis trois en deux minutes (#114 à #116)                                                                                                                                  | Une PR par ticket, de taille limitée, et une relecture par une deuxième personne avant fusion         |
| Fuite de données            | Règle d'`AGENTS.md` : aucune donnée client réelle vers une IA externe ; le service Data, public et sans authentification, ne reçoit que des données synthétiques ou pseudonymisées (ADR [0020](../adr/0020-chark-intelligence-et-north-star.md)) | Garder la règle, et ajouter une authentification au service Data dès qu'il reçoit des données réelles |
| Dépendances inventées       | Aucune dépendance ajoutée sans ADR ; le pack Data est copié et vérifié par empreinte, pas téléchargé                                                                                                                                             | Garder l'ADR obligatoire et vérifier chaque nouveau paquet sur npm avant de l'installer               |
| Dépendance à un fournisseur | Modal coupé le 1er déc. ; tunnel ngrok lié au poste d'un membre de l'équipe Data                                                                                                                                                                 | Un repli testé pour chaque service externe, livré avec sa première intégration                        |
| Érosion des compétences     | Les deux derniers jours, l'agent a écrit presque tout le code ; je relisais plus que je n'écrivais                                                                                                                                               | Écrire moi-même une partie des tickets, et savoir réexpliquer chaque PR avant de la fusionner         |
