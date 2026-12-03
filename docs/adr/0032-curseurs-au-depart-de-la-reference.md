# 0032. Les curseurs de l'affinage partent de la position de la référence choisie

- Statut : acceptée ; départ sur cinq crans précisé par [0036](0036-curseurs-a-cinq-crans-notes-et-dosage.md)
- Date : 2026-12-03
- Décideurs : Bryan (tech), d'après le critère du ticket #87

## Contexte

- **Radar et score ([0019](0019-radar-et-score-sensoriel.md)) :** le profil personnalisé est fait des curseurs, sur l'échelle 0 / 50 / 100 de leurs trois niveaux. Sans réglage enregistré, chaque curseur est au milieu, quelle que soit la référence.
- **Positions mesurées ([0031](0031-preuves-alertes-et-radar-tires-du-pack-data.md)) :** le radar place la référence selon `catalogue[id].radar`, les mesures de l'équipe Data, sur la même échelle. L'ADR 0031 laissait les curseurs tels quels.
- **Critère du #87 :** « Le radar et les curseurs prennent la position de la référence dans `catalogue[id].radar` (échelle 0/50/100) ; la déduction actuelle reste pour une valeur vide (le masquant) ». Seule la moitié « radar » était tenue.
- **Ce que montre la démo du 2026-12-03 :** l'écran s'intitule « Affinez votre arôme · Chocolat Noisette ». Le pack mesure Chocolat Noisette gourmand, à la sucrosité prononcée, mais les curseurs partent de « Équilibré » et « Modérée ». Le radar montre donc un profil personnalisé éloigné de la référence alors que le client n'a rien bougé.

## Options

1. **Les curseurs partent de la position de la référence (retenue).**
2. **Garder le milieu (ADR 0031) :** rien à changer, mais l'écart au critère du #87 demeure, et l'affinage ne part pas de la référence qu'il affine.
3. **Enregistrer la position de départ dès le choix de la référence :** simple à relire en base. Mais un changement de référence garderait les réglages de l'ancienne, et l'on ne distinguerait plus un réglage choisi d'un réglage hérité.

## Décision

Nous choisissons l'option 1.

- **Départ :** sans réglage enregistré, chaque curseur part du niveau le plus proche de la position de la référence sur son axe. Cette position est la mesure du pack, ou, pour une valeur vide comme celle du masquant, la déduction par les mots de l'[ADR 0019](0019-radar-et-score-sensoriel.md). À égalité entre deux niveaux, le curseur part du milieu.
- **Un seul calcul :** l'API donne ce niveau de départ dans chaque axe réglé par un curseur (`start`). Le profil personnalisé, le score, la scène et la synthèse en partent, dans l'API comme dans le navigateur.
- **Enregistrement :** un réglage s'enregistre dès que le client bouge un curseur, et tous sont enregistrés à la validation du brief, qui les fige. Tant que le client n'a rien bougé, changer de référence fait suivre les curseurs.
- **Inchangés :** les réglages déjà enregistrés, le besoin initial, la formule du score et le classement.

## Conséquences

- Positives :
  - l'affinage part de la référence qu'il affine : au départ, le profil personnalisé se confond avec elle sur les axes réglables, et chaque mouvement montre l'écart voulu ;
  - le score de départ dit à quel point la référence répond au besoin ;
  - les mesures de l'équipe Data se lisent aussi sur les curseurs : le critère du #87 est tenu.
- Négatives, à accepter :
  - le score et la synthèse d'un brouillon sans réglage enregistré changent : ils sont recalculés à l'affichage ;
  - deux références proches donnent les mêmes niveaux de départ : l'échelle n'a que trois niveaux.
- Remplace, dans l'[ADR 0031](0031-preuves-alertes-et-radar-tires-du-pack-data.md), « les curseurs ne changent pas ». Précise l'[ADR 0019](0019-radar-et-score-sensoriel.md) (position de départ des curseurs). Contrat : `start` dans `SensoryAxis` (`openapi.yaml` 0.14.0).
