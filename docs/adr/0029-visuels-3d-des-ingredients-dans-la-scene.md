# 0029. Les notes de la scène ont un visuel 3D quand l'équipe produit en fournit un

- Statut : acceptée ; « taille avec la sucrosité » remplacé par le poids relatif de chaque note, [0036](0036-curseurs-a-cinq-crans-notes-et-dosage.md)
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe produit (#81)

## Contexte

La scène des propositions et de l'affinage ([0018](0018-interface-du-prototype-haute-fidelite.md)) montre les notes du profil de la référence, dessinées par des formes simples et colorées, sans pourcentage : nous n'avions aucun visuel.

L'équipe produit livre des icônes 3D en PNG, sur fond transparent, en 4096 × 4096 px (#81). Douze sont arrivées : miel, lait, café, crème, chocolat, yaourt, pâte à tartiner, vanille, menthe, cannelle, coco, banane. Huit n'ont pas été téléversées : matcha, sirop d'érable, caramel beurre salé, cardamome, gingembre, mangue, fraise, citron.

## Options

1. **Visuel 3D quand il existe, forme sinon (retenue) :** la scène s'enrichit dès maintenant, sans attendre les huit visuels manquants.
2. **Attendre les vingt visuels :** une scène homogène, mais rien avant la livraison complète.
3. **Visuels 3D en taille d'origine :** aucune préparation, mais plusieurs mégaoctets par image pour un affichage d'environ 100 px.

## Décision

Nous choisissons l'option 1. Elle précise [0018](0018-interface-du-prototype-haute-fidelite.md) pour la scène, sans changer le reste.

- Une note dont le nom correspond à un visuel l'affiche à la place de sa forme : « vanille crémeuse » prend la vanille, « praliné » la pâte à tartiner. La correspondance tient dans une seule table, à côté des couleurs des notes (`web/src/labels.ts`). Une note sans visuel garde sa forme et sa couleur.
- Toujours sans pourcentage ([0018](0018-interface-du-prototype-haute-fidelite.md), [0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md)) : le visuel illustre une note, pas une proportion.
- Les fichiers sont dans `web/public/img/ingredients/`, réduits une fois à 256 × 256 px (plus de deux fois la taille affichée, pour les écrans haute densité), en PNG, transparence conservée.
- Le visuel est décoratif (`alt` vide) : le nom de la note reste écrit dessous.
- Il suit les curseurs de l'affinage comme les formes : taille avec la sucrosité, saturation avec la naturalité.
- Un visuel manquant s'ajoute plus tard avec son fichier et une ligne de la table.

## Conséquences

- Positives : une scène plus parlante pour douze ingrédients courants ; des fichiers légers ; aucune dépendance (la réduction est faite une fois, hors de l'application).
- Négatives, à accepter : tant que les huit visuels manquent, une scène peut mêler visuels 3D et formes, par exemple pour Mangue Passion ; les notes des parfums (rose, santal, musc…) n'ont pas encore de visuel.
- À revoir quand l'équipe produit livre les visuels manquants, ou ceux des notes de parfum.
