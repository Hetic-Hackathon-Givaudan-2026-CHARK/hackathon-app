# Rétrospective : la collaboration

Équipe : CHARK (thématique 2, plateforme de commande BtoB conversationnelle)
Auteurs : [À toi : prénoms des tech-leads]
Période : du 5 novembre au 3 décembre 2026

> **Mode d'emploi, à supprimer avant le tag `m3` :**
>
> - Les faits datés et les liens sont déjà relevés dans le dépôt (`git log`, `gh pr list`, `gh issue list`). Vérifie-les, corrige-les, complète-les avec tes notes du soir et les décisions prises à l'oral.
> - Les parties `[À toi : …]` sont l'analyse du tech-lead : ta part de responsabilité, tes regrets, tes actions. Elles ne peuvent pas venir d'un relevé.
> - Test final : un autre projet pourrait-il signer ce texte ?

## Le contexte

- **L'équipe :**
  - Tech : [À toi : prénoms].
  - Data/IA (dépôt `equipe10`) : [À toi : prénoms].
  - Product : [À toi : prénoms]. Les tickets produit viennent des comptes `kimberlyasare` et `ndhannahr7-bit`.
- **Ce qui était prévu au départ :**
  - Une plateforme de commande conversationnelle : arômes et parfums, échantillons, réassorts.
  - La Data fournit un service RAG (ADR [0008](../adr/0008-integration-du-service-data.md)).
  - Le Tech fournit l'application et un assistant LLM (ADR [0003](../adr/0003-fournisseur-ia-ollama.md), puis [0006](../adr/0006-fournisseur-ia-assistant-de-commande.md), [0009](../adr/0009-fournisseur-llm-mistral.md) et [0013](../adr/0013-assistant-local-ollama.md)).
  - [À toi : le découpage annoncé, qui fait quoi, le rythme convenu.]

## La chronologie

| Date     | Fait                                                                                                                                                | Lien                                                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 nov.   | Socle qualité : CODEOWNERS, modèle de PR, ESLint, Prettier, hook pre-commit, CI                                                                     | #1, #2, #3                                                                                                                                      |
| 10 nov.  | Livrables M1 : AGENTS.md, OpenAPI, ADR, formulaires de tickets ; trois spikes ouverts (modèle local, séparation Parfums/Arômes, potentiel business) | #6, #7, #8, #9                                                                                                                                  |
| 12 nov.  | Prototype en une journée : schéma et seed tirés des CSV de la Data, API cloisonnée par client, parcours en 5 étapes, `docker compose up`            | #14 à #24                                                                                                                                       |
| 12 nov.  | develop cassé par deux fusions invalides (blocs en double), réparé le jour même                                                                     | #19                                                                                                                                             |
| 12 nov.  | Démo M2                                                                                                                                             | #34, #35, #36                                                                                                                                   |
| 28 nov.  | Reprise : qualification avant l'échantillon, alignement sur le jeu de données Data v2, retours d'échantillon, commandes et réassorts                | #38 à #44                                                                                                                                       |
| 30 nov.  | Front refait sur le prototype haute fidélité, puis CHARK Intelligence en 5 lots (radar, North Star, KPI)                                            | #46, #48 à #52                                                                                                                                  |
| 1er déc. | Service Data hébergé sur Modal ; le même jour, compte Modal désactivé (crédits épuisés), réponses 404                                               | #55, ADR [0022](../adr/0022-service-data-heberge-sur-modal.md)                                                                                  |
| 1er déc. | Décision : pas de LLM côté Tech, l'explication vient du classement                                                                                  | #58, #59, ADR [0023](../adr/0023-pas-de-llm-cote-tech.md)                                                                                       |
| 1er déc. | Déploiement sur Render et Neon                                                                                                                      | #60, #61, #62, ADR [0024](../adr/0024-deploiement.md)                                                                                           |
| 1er déc. | Premiers tickets Product (audit « develop vs prototype V2 ») : barre latérale, thème sombre, trois langues                                          | #64 à #70                                                                                                                                       |
| 2 déc.   | ADR 0025 : l'interface V2 remplace des décisions de l'ADR 0018                                                                                      | #71 à #75                                                                                                                                       |
| 2 déc.   | Repli sur la recherche précalculée, puis pack Data 1.1 embarqué, et démo sur le tunnel ngrok d'un poste Data                                        | #79, #80, #85, #88, ADR [0027](../adr/0027-pack-de-donnees-data-embarque.md), [0028](../adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md) |
| 2 déc.   | Filtre par client côté Data (contrat 2.1.0), demandé depuis le 12 nov.                                                                              | #31, #82, #83, ADR [0026](../adr/0026-cloisonnement-par-client-dans-le-service-data.md)                                                         |
| 2 déc.   | Gel du code prévu par le cours ; 7 PR produit et Data fusionnées le soir                                                                            | #90 à #97                                                                                                                                       |
| 3 déc.   | Démo, puis 6 nouveaux tickets Product et Data le jour même ; tous livrés et déployés à 14 h 30                                                      | #102, #106, #107, #108, #113 → #109 à #116                                                                                                      |

