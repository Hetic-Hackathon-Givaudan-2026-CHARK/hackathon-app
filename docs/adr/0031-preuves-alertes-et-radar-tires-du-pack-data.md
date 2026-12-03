# 0031. Les preuves, les alertes et les positions du radar viennent du pack Data

- Statut : acceptée ; « les curseurs ne changent pas » remplacé par [0032](0032-curseurs-au-depart-de-la-reference.md)
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe Data

## Contexte

- **Compatibilité ([0020](0020-chark-intelligence-et-north-star.md)) :** à l'affinage, un bloc évalue la référence choisie sur cinq critères (univers, application, allergènes, certifications, statut), à partir des mots du brief. Les cartes de proposition restent simples, sans conformité (#66).
- **Radar ([0019](0019-radar-et-score-sensoriel.md)) :** la position de la référence sur chaque axe est déduite des mots de sa fiche (famille et notes), par le lexique de `api/src/lexicon.ts`.
- **Langues ([0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md)) :** les textes des fiches restent en français. En anglais et en allemand, « Pourquoi cette référence ? » se termine donc par des applications en français (« Intended application: shake protéiné »).

Le pack de données de l'équipe Data ([0027](0027-pack-de-donnees-data-embarque.md)) apporte :

- dans chaque résultat de sa conversation ([0030](0030-questions-du-pack-data-dans-la-conversation.md)), pour chaque référence, les `checks` (le critère du client et la donnée de la fiche qui le prouve) et les `warnings` (allergène à déclarer, diffusion restreinte, produit en développement), dans les trois langues ;
- dans `catalogue[id].radar`, les positions mesurées de chaque référence sur nos quatre axes, à l'échelle 0 / 50 / 100 du lexique, chacune justifiée par les mots du profil ;
- dans `catalogue[id].translations`, les textes des fiches en anglais et en allemand (profil, applications, stabilité…).

## Options

1. **Reprendre ces données du pack, en gardant nos calculs en repli (retenue).**
2. **Garder nos déductions :** rien à changer, mais deux sources disent des choses différentes sur la même référence.
3. **Afficher les preuves sur les cartes de proposition :** ce que demandait le prompt de l'équipe Data, mais cela revient sur le #66 de l'équipe produit.

## Décision

Nous choisissons l'option 1. L'équipe Data a accepté de placer les preuves à l'affinage, à condition que les alertes soient visibles avant la commande d'échantillon.

- **Preuves :** quand la conversation aboutit à un résultat, chaque référence proposée porte ses `checks` et ses `warnings`, dans la langue du client. Le bloc de compatibilité de l'affinage les affiche sous nos cinq critères, qui restent. Les cartes ne changent pas (#66).
- **Alertes avant l'échantillon :** l'écran Échantillon affiche les `warnings` de la référence choisie au-dessus du bouton de commande d'échantillon.
- **Radar :** la position de la référence vient de `catalogue[id].radar`. Une valeur vide (le masquant, sans goût propre) garde la déduction par les mots de l'[ADR 0019](0019-radar-et-score-sensoriel.md). Le besoin du client, les curseurs, la formule du score et le classement ne changent pas.
- **Langues :** en anglais et en allemand, les applications de la référence viennent de `catalogue[id].translations`, ou restent en français si le pack ne les traduit pas. Les noms des références sont des noms de marque, non traduits.

## Conséquences

- Positives :
  - le client voit, avant de commander un échantillon, ce qui prouve que la référence tient ses contraintes, et ce qui l'en empêche ;
  - le radar et la conversation parlent de la même référence avec les mêmes données ;
  - les explications sont entièrement en anglais ou en allemand.
- Négatives, à accepter :
  - sans conversation complète (projet antérieur), il n'y a pas de preuves du pack, seulement nos cinq critères ;
  - les positions du radar changent pour les projets existants : leur score sensoriel est recalculé à l'affichage.
- Précise l'[ADR 0019](0019-radar-et-score-sensoriel.md) (position de la référence), l'[ADR 0020](0020-chark-intelligence-et-north-star.md) (preuves avec la compatibilité) et l'[ADR 0025](0025-interface-v2-barre-laterale-theme-sombre-langues.md) (applications traduites quand le pack les traduit).
