# 0036. Les curseurs ont cinq crans, les notes se règlent, et le dosage conseillé s'affiche

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : Bryan (tech), sur la demande de l'équipe produit (#106)

## Contexte

L'équipe produit demande, pour le configurateur sensoriel (#106) :

- des curseurs à cinq crans, de 1 à 5, avec un libellé par cran (« Très discrète » à « Intense ») ;
- la même chose pour les axes de style (Frais / Gourmand, Sucrosité perçue, Naturalité) et pour le poids relatif de chaque note (Vanille crémeuse, Amande, Biscuit) ;
- le diamètre des sphères selon les poids relatifs perçus, renvoyés par l'API ;
- le radar, le score sur 100 et le dosage mis à jour sans rechargement ;
- en sortie, la fourchette de dosage conseillé (en % massique, et en g/kg ou mL/L selon le produit fini) et la mention réglementaire déduite (« Arôme naturel ») ;
- aucun pourcentage de recette interne, ni à l'écran ni dans l'API.

Plusieurs points contredisent des ADR acceptés :

- **[0019](0019-radar-et-score-sensoriel.md) :** trois niveaux par curseur, aux positions 0, 50 et 100.
- **[0029](0029-visuels-3d-des-ingredients-dans-la-scene.md) :** la taille des visuels suit la sucrosité.
- **[0032](0032-curseurs-au-depart-de-la-reference.md) :** chaque curseur part de la position de la référence, et non de 3.

Les données le permettent. Chacune des 30 fiches a une fourchette de dosage (« 0,10 à 0,20 % », « 10 à 15 % en parfum fin ») et une naturalité (« 100 % naturel », « naturel », « nature-identique »).

Le jury avait demandé : « si j'augmente quelque part, ça réduit ailleurs ? ». Pour les réglages de style, la réponse retenue reste non : ils sont indépendants.

## Options

L'utilisateur a tranché trois choix le 2026-12-03 :

1. **Départ des curseurs de style :** la position de la référence, l'ADR 0032 appliqué sur cinq crans (retenue) ; ou 3 pour tous, comme le ticket.
2. **Notes :** des poids relatifs, où monter une note fait paraître les autres plus discrètes (retenue) ; ou des notes indépendantes.
3. **Dosage :** la fourchette de la fiche et un point de départ qui s'y déplace avec l'intensité demandée (retenue) ; ou la fourchette seule, fixe.

## Décision

**Cinq crans**

- Chaque curseur va de 1 à 5, aux positions 0, 25, 50, 75 et 100 du radar. Chaque cran a son libellé, dans les trois langues : par exemple « Très frais » à « Très gourmand », ou « Sans préférence » à « Prioritaire ».
- La formule du score ne change pas. L'API donne la contribution des cinq crans, et le navigateur les additionne quand un curseur bouge ([0019](0019-radar-et-score-sensoriel.md)).
- **Départ :** l'[ADR 0032](0032-curseurs-au-depart-de-la-reference.md) tient. Un curseur de style part du cran le plus proche de la position de la référence ; à égalité, du plus proche du milieu. Une mesure du pack (0, 50 ou 100) donne le cran 1, 3 ou 5.
- **Anciens réglages :** un réglage à trois niveaux (`fresh`, `balanced`, `warm`…) se lit sur les crans 1, 3 et 5, et reste accepté en écriture. Pas de migration.

**Les notes**

- Un curseur par note du profil de la référence, quatre au plus (comme la scène), dès qu'il y a deux notes. Chaque note part du cran 3 : « comme dans la référence ».
- L'API renvoie le poids relatif perçu de chaque note : son cran divisé par la somme des crans. C'est un ressenti réglé par le client, pas une part de la formule.
- L'aire de chaque sphère suit ce poids. Son diamètre est multiplié par √(poids × nombre de notes), borné entre 0,6 et 1,6.
- Les notes ne changent ni le radar ni le score.
- La sucrosité ne règle plus la taille de la scène. La naturalité garde la saturation, et Frais / Chaud les voiles de couleur.

**Le dosage conseillé**

- **La fourchette** vient de la fiche, en % massique. Elle s'affiche aussi en g/kg (× 10), ou en mL/L pour une boisson, la densité étant prise à 1.
- **Le point de départ** se place dans la fourchette selon l'intensité demandée I, de 1 à 5 : min + (max − min) × (I − 1) / 4.
  - En parfums, I est le cran du curseur Intensité.
  - En arômes, qui n'ont pas ce curseur, I est la moyenne des crans des notes.
  - L'API donne le point de chaque cran ; entre deux crans, le navigateur prend le point intermédiaire.
- Le dosage s'affiche à côté du score et dans le récapitulatif de l'écran Échantillon, avec la précision de la fiche (« en parfum fin »). Il porte la mention « À confirmer avec l'aromaticien » (ou « le parfumeur »).

**La mention réglementaire**, pour les arômes seulement, se déduit de la naturalité de la fiche (règlement (CE) n° 1334/2008) :

- « naturel » et « 100 % naturel » donnent « Arôme naturel » ;
- « nature-identique » donne « Arôme ».

Elle est indicative : le service réglementaire de Givaudan la confirme.

**Aucune composition :** le dosage est le taux d'incorporation de la fiche, pas une recette. Les notes n'ont que des crans et des poids ressentis.

Contrat : `openapi.yaml` 0.17.0 (`Adjustments`, `SensoryAxis.start` et `levels`, `Sensory.notes`, `dosage` et `mention`).

## Conséquences

- Positives :
  - un réglage plus fin, avec un libellé à chaque cran ;
  - le client voit l'équilibre des notes qu'il demande, et une dose de départ exprimée dans l'unité de son produit ;
  - la mention attendue sur l'étiquette s'affiche avant l'échantillon ;
  - les projets enregistrés restent lisibles.
- Négatives, à accepter :
  - **les notes sont relatives :** monter l'une fait paraître les autres plus discrètes. La réponse au jury devient « non pour les réglages de style, oui pour l'équilibre des notes, qui est un ressenti et pas une composition ». L'écran le dit ;
  - le point de départ du dosage suit une interpolation linéaire. C'est une hypothèse, à étalonner avec les aromaticiens ;
  - le mL/L suppose une densité de 1 ;
  - une mesure du pack sur trois niveaux ne fait partir les curseurs que des crans 1, 3 ou 5.
- Remplace :
  - dans l'[ADR 0019](0019-radar-et-score-sensoriel.md), les trois niveaux des curseurs ;
  - dans l'[ADR 0029](0029-visuels-3d-des-ingredients-dans-la-scene.md), « taille avec la sucrosité ».
- Précise :
  - l'[ADR 0032](0032-curseurs-au-depart-de-la-reference.md) : le départ se fait sur cinq crans ;
  - l'[ADR 0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md) : toujours aucune composition, mais le dosage de la fiche s'affiche.
