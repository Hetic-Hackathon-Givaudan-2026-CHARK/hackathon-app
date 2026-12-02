# 0018. L'interface suit le prototype haute fidélité : univers d'abord, assistant en conversation, 6 étapes

- Statut : acceptée ; en-tête, langue et thème remplacés par [0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md)
- Date : 2026-11-28
- Décideurs : Bryan (tech), sur la référence de design fixée par l'équipe le 2026-11-28

## Contexte

Le front a été aligné le 2026-11-12 sur la première série de maquettes « Givaudan G10 » : 5 écrans en niveaux de gris (PR #20). Depuis, l'équipe produit a dessiné un prototype haute fidélité, le canevas Design « The flavour that takes shape » (https://claude.ai/artifact/YaeMnS71hkm8Ki7SXkCqcB). C'est lui que montre le deck du pitch. Il compte 7 écrans :

1. Choix de l'univers (Taste & Wellbeing ou Fragrance & Beauty).
2. Assistant en conversation.
3. Propositions, avec une scène des ingrédients.
4. Affinage.
5. Demande prête : échantillon, expert ou enregistrement.
6. Suivi.
7. Tableau de bord « Mes projets ».

Son style : accent `#BE5800`, police Inter, cartes arrondies, barre de progression en 6 segments.

L'équipe a désigné ce canevas comme la référence du front. Trois de ses choix entrent en conflit avec des décisions déjà prises :

- l'univers se choisit avant le brief, alors que l'[ADR 0010](0010-parcours-parfums-et-aromes.md) prévoyait de le déduire du brief, puis de le laisser corriger à l'écran 2 ;
- l'écran d'affinage règle une composition en pourcentages (60 % par ingrédient, total de 100 %), ce que le jury a critiqué et que l'[ADR 0016](0016-qualifier-le-projet-avant-l-echantillon.md) écarte ;
- le texte est en anglais et l'échantillon y est « gratuit » pour tous.

## Options

1. **Reprendre le prototype tel quel :** fidèle au deck, mais il réintroduit la composition critiquée, invente des pourcentages que le jeu de données n'a pas, et parle anglais à des clientes françaises.
2. **Reprendre la structure et le style du prototype, en gardant les décisions métier déjà prises (retenue).**
3. **Garder l'interface actuelle et ne changer que les couleurs :** peu de travail, mais l'écart avec le deck reste visible à chaque écran.

## Décision

Nous choisissons l'option 2.

- **Structure** : les 6 étapes du prototype (Univers, Votre idée, Propositions, Affinage, Échantillon, Suivi) et le tableau de bord, avec le même en-tête, la même barre de progression et les mêmes compositions d'écran.
- **Univers d'abord** : il est choisi au premier écran et envoyé dans `BriefRequest.universe`. Cela précise l'ADR 0010 sur un point d'interface : sa décision de fond (catalogue commun, univers obligatoire) est inchangée. La déduction depuis le brief reste dans l'API pour les appels sans univers.
- **Assistant en conversation** (#27) : après le brief, l'assistant pose une question sur le type de produit, puis les 4 questions de qualification de l'ADR 0016, avec des réponses cliquables. Le type de produit enrichit le brief envoyé au classement.
- **Affinage** : la scène et le panneau du prototype, mais avec les 3 réglages indépendants de l'ADR 0016, sans pourcentage ni total (#29 reste écarté).
- **Scène des ingrédients** : les notes du profil de la référence (fiche Data), dessinées par des formes simples, sans pourcentage inventé.
- **Textes en français.** Les noms de divisions Givaudan (« Taste & Wellbeing », « Fragrance & Beauty ») restent en anglais.
- **Style** : accent `#BE5800` (sombre `#8F4200`), encre `#111111`, police Inter hébergée avec l'application (`web/public/fonts`), pour que le navigateur des clients n'appelle pas Google. Les photos d'univers viennent du canevas.

## Conséquences

- Positives : le prototype montré au jury et l'application ne font plus qu'un ; la contrainte « distinguer parfums et arômes » se voit dès le premier écran ; les questions de qualification se posent en conversation, plus naturellement qu'un formulaire.
- Négatives, à accepter : une réécriture complète du front (`web/src/main.ts`, `web/src/style.css`) ; l'écran d'affinage diffère du deck, qu'il faut mettre à jour ; la scène reste une illustration, pas un rendu 3D.
- À revoir si : le jeu de données fournit un jour des compositions réelles validées par Givaudan (la scène pourrait alors refléter leurs proportions), ou si le produit doit être bilingue.
- Précisé par : [0029](0029-visuels-3d-des-ingredients-dans-la-scene.md) (2026-12-02). Une note de la scène affiche le visuel 3D de l'équipe produit quand il existe, sa forme sinon ; toujours sans pourcentage.
