# 0019. Un radar sensoriel et un score expliqué accompagnent l'affinage, sans toucher au classement

- Statut : acceptée ; position de départ des curseurs précisée par [0032](0032-curseurs-au-depart-de-la-reference.md) ; trois niveaux des curseurs remplacés par cinq crans, [0036](0036-curseurs-a-cinq-crans-notes-et-dosage.md)
- Date : 2026-11-30
- Décideurs : équipes Tech et Data (décisions transmises par Bryan le 2026-11-30)

## Contexte

À l'étape Affinage, le client règle trois curseurs indépendants ([0016](0016-qualifier-le-projet-avant-l-echantillon.md), [0018](0018-interface-du-prototype-haute-fidelite.md)). Rien ne lui montre si son profil personnalisé reste fidèle à ce qu'il a demandé, ni en quoi la référence recommandée s'en écarte. Le jury a écarté la composition en pourcentages : il faut un repère explicable, pas une précision inventée.

Le catalogue contient déjà de quoi placer une référence : `intensity` (faible, moyenne, forte), `naturalness` (« 100 % naturel », « nature-identique », « 60 % d'origine naturelle »…), `family` et `profile` (les notes). Le classement des références ([0013](0013-assistant-local-ollama.md), `api/src/ranking.ts`) ne doit pas changer.

## Options

1. **Radar sensoriel calculé par l'API, avec un score de similarité expliqué axe par axe (retenue).**
2. **Score venant du classement (`matchScore`) :** déjà affiché, mais il mesure la proximité du brief avec la fiche, pas l'effet des curseurs.
3. **Radar calculé dans le navigateur :** réactif, mais une deuxième implémentation à tenir à jour, et l'API ne pourrait pas exposer le score.

## Décision

Nous choisissons l'option 1.

### Quatre axes, tous sensoriels

| Axe                   | Pôle bas → pôle haut      | Curseur en arômes                  | Curseur en parfums                             |
| --------------------- | ------------------------- | ---------------------------------- | ---------------------------------------------- |
| Intensité             | discrète → prononcée      | aucun                              | `sweetness`, affiché « Intensité » depuis 0018 |
| Naturalité            | faible → élevée           | `naturalness`                      | `naturalness`                                  |
| Fraîcheur ↔ chaleur   | frais → chaud ou gourmand | `temperature`                      | `temperature`                                  |
| Douceur / gourmandise | discrète → prononcée      | `sweetness` (« Sucrosité perçue ») | aucun                                          |

En parfums, le curseur de clé `sweetness` règle l'intensité : c'est ce que le client lit à l'écran. Il pilote donc l'axe intensité, et la douceur vient de la fiche. Les allergènes, les certifications et l'application sont des critères de **compatibilité** ([0020](0020-chark-intelligence-et-north-star.md)) : ils sont affichés à part (conforme / non conforme) et n'entrent jamais dans le radar ni dans le score.

### Trois tracés, des positions de 0 à 100

Toute position tirée d'un mot ou d'un curseur suit l'échelle à trois niveaux des curseurs : pôle bas 0, milieu 50, pôle haut 100. Une position est la moyenne des indices trouvés. Seule exception, le pourcentage d'origine naturelle des parfums, qui est déjà un nombre (« 60 % d'origine naturelle » vaut 60).

- **Besoin initial** : les indices du brief (« rafraîchissant » vers frais, « vanille » vers gourmand, « intense », « naturel »…), plus la réponse « sans sucre ajouté » (douceur discrète). Un axe sans indice prend la position de la référence recommandée, et il compte moitié moins dans le score.
- **Référence recommandée** : sa fiche. Intensité : `faible` 0, `moyenne` 50, `forte` 100. Naturalité des arômes : `nature-identique` 0, `naturel` 50, `100 % naturel` 100 (échelle ordinale, pas une mesure). Fraîcheur et douceur : moyenne de la position de la famille et des notes du profil reconnues.
- **Profil personnalisé** : les curseurs (1er niveau 0, 2e 50, 3e 100). Un axe sans curseur garde la position de la référence.

Le lexique (mots, familles, niveaux) est écrit dans un seul module, `api/src/lexicon.ts`, avec une justification par entrée : aucune position n'est codée en dur ailleurs.

### Le score

Le score sensoriel mesure la similarité pondérée entre le **profil personnalisé** (p) et le **besoin initial** (b), de 0 à 100 :

score = 100 × Σ wᵢ × (1 − |pᵢ − bᵢ| / 100) / Σ wᵢ

- wᵢ = `AXIS_WEIGHTS[i]` × `EXPRESSED_WEIGHT` si le besoin s'exprime sur l'axe, sinon × `INFERRED_WEIGHT`. Valeurs de départ : 1 pour chaque axe, 1 pour un axe exprimé, 0,5 pour un axe déduit. Ce sont des hypothèses, à étalonner sur les tests sensoriels de Givaudan. Les trois constantes vivent dans `api/src/sensory.ts`, et nulle part ailleurs.
- La contribution de chaque axe, en points, est le terme correspondant de la somme : les contributions s'additionnent pour donner le score.
- Le calcul est déterministe : mêmes entrées, même score. Il ne change pas l'ordre des références, que le classement de 0013 décide toujours seul.
- L'écran affiche la mention « Indicateur d'aide à la décision, sans validation scientifique ».

### Dans l'API et à l'écran

- Module pur `api/src/sensory.ts`, sans accès à la base ni au réseau. Champ `sensory` dans chaque réponse projet qui a une référence choisie, y compris la réponse du `PATCH` des réglages (`openapi.yaml`).
- Pour chaque axe piloté par un curseur, l'API renvoie aussi la position et la contribution de ses trois niveaux. Quand un curseur bouge, le navigateur additionne ces contributions, sans réécrire la formule. La réponse du `PATCH` confirme ensuite la même valeur.
- Un seul état partagé, les réglages, pilote les curseurs, la scène CSS des notes, le radar et le score. Bouger un curseur met à jour les trois et affiche l'évolution en points (« +12 pts »).
- Radar en SVG écrit à la main, sans bibliothèque.

## Conséquences

- Positives : le client voit l'effet de chaque réglage et ce qu'il garde de sa demande ; chaque point du score s'explique par un axe ; aucune valeur inventée, le classement reste intact.
- Négatives, à accepter : un lexique de mots à entretenir ; les poids sont des hypothèses ; « naturel » placé à 50 est une convention ordinale ; la douceur des parfums et l'intensité des arômes ne se règlent pas.
- À revoir si : Givaudan fournit des mesures sensorielles (panels, profils quantifiés), qui remplaceraient le lexique ; ou si un quatrième curseur est ajouté.
- Précisé par : [0031](0031-preuves-alertes-et-radar-tires-du-pack-data.md) (2026-12-02). La position de la référence vient des mesures de l'équipe Data (pack de données) ; la déduction par les mots reste pour un axe non mesuré.
