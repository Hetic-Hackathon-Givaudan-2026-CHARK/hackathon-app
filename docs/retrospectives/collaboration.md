# Rétrospective : la collaboration

Équipe : CHARK (thématique 2, plateforme de commande BtoB conversationnelle)
Auteurs : Bryan
Période : du 5 novembre au 3 décembre 2026

## Le contexte

- **L'équipe :**
  - Tech : Bryan.
  - Data/IA (dépôt `equipe10`) : Nadine, Chaima.
  - Product : Kimberly, Hannah.
- **Ce qui était prévu au départ :**
  - Une plateforme de commande avec une IA conversationnelle : arômes et parfums, échantillons, réassorts.
  - L'API Data hébergée sur Modal.
  - Le Product fournit les wireframes et la direction du produit.
  - La Data fournit le jeu de données et la recherche, derrière une API.
  - Le Tech construit l'application et la branche sur l'API Data.

Dans l'ensemble, la collaboration s'est bien passée. Tout le monde y mettait de l'envie, chacun essayait de finir ses tâches le plus tôt possible, et la communication entre les trois pôles était fluide. Je n'ai pas eu de problème de comportement à gérer : l'équipe était motivée du début à la fin.

## La chronologie

| Date     | Fait                                                                                                                                                | Lien                                                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 nov.   | Socle qualité : CODEOWNERS, modèle de PR, ESLint, Prettier, hook pre-commit, CI                                                                     | #1, #2, #3                                                                                                                                      |
| 10 nov.  | Livrables M1 : AGENTS.md, OpenAPI, ADR, formulaires de tickets ; trois spikes ouverts (modèle local, séparation Parfums/Arômes, potentiel business) | #6, #7, #8, #9                                                                                                                                  |
| 12 nov.  | Prototype en une journée : schéma et seed tirés des CSV de la Data, API cloisonnée par client, parcours en 5 étapes, `docker compose up`            | #14 à #24                                                                                                                                       |
| 12 nov.  | develop cassé par deux fusions invalides (blocs en double), réparé le jour même                                                                     | #19                                                                                                                                             |
| 28 nov.  | Reprise : qualification avant l'échantillon, alignement sur le jeu de données Data v2, retours d'échantillon, commandes et réassorts                | #38 à #44                                                                                                                                       |
| 30 nov.  | Front refait sur le prototype haute fidélité, puis CHARK Intelligence en 5 lots (radar, North Star, KPI)                                            | #46, #48 à #52                                                                                                                                  |
| 1er déc. | Service Data hébergé sur Modal                                                                                                                      | #55                                                                                                                                             |
| 1er déc. | Déploiement sur Render et Neon                                                                                                                      | #60, #61, #62, ADR [0024](../adr/0024-deploiement.md)                                                                                           |
| 1er déc. | Premiers tickets Product (audit « develop vs prototype V2 ») : barre latérale, thème sombre, trois langues                                          | #64 à #70                                                                                                                                       |
| 2 déc.   | ADR 0025 : l'interface V2 remplace des décisions de l'ADR 0018                                                                                      | #71 à #75                                                                                                                                       |
| 2 déc.   | Repli sur la recherche précalculée, puis pack Data 1.1 embarqué, et démo sur le tunnel ngrok d'un poste Data                                        | #79, #80, #85, #88, ADR [0027](../adr/0027-pack-de-donnees-data-embarque.md), [0028](../adr/0028-service-data-par-tunnel-ngrok-pour-la-demo.md) |
| 2 déc.   | Filtre par client côté Data (contrat 2.1.0), demandé depuis le 12 nov.                                                                              | #31, #82, #83, ADR [0026](../adr/0026-cloisonnement-par-client-dans-le-service-data.md)                                                         |
| 2 déc.   | Gel du code prévu par le cours ; 7 PR produit et Data fusionnées le soir                                                                            | #90 à #97                                                                                                                                       |

## Avec la Data/IA

**Faits relevés :**