[À toi : ajoute les moments qui ne sont pas dans GitHub : réunions, messages clés, décisions orales, le retour du jury.]

## Avec la Data/IA

**Faits relevés :**

- **Contrat :** la copie du contrat Data est mise à jour à chaque version (2.0.0 le 12 nov. #26, puis 2.1.0 le 2 déc. #83). Un test vérifie que les champs lus par l'API y figurent (`api/test/contract.test.ts`).
- **Cloisonnement :** demandé le 12 nov. (#31), livré par la Data le 2 déc. Entre-temps, l'API filtrait seule les documents des autres clients (`keepForClient`).
- **Hébergement :** Modal le 1er déc., coupé le jour même. Puis un tunnel ngrok sur un poste de l'équipe Data, qui ne répond que si ce poste est allumé.
- **Repli :** le Tech a embarqué le pack de résultats précalculés de la Data (1.0, puis 1.1, puis 1.3), vérifié par son empreinte SHA-256. Les numéros de version ont été demandés par le Tech, parce que le fichier changeait sans changer de numéro.
- **3 décembre :** les tests de compréhension de la Data (`equipe10/docs/TESTS_COMPREHENSION.md`) ont donné le ticket #108, intégré et rejoué en production le jour même : 10 scénarios sur 10.

**Difficultés :** [À toi : quels blocages, combien de temps, pourquoi pas plus court ? Par exemple, entre le 1er déc. (Modal coupé) et le 2 déc. (pack et tunnel), comment la démo tenait-elle ?]

**Ce que j'ai fait :** [À toi : ce que tu as fait pour la Data qui n'était pas prévu (pack embarqué, repli, versions demandées, relecture de leurs PR avec `gh`…). Qu'a-t-elle appris ? Qu'as-tu appris ?]

**Le résultat :** [À toi]

## Avec le Product

**Faits relevés :**

- **Démarrage :** les premiers tickets Product arrivent le 1er déc., soit trois semaines après le M1 (#64 à #70).
- **Dates :** 14 tickets Product entre le 1er et le 3 déc. ; 6 tickets arrivent le jour de la démo.
- **Désaccords tranchés par ADR :**
  - composition en pourcentages, critiquée par le jury et demandée dans #66 puis #106 : écartée (ADR [0025](../adr/0025-interface-v2-barre-laterale-theme-sombre-langues.md), [0036](../adr/0036-curseurs-a-cinq-crans-notes-et-dosage.md)) ;
  - valeur par défaut « 3 » des curseurs (#106) contre départ à la position de la référence ([0032](../adr/0032-curseurs-au-depart-de-la-reference.md)) : départ à la référence gardé ;
  - poids des notes relatifs plutôt qu'indépendants : choisi le 3 déc. ([0036](../adr/0036-curseurs-a-cinq-crans-notes-et-dosage.md)).
- **Fichiers manquants :** des visuels ont été livrés incomplets (« Failed to upload » dans #81 et #107). Biscuit et Pomme Verte Croquante manquent encore.

**Priorités et arbitrages :** [À toi : quand as-tu dû dire non au Product, et comment ? Le gel du code du 2 déc. a-t-il été tenu ?]

## Mes décisions de tech-lead

**Celles qui ont marché :** [À toi, avec une raison. Pistes vérifiables :]

- [ ] les ADR comme lieu de décision (37 au total, dont plusieurs « remplacée par ») ;
- [ ] le repli sur le pack Data dès le 2 déc. ;
- [ ] la CI et le hook pre-commit dès le 5 nov. ;
- [ ] les PR empilées, avec un ordre de fusion annoncé.

**Celles que je regrette :** [À toi, avec une raison. Pistes vérifiables :]

- [ ] le fournisseur d'IA changé quatre fois (0003 → 0006 → 0009 → 0013 → 0023) ;
- [ ] Modal adopté le jour où il a été coupé ;
- [ ] presque tous les commits et PR viennent d'un seul compte : qu'est-ce que ça dit de la répartition du travail Tech ?

## La prochaine fois

Trois actions au plus, concrètes et vérifiables.

1. [À toi]
2. [À toi]
3. [À toi]

## Questions du cours (à traiter dans les sections ci-dessus)

- Quel a été le plus gros blocage, combien de temps, pourquoi pas plus court ?
- Quand avez-vous dû dire non au Product, et comment ?
- Qu'avez-vous fait pour la Data/IA qui n'était pas prévu ? Qu'a-t-elle appris, qu'avez-vous appris ?
- Quel signal avez-vous vu trop tard ?
- Quelle règle de la semaine 1 (tickets, revues, GitFlow) a tenu, laquelle a sauté, et avait-on raison de la laisser ?
