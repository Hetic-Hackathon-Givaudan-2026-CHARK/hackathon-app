# 0020. La North Star compte les recommandations confirmées avant l'échantillon, sans expert ; un tableau de bord interne la suit

- Statut : acceptée ; en repli, une contrainte du client peut changer la première proposition, [0037](0037-en-repli-les-contraintes-du-client-tiennent-la-tete.md)
- Date : 2026-11-30
- Décideurs : équipes Tech et Data (décisions transmises par Bryan le 2026-11-30)

## Contexte

Le critère de succès du pitch, salué par le jury, est « moins de 3 minutes pour lancer une demande d'échantillon en autonomie ». Constance a soulevé le risque inverse : des échantillons demandés sans être qualifiés coûtent cher, et la plateforme déplacerait le problème au lieu de le résoudre. Il faut donc mesurer deux choses distinctes :

- l'autonomie, c'est-à-dire un client qui reconnaît la bonne référence avant de demander l'échantillon, sans aide ;
- la qualité, c'est-à-dire l'échantillon physique validé après test.

L'application ne garde aujourd'hui que l'état courant d'un projet. On ne sait ni quand le client a vu ses propositions, ni s'il les jugeait pertinentes, ni si une référence compatible existait. Les équipes Givaudan n'ont aucune vue d'ensemble.

## Options

1. **North Star = projets dont la recommandation a été confirmée avant la demande d'échantillon, sans assistance humaine, sur les projets initiés (retenue).**
2. **North Star = échantillons validés :** la qualité finale, mais connue des semaines plus tard et dépendante des tests du client. C'est un bon indicateur de qualité, pas d'autonomie.
3. **Nombre d'échantillons demandés :** facile à compter, mais il pousse exactement le coût que le jury craint.

## Décision

Nous choisissons l'option 1. La validation de l'échantillon physique (`sample_versions.decision = 'validate'`) reste un indicateur **distinct**, affiché à côté, jamais fusionné avec la North Star.

### La confirmation du client

- À l'étape Échantillon, le client confirme explicitement : « Cette recommandation correspond à mon besoin ». La demande d'échantillon s'active ensuite. La demande d'expert reste possible sans confirmation.
- Route `POST /api/projects/{id}/confirm-recommendation`. Elle enregistre l'horodatage `projects.recommendation_confirmed_at` et un événement `recommendation_confirmed`.
- La confirmation tombe si la référence choisie change ou si les propositions sont relancées.
- L'API ne refuse pas une demande d'échantillon sans confirmation : les projets existants et les appels actuels continuent de fonctionner. Ils ne comptent simplement pas dans la North Star.

### Les événements

Table `project_events (project_id, type, at, payload JSONB)`, créée par `db/init/003-evenements-projet.sql`. Le script est rejouable : il marche après `npm run db:reset -w api` et sur une base existante. L'API écrit un événement à chaque moment clé :

| Type                       | Quand                                                                              | Contenu (`payload`)                |
| -------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| `created`                  | création du projet                                                                 | univers, application               |
| `propositions_shown`       | propositions affichées (création ou relance)                                       | références, références compatibles |
| `no_compatible_reference`  | aucune référence proposée n'est compatible (création, relance, nouvelles réponses) | `unmet_reason`, critères en échec  |
| `recommendation_confirmed` | confirmation du client                                                             | référence confirmée                |
| `sample_requested`         | demande d'échantillon                                                              | conditions (offert ou facturé)     |
| `expert_requested`         | demande d'expert                                                                   | écran d'origine                    |
| `sample_feedback`          | avis sur une version                                                               | version, note, décision            |

Les projets créés avant cette table n'ont pas d'événements. L'export les reconstitue à partir des versions d'échantillon et le signale dans `data_quality_flags` ([0021](0021-pipeline-pandas-et-actualisation-des-kpi.md)).

### La compatibilité, après le classement

Le classement ([0013](0013-assistant-local-ollama.md)) ne change pas. Ensuite, `api/src/compatibility.ts` évalue chaque référence proposée sur cinq critères :

