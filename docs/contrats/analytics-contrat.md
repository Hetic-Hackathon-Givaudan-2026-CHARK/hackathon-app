# Contrat commun Data ↔ Tech : `projects_fact` et KPI

Ce fichier recopie le contrat commun des deux équipes, tel quel. Il ne se modifie pas sans prévenir l'autre équipe. Les décisions qui l'appliquent sont dans les ADR [0020](../adr/0020-chark-intelligence-et-north-star.md) et [0021](../adr/0021-pipeline-pandas-et-actualisation-des-kpi.md).

## Contrat commun (texte des deux équipes)

Une ligne = un projet. Colonnes de `projects_fact` :

- `project_id` (texte), `source` (`"synthetic"` | `"app"`), `is_synthetic` (bool), `client_id` (texte, pseudonyme pour les projets app)
- `created_at` (ISO 8601 UTC), `universe` (`"flavor"` | `"fragrance"`), `application` (texte), `family_requested` (texte ou null), `status` (texte, statuts de l'application : draft, brief_validated, sample_preparing, shipped, testing, validated, ordered, expert_requested)
- `brief` (texte)
- `has_compatible_reference` (bool) : au moins une référence proposée respecte l'univers, l'application, les allergènes, les certifications et un statut non restreint
- `unmet_reason` (null | `"no_match"` | `"allergen"` | `"certification"` | `"application"` | `"status"`) : raison principale quand `has_compatible_reference` = false
- `recommendation_confirmed_at` (ISO ou null) : le client a confirmé explicitement que la recommandation lui convient
- `sample_requested_at` (ISO ou null)
- `expert_requested` (bool) : une assistance humaine a été demandée à un moment du projet
- `time_to_sample_hours` (nombre ou null) = `sample_requested_at` − `created_at`, en heures
- `sample_feedback_decision` (null | `"validate"` | `"modify"`), `sample_feedback_score` (0–10 ou null) : avis sur la première version d'échantillon physique
- `data_quality_flags` (liste de textes), `excluded_from_kpi` (bool)

KPI (calculés sur les lignes non exclues, après filtres) :

- `north_star` = nombre de projets avec `recommendation_confirmed_at` non nul ET `sample_requested_at` non nul ET `recommendation_confirmed_at` ≤ `sample_requested_at` ET `expert_requested` = false, divisé par le nombre de projets (projets initiés)
- `proposal_to_sample` = projets avec `sample_requested_at` non nul / projets avec `has_compatible_reference` = true
- `median_time_to_sample_hours` = médiane de `time_to_sample_hours` (valeurs non nulles)
- `no_compatible_reference_rate` = projets avec `has_compatible_reference` = false / projets
- `sample_validation_rate` (KPI distinct de la North Star) = projets avec `sample_feedback_decision` = `"validate"` / projets avec un avis
- `funnel` : initiés → référence compatible → recommandation confirmée → échantillon demandé → échantillon validé (cumulatif : chaque étape exige la précédente)
- `unmet_heatmap` : comptage des projets sans référence compatible par application × `family_requested`, séparé par univers
- `families_requested` : comptage par `family_requested` et univers

Filtres : période (sur `created_at`), univers, application, famille, statut. Un taux dont le dénominateur vaut 0 renvoie null, jamais 0.

## Échange HTTP, version 1.0 (validée par l'équipe Data le 2026-12-01)

Le contrat ci-dessus fixe les colonnes et les formules ; cette section fixe l'échange HTTP. L'équipe Data l'a implémenté et déployé sur Modal le 2026-12-01 (dépôt `equipe10`, PR #9). Sa réponse garde aussi, en alias, ses anciens champs `projects`, `kpi` et `quality`, que l'application ignore.

### `POST {DATA_API_URL}/analytics/refresh`

Requête, envoyée par l'API de l'application (`application/json`) :

```json
{
  "contract_version": "1.0",
  "exported_at": "2026-11-30T14:02:00Z",
  "projects_fact": [
    {
      "project_id": "0b6f3a52-8c1d-4e7a-9f20-000000000201",
      "source": "app",
      "is_synthetic": false,
      "client_id": "app-3f9c1a7e52b0",
      "created_at": "2026-10-10T08:30:00Z",
      "universe": "flavor",
      "application": "Boisson protéinée",
      "family_requested": "Fruité",
      "status": "testing",
      "brief": "Une version allégée en sucre de notre shake mangue-passion…",
      "has_compatible_reference": true,
      "unmet_reason": null,
      "recommendation_confirmed_at": null,
      "sample_requested_at": "2026-10-12T09:00:00Z",
      "expert_requested": false,
      "time_to_sample_hours": 48.5,
      "sample_feedback_decision": "modify",
      "sample_feedback_score": 5,
      "data_quality_flags": ["legacy_without_events"],
      "excluded_from_kpi": false
    }
  ]
}
```

Seules les lignes de l'application sont envoyées (`source = "app"`). Leur `client_id` est un pseudonyme (HMAC-SHA256, préfixe `app-`) : jamais un identifiant `CL-…` ni un nom.

Réponse attendue (`200`), qui est aussi le format de `docs/contrats/analytics-snapshot.json` :

```json
{
  "contract_version": "1.0",
  "generated_at": "2026-11-30T14:02:05Z",
  "projects_fact": [],
  "kpis": {
    "north_star": 0.21,
    "proposal_to_sample": 0.64,
    "median_time_to_sample_hours": 2.5,
    "no_compatible_reference_rate": 0.12,
    "sample_validation_rate": 0.58,
    "funnel": [
      { "stage": "initiated", "count": 120 },
      { "stage": "compatible_reference", "count": 106 },
      { "stage": "recommendation_confirmed", "count": 41 },
      { "stage": "sample_requested", "count": 68 },
      { "stage": "sample_validated", "count": 22 }
    ],
    "unmet_heatmap": [
      {
        "universe": "fragrance",
        "application": "Bougie ou parfum d’ambiance",
        "family_requested": "Boisé",
        "count": 4
      }
    ],
    "families_requested": [
      { "universe": "flavor", "family_requested": "Gourmand", "count": 31 }
    ]
  }
}
```

- `projects_fact` contient toutes les lignes après le pipeline : les lignes synthétiques et les lignes de l'application, nettoyées. Les valeurs de l'exemple sont illustratives.
- `kpis` est facultatif : le tableau de bord recalcule les KPI avec les mêmes formules (`web/src/kpi.ts`). Quand il est présent, le tableau de bord vérifie que les deux calculs concordent.
- `funnel` est cumulatif : chaque étape ne compte que les projets qui ont aussi rempli toutes les étapes précédentes (référence compatible, puis recommandation confirmée, puis échantillon demandé, puis échantillon validé).
- Le service Data conserve tels quels les pseudonymes `app-…` et les `data_quality_flags` envoyés par l'application.
- Les lignes synthétiques reprennent les identifiants du catalogue (`CL-…`). À la réception, l'API de l'application les remplace par un pseudonyme `syn-…` (HMAC avec `PSEUDONYM_KEY`) : aucune route interne n'expose un identifiant `CL-…`, et un client synthétique ne peut pas être confondu avec un compte de démo (`CL-002` est aussi Léa).
- `family_requested` à `null` est compté comme une famille « non précisée ».

### Période

Un filtre de période `{ "from": "2026-10-01", "to": "2026-10-31" }` garde les lignes dont `created_at` est au moins le 1er octobre à 00:00 UTC et avant le 1er novembre à 00:00 UTC : les deux bornes sont des jours inclus.

### `filter_cases.json`

Cas de test fournis par l'équipe Data (12 cas, 100 lignes, livrés le 2026-12-01 dans `docs/contrats/filter_cases.json`), rejoués par `npm test` contre `web/src/kpi.ts`. L'instantané de secours `docs/contrats/analytics-snapshot.json` (100 lignes synthétiques, sans projet de l'application) est vérifié de la même façon, entonnoir compris :

```json
{
  "contract_version": "1.0",
  "rows": [],
  "cases": [
    {
      "name": "Arômes, octobre",
      "filters": {
        "period": { "from": "2026-10-01", "to": "2026-10-31" },
        "universe": "flavor",
        "application": null,
        "family": null,
        "status": null
      },
      "expected": { "north_star": 0.25, "proposal_to_sample": null }
    }
  ]
}
```

Sans `rows`, les cas portent sur les lignes de `analytics-snapshot.json`. Les valeurs attendues sont comparées à 10⁻⁶ près ; `null` doit valoir `null`.
