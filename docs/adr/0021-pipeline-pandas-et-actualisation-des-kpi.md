# 0021. Les KPI viennent du pipeline Pandas de l'équipe Data, actualisés à la demande et conservés en instantanés

- Statut : acceptée
- Date : 2026-11-30
- Décideurs : équipes Tech et Data (décisions transmises par Bryan le 2026-11-30)

## Contexte

Le tableau de bord CHARK Intelligence ([0020](0020-chark-intelligence-et-north-star.md)) a besoin de deux sources :

- les **projets de l'application** (événements, compatibilité, versions d'échantillon), qui vivent dans PostgreSQL ;
- un **historique synthétique** plus large, généré et nettoyé par l'équipe Data avec Pandas (dépôt `equipe10`).

Les deux équipes ont fixé un contrat commun : une ligne `projects_fact` par projet, des formules de KPI et des filtres ([`docs/contrats/analytics-contrat.md`](../contrats/analytics-contrat.md)).

Constat du 2026-11-30 : le service Data est déployé sur Modal, à une adresse stable (commit `a70d267`). Il n'expose pas encore `/analytics/refresh`, et l'équipe Data n'a livré ni `filter_cases.json` ni instantané de référence.

Mise à jour du 2026-12-01 : l'équipe Data a déployé `/analytics/refresh` et `/analytics/snapshot` au format d'échange 1.0 de ce dépôt (`equipe10`, PR #9), et livré `filter_cases.json` (12 cas, 100 lignes) et un instantané, ajoutés dans `docs/contrats/`. L'entonnoir est cumulatif ([0020](0020-chark-intelligence-et-north-star.md)).

## Options

1. **Le pipeline Data calcule ; l'API exporte, l'appelle et garde des instantanés (retenue).**
2. **L'API calcule tout en SQL :** aucune dépendance au service Data, mais pas d'historique synthétique, pas de contrôle de qualité, et le travail de l'équipe Data refait en double.
3. **Le service Data lit directement la base de l'application :** pas d'export à écrire, mais il verrait des données client non pseudonymisées et dépendrait de notre schéma.

## Décision

Nous choisissons l'option 1.

### Le bouton « Actualiser »

`POST /api/internal/kpi/refresh` (session interne obligatoire) :

1. L'API exporte les projets de l'application au format `projects_fact`, à partir de `projects`, `project_events` et `sample_versions`. Chaque ligne est marquée `source = "app"` et porte un `client_id` pseudonymisé.
2. Elle appelle `POST {DATA_API_URL}/analytics/refresh` avec l'enveloppe décrite dans le contrat. Le délai maximal est `DATA_ANALYTICS_TIMEOUT_MS`, 30 s par défaut : un calcul est plus long qu'une recherche.
3. Elle enregistre la réponse dans `kpi_snapshots` (JSONB, horodaté, table créée par `db/init/005-instantanes-kpi.sql`) et la renvoie au tableau de bord.

`GET /api/internal/kpi` renvoie le dernier instantané, sans appeler le service Data.

### Si le service Data ne répond pas

- L'API repart du dernier instantané en base, sinon de l'instantané livré dans le dépôt (`docs/contrats/analytics-snapshot.json`, fourni par l'équipe Data).
- Précision d'application : elle en garde les lignes synthétiques et remplace les lignes de l'application par l'export qu'elle vient de faire. Ces lignes portent le signalement `exported_without_pipeline`. Sans cela, un parcours de démonstration n'apparaîtrait dans les KPI qu'une fois le service Data revenu.
- Le résultat est enregistré comme instantané de repli (`source = "app_export"`), avec la date et la source de sa base.
- Sans aucune base, le tableau de bord ne montre que les projets de l'application.
- La date et la source de l'instantané sont toujours affichées.

### Les filtres

Les filtres (période, univers, application, famille, statut) s'appliquent dans le navigateur, sur les lignes de l'instantané. Le module pur `web/src/kpi.ts` recalcule les KPI avec exactement les formules du contrat. Sans filtre, ce recalcul doit donner les KPI renvoyés par le pipeline : le tableau de bord affiche si les deux concordent.

### Les tests

- `npm test` lance `node:test` avec `tsx`, déjà présents dans le dépôt : aucune dépendance ajoutée.
- La CI enchaîne lint, format, build puis tests, avec un service PostgreSQL 17 pour les tests de cloisonnement et d'actualisation.
- Les cas de `filter_cases.json`, fournis par l'équipe Data, sont rejoués contre `kpi.ts`. Tant que le fichier manque, ce test est sauté avec un message explicite.

## Conséquences

- Positives : une seule définition des KPI, partagée par les deux équipes ; la démonstration survit à une coupure du service Data ; les instantanés gardent l'historique des actualisations.
- Négatives, à accepter : en repli, les lignes de l'application ne passent pas par le nettoyage Pandas ; les KPI sont recalculés côté navigateur pour les filtres.
- À revoir si : l'équipe Data publie `/analytics/refresh` avec une autre enveloppe (on suit la sienne) ; ou si le volume de lignes rend le filtrage dans le navigateur trop lent.