- **univers** : la référence appartient à l'univers du projet ;
- **application** : ses applications couvrent le produit du client. Ce produit vient de la conversation (`application`), sinon des mots du brief ; inconnu, le critère n'est pas exigé ;
- **allergènes** : elle respecte les exigences du brief et des réponses (« peu d'allergènes à déclarer », « sans lactose », « sans fruits à coque »…) ;
- **certifications** : elle porte celles demandées (vegan, halal, casher, bio, Ecolabel) ;
- **statut** : elle n'est pas en diffusion restreinte.

Un critère sans exigence du client est conforme. Le résultat s'affiche à part du radar ([0019](0019-radar-et-score-sensoriel.md)), en « conforme » ou « non conforme », avec la raison.

Si aucune référence n'est compatible :

- les propositions restent affichées, sans régression ;
- l'écran signale le besoin non couvert et propose l'expert en premier ;
- l'expert peut alors être demandé depuis le brouillon ;
- l'API enregistre `no_compatible_reference` avec `unmet_reason`.

`unmet_reason` est le critère en échec sur le plus grand nombre de références proposées. À égalité, l'ordre de priorité est allergène, certification, application, statut. `no_match` est réservé au cas où aucune référence n'est proposée.

### Les indicateurs

Ils sont définis par le contrat commun Data ↔ Tech ([`docs/contrats/analytics-contrat.md`](../contrats/analytics-contrat.md)). Ils se calculent sur les lignes `projects_fact` non exclues (`excluded_from_kpi = false`), après filtres. Un taux dont le dénominateur vaut 0 renvoie `null`, jamais 0.

- **North Star** (`north_star`) = projets avec `recommendation_confirmed_at` et `sample_requested_at` renseignés, `recommendation_confirmed_at ≤ sample_requested_at` et `expert_requested = false`, ÷ projets.
- **Conversion proposition → échantillon** (`proposal_to_sample`) = projets avec `sample_requested_at` renseigné ÷ projets avec `has_compatible_reference = true`.
- **Temps médian avant échantillon** (`median_time_to_sample_hours`) = médiane des `time_to_sample_hours` renseignés. Avec un nombre pair de valeurs, c'est la moyenne des deux valeurs centrales ; sans valeur, `null`.
- **Briefs sans référence compatible** (`no_compatible_reference_rate`) = projets avec `has_compatible_reference = false` ÷ projets.
- **Validation de l'échantillon physique** (`sample_validation_rate`, distinct) = projets avec `sample_feedback_decision = "validate"` ÷ projets avec un avis.
- **Entonnoir** (`funnel`) : projets initiés, avec une référence compatible, avec une recommandation confirmée, avec un échantillon demandé, puis avec un échantillon validé. L'entonnoir est cumulatif : chaque étape ne compte que les projets qui ont aussi rempli toutes les étapes précédentes, donc les effectifs ne peuvent que baisser. Lecture confirmée avec l'équipe Data le 2026-12-01 (contrat 1.0, voir [le contrat](../contrats/analytics-contrat.md)).
- **Besoins non couverts** (`unmet_heatmap`) : projets sans référence compatible, comptés par application × `family_requested`, séparément pour chaque univers.
- **Familles recherchées** (`families_requested`) : projets comptés par `family_requested` et univers.

Les filtres portent sur la période (`created_at`), l'univers, l'application, la famille et le statut. Arômes et parfums ne sont jamais mélangés dans une même série de graphique.

### L'accès interne

- Un compte interne Givaudan, distinct des clients : table `staff`, compte de démo `givaudan`. Une session porte soit un client, soit un membre de l'équipe, jamais les deux (`sessions.staff_id`).
- `POST /api/internal/session` ouvre la session interne. Les routes `/api/internal/*` exigent cette session : une session client reçoit 403. Les routes client (`/api/me`, `/api/projects`, `/api/orders`) exigent une session client : une session interne reçoit 403. Elle n'y voit donc aucune donnée client.
- Le tableau de bord est une page séparée, `/intelligence`, dans le style de l'application.
- **Pseudonymisation :** l'appel `/search` au service Data n'envoie aucun identifiant de client (le cloisonnement se fait dans l'API, [0008](0008-integration-du-service-data.md)). Seul l'export des KPI ([0021](0021-pipeline-pandas-et-actualisation-des-kpi.md)) transmet des projets. Leur `client_id` y est remplacé par un pseudonyme stable, calculé par HMAC-SHA256 avec la clé `PSEUDONYM_KEY` de `api/.env` (« app-… »). Le service Data ne reçoit jamais un identifiant `CL-…` ni un nom de client.
- **Données synthétiques :** les lignes `source = "synthetic"` viennent du jeu de données généré par l'équipe Data. Le tableau de bord les marque d'un badge « synthétique » et dit d'où vient chaque instantané.

## Conséquences

- Positives : la North Star mesure l'autonomie sans encourager des échantillons inutiles ; la qualité reste visible à part ; chaque besoin non couvert devient une donnée exploitable par Givaudan (application × famille) ; le cloisonnement client reste entier.
- Négatives, à accepter : un clic de plus avant l'échantillon ; les projets antérieurs à la table d'événements ne comptent pas dans la North Star ; le compte interne de démo n'a pas de mot de passe, comme les comptes clients ([0011](0011-comptes-de-demo-et-cloisonnement.md)).
- À revoir si : le prototype passe au SSO de Givaudan (rôle interne porté par l'annuaire) ; ou si les cas de test Data donnent une autre lecture de l'entonnoir.
- Précisé par : [0030](0030-questions-du-pack-data-dans-la-conversation.md) (2026-12-02). Une orientation expert de la conversation du pack Data marque le besoin comme non couvert, avec son code `unmet_reason`.
- Précisé par : [0031](0031-preuves-alertes-et-radar-tires-du-pack-data.md) (2026-12-02). Le bloc de compatibilité montre aussi les preuves et les alertes du résultat du pack Data ; les alertes sont rappelées avant la commande d'échantillon.
