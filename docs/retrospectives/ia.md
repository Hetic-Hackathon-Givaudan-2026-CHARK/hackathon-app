# Rétrospective : l'IA

Équipe : CHARK (thématique 2, plateforme de commande BtoB conversationnelle)
Auteurs : [À toi : prénoms des tech-leads]

> **Mode d'emploi, à supprimer avant le tag `m3` :**
>
> - Les faits et les exemples sont relevés dans le dépôt : ADR, PR, tickets, `AGENTS.md`. Les parties `[À toi : …]` sont ton avis argumenté : ni enthousiasme, ni rejet en bloc.
> - Un exemple précis vaut mieux qu'un paragraphe général.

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

[À toi : ce que tu retiens de cette trajectoire. Un modèle de 1 milliard de paramètres comprenait-il un brief (spike #7) ? Qu'est-ce que l'évaluation de la Data t'a appris sur la façon de juger une IA ?]

## Ce que j'ai construit pour la Data/IA, ou avec elle

- **Le contrat :** copie versionnée de l'OpenAPI Data, testée (`api/test/contract.test.ts`).
- **Le cloisonnement :** `client_id` envoyé à `/search` (#82), plus un second filtre côté API (`keepForClient`, ADR [0026](../adr/0026-cloisonnement-par-client-dans-le-service-data.md)).
- **Le pack embarqué :** vérifié à l'octet près par son empreinte (`pack.test.ts`), avec un repli à trois niveaux : service, cache, mots du brief.
- **L'hébergement :** réveil d'un service endormi au démarrage (ADR [0022](../adr/0022-service-data-heberge-sur-modal.md)), puis l'en-tête ngrok (ADR [0028](../adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md)).
- **Dans le chat :** une étiquette dit d'où vient la recherche, service en direct ou cache (#104). La règle « jamais en tête » de la recherche V2.4 est reproduite en repli (ADR [0037](../adr/0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md), #114).
- **L'export des faits projet** vers le pipeline Data, pour les KPI de CHARK Intelligence (ADR [0021](../adr/0021-pipeline-pandas-et-actualisation-des-kpi.md)).

[À toi : ce qui a le plus servi, ce qui était de trop.]

## Mes nouvelles compétences en IA

[À toi : ce que tu ne savais pas faire il y a deux semaines. Pistes : évaluer une recherche (MRR) ; prévoir le repli d'un service d'IA ; cloisonner les données d'un RAG multi-clients ; dire non à un LLM quand des règles suffisent.]

## L'IA dans de futurs projets

[À toi : ton avis argumenté. Quand l'IA apporte-t-elle de la valeur, quand ne vaut-elle pas son coût ? Appuie-toi sur un cas de ce projet, par exemple l'ADR 0023 : l'explication tirée du classement a remplacé un LLM local lent et parfois inexploitable.]

## L'IA pour coder

**Les outils et le cadre :**

- un agent de code ;
- un fichier `AGENTS.md`, avec ses règles : ADR avant tout changement de composant, « propose un nouvel ADR, puis arrête-toi », pas de `--no-verify`, pas de données clients vers une IA externe ;
- des garde-fous qui ne dépendent pas de l'agent : hook pre-commit, CI (`qualite`, `image`), `main` et `develop` protégées.

**Ce qui a marché, avec des exemples :**

- Les décisions qui contredisent un ADR ont été remontées au tech-lead au lieu d'être codées : ADR 0032, 0036 et 0037, le 3 déc.
- Les vérifications dans un navigateur ont trouvé des défauts que les tests ne voyaient pas :
  - « null » affiché dans le bloc dosage d'un parfum (#112) ;
  - le nom d'une note masqué par sa sphère agrandie ;
  - le chevron mal placé dans l'accordéon (#115).
- La recette du #108 a été rejouée par script, en direct, en repli, puis en production : 10 scénarios sur 10.

**Ce qui a échoué ou coûté :** [À toi, avec des exemples. Pistes :]

- [ ] develop cassé par deux fusions invalides (blocs en double), le 12 nov. (#19) ;
- [ ] les PR de l'agent sont longues : relis-tu vraiment chaque ligne ?
- [ ] une demande de l'agent refusée par son mode automatique : création de tickets non demandés ;
- [ ] des commandes de l'agent qui se sont interrompues elles-mêmes (`pkill` sur son propre shell).

[À toi : ton bilan. Qu'est-ce que tu ne délèguerais plus, ou délèguerais davantage ?]

## Les risques à surveiller, en tech-lead

| Risque                      | Ce que j'ai observé ici                                                                                                                                                                                                                          | Ce que je mettrais en place |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Charge de relecture         | Le 3 déc., quatre PR fusionnées en 47 secondes (#109 à #112, 13 h 57), puis trois en deux minutes (#114 à #116)                                                                                                                                  | [À toi]                     |
| Fuite de données            | Règle d'`AGENTS.md` : aucune donnée client réelle vers une IA externe ; le service Data, public et sans authentification, ne reçoit que des données synthétiques ou pseudonymisées (ADR [0020](../adr/0020-chark-intelligence-et-north-star.md)) | [À toi]                     |
| Code non expliqué           | [À toi : un passage que tu ne saurais pas réexpliquer ?]                                                                                                                                                                                         | [À toi]                     |
| Dépendances inventées       | Aucune dépendance ajoutée sans ADR ; le pack Data est copié et vérifié par empreinte, pas téléchargé                                                                                                                                             | [À toi]                     |
| Dépendance à un fournisseur | Modal coupé le 1er déc. ; tunnel ngrok lié au poste d'un membre de l'équipe Data                                                                                                                                                                 | [À toi]                     |
| Érosion des compétences     | [À toi]                                                                                                                                                                                                                                          | [À toi]                     |

[À toi : coche, retire ou ajoute des risques selon ce que tu as réellement vu. Ne recopie pas la liste du cours.]