- **Contrat :** la copie du contrat Data est mise à jour à chaque version (2.0.0 le 12 nov. #26, puis 2.1.0 le 2 déc. #83). Un test vérifie que les champs lus par l'API y figurent (`api/test/contract.test.ts`).
- **Cloisonnement :** demandé le 12 nov. (#31), livré par la Data le 2 déc. Entre-temps, l'API filtrait seule les documents des autres clients (`keepForClient`).
- **Hébergement :** Modal le 1er déc., coupé le jour même. Puis un tunnel ngrok sur un poste de l'équipe Data, qui ne répond que si ce poste est allumé.
- **Repli :** j'ai embarqué le pack de résultats précalculés de la Data (1.0, puis 1.1, puis 1.3), vérifié par son empreinte SHA-256. J'ai demandé qu'il porte un numéro de version, parce que le fichier changeait sans que le numéro change.
- **3 décembre :** les tests de compréhension de la Data (`equipe10/docs/TESTS_COMPREHENSION.md`) ont donné le ticket #108, intégré et rejoué en production le jour même : 10 scénarios sur 10.

**Difficultés :** notre plus gros blocage, en tant que groupe, a été la Data. Au départ, on ne savait pas de quoi partir pour constituer nos données, et on attendait des éclaircissements de l'intervenant Data. Ça n'a pas pu aller plus vite, parce que la réponse ne dépendait pas de nous. Côté Tech, j'ai avancé sur ce qu'on avait : le prototype du 12 nov. tourne sur les premiers CSV, puis je l'ai réaligné sur le jeu v2 le 28 nov. (#38 à #44). Le second blocage a été l'hébergement : quand Modal a été coupé, la démo n'a tenu que grâce au pack embarqué et au tunnel ngrok.

**Ce que j'ai fait :** j'ai accompagné l'équipe Data dans sa prise en main de git et du travail sur GitHub (branches, PR, relecture), puis dans l'ouverture de son API par un tunnel ngrok. Elle a appris à coder à plusieurs sur un même dépôt et à exposer un port avec ngrok. De mon côté, j'ai surtout appris à mieux gérer les imprévus : quand le service Data tombait, il fallait trouver un repli dans l'heure plutôt qu'attendre qu'il revienne.

**Le résultat :** le 3 déc., la démo a tourné avec la recherche Data, en direct ou depuis le pack. Le cloisonnement par client est fait par la Data elle-même, et la règle de leur recherche V2.4 est reproduite chez nous quand le service est coupé (ADR [0037](../adr/0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md)).

## Avec le Product

**Faits relevés :**

- **Démarrage :** les premiers tickets Product arrivent le 1er déc., soit trois semaines après le M1 (#64 à #70).
- **Dates :** 14 tickets Product entre le 1er et le 3 déc. ; 6 tickets arrivent le jour de la démo.
- **Désaccords tranchés par ADR :**
  - composition en pourcentages, critiquée par le jury et demandée dans #66 puis #106 : écartée (ADR [0025](../adr/0025-interface-v2-barre-laterale-theme-sombre-langues.md), [0036](../adr/0036-curseurs-a-cinq-crans-notes-et-dosage.md)) ;
  - valeur par défaut « 3 » des curseurs (#106) contre départ à la position de la référence ([0032](../adr/0032-curseurs-au-depart-de-la-reference.md)) : départ à la référence gardé ;
  - poids des notes relatifs plutôt qu'indépendants : choisi le 3 déc. ([0036](../adr/0036-curseurs-a-cinq-crans-notes-et-dosage.md)).
- **Fichiers manquants :** des visuels ont été livrés incomplets (« Failed to upload » dans #81 et #107). Biscuit et Pomme Verte Croquante manquent encore.

**Priorités et arbitrages :** j'ai dû dire non au Product plusieurs fois : sur la connexion SSO, sur un changement de direction de l'UX, et sur des fonctionnalités comme le brief. À chaque fois, j'ai expliqué que c'était hors périmètre et que ça nous aurait pris trop de temps pour la date de la démo. Quand le désaccord portait sur une règle du produit, comme les pourcentages ou les curseurs, je l'ai écrit dans un ADR, pour qu'on puisse relire la raison plus tard. En revanche, je n'ai pas tenu le gel du code du 2 déc. : sept PR ont été fusionnées le soir même, et six tickets ont été livrés le jour de la démo. Tout est passé, mais on a pris un risque qu'on aurait pu éviter.

## Mes décisions de tech-lead

**Celles qui ont marché :**

- **Les ADR comme lieu de décision** (37 au total, dont plusieurs « remplacée par ») : quand le Product ou la Data remettait une décision en cause, on repartait d'un texte daté plutôt que de souvenirs.
- **La CI et le hook pre-commit dès le 5 nov. :** le code non conforme n'est jamais arrivé sur develop, même dans les journées les plus chargées.
- **Le repli sur le pack Data dès le 2 déc. :** sans lui, la démo dépendait d'un poste allumé chez la Data.

**Celles que je regrette :**

- **Le fournisseur d'IA changé quatre fois** (0003 → 0006 → 0009 → 0013 → 0023) : j'aurais dû trancher plus tôt, avec un spike qui mesure, plutôt que de changer de modèle à chaque problème.
- **Le repli prévu trop tard :** j'ai construit le pack après que Modal est tombé, alors qu'un service externe hébergé par une autre équipe devait avoir un repli dès sa première intégration.

**Le signal vu trop tard :** le manque d'intelligence côté commercial. La plateforme permettait de commander, mais elle ne donnait presque rien au commercial pour suivre ses clients et repérer les opportunités. CHARK Intelligence (radar, North Star, KPI) n'est arrivé que le 30 nov. (#48 à #52).

**Les règles de la semaine 1 :** la CI, le hook, les tickets et les PR ont tenu jusqu'au bout. La relecture par une deuxième personne a sauté : j'étais seul côté Tech, et presque toutes les PR ont été fusionnées par moi. develop a d'ailleurs été cassé une fois, le 12 nov. (#19). Avec un seul développeur, c'était difficile à éviter, mais j'aurais pu demander à la Data de relire au moins les PR qui touchaient à leur API.

## La prochaine fois

1. **Fixer avec la Data, dans la première semaine, la source des données et un interlocuteur côté intervenant.** Vérifiable : un premier jeu de données est dans le dépôt avant la fin de la semaine 1.
2. **Livrer le repli d'un service externe avec sa première intégration.** Vérifiable : un test de l'API tourne avec le service coupé dès la PR qui le branche.
3. **Arrêter les tickets Product 24 h avant le gel du code.** Vérifiable : aucun ticket ouvert après cette date n'est fusionné avant la démo ; il part dans la version suivante.
