# 0016. Quatre questions métier qualifient le projet, et décident si l'échantillon est offert

- Statut : proposée ; contrainte prioritaire remplacée par [0030](0030-questions-du-pack-data-dans-la-conversation.md)
- Date : 2026-11-28
- Décideurs : Bryan (tech), à valider par l'équipe produit

## Contexte

Retours du jury après la démo m2 :

- Constance : les questions de l'assistant sont « très génériques » ; il faut pouvoir défendre chaque détail du prototype, par exemple le fonctionnement des curseurs (« si j'augmente quelque part, ça réduit ailleurs ? ») ; surtout, le parcours risque d'« augmenter de façon très conséquente la commande d'échantillons de façon pas très qualifiée », donc leur coût, sans garantie de chiffre d'affaires : « qu'est-ce qui vous fait dire que ça va résoudre un problème et pas juste le déplacer ? »
- Romain : « appuyez-vous plus sur Givaudan, ses données ».

Jusqu'ici, l'écran 1 demande un brief libre, l'écran 3 trois curseurs, et l'écran 5 propose un « échantillon gratuit » à tout projet validé, sans condition.

Ce que disent les données :

- **Givaudan (public)** : 59 % du chiffre d'affaires 2025 vient des clients locaux et régionaux (46 % en 2021), et ce segment croît près de 4 fois plus vite que les clients globaux ; la direction en a fait une initiative clé (« Ignite Local and Regional », conférence investisseurs de l'été 2026). Ce sont les clients du prototype : nombreux, petits, à servir sans un commercial par compte. Sources : [rapport intégré 2025](https://integratedreport.givaudan.com/print/1316), [transcription des résultats annuels 2025](https://www.givaudan.com/files/giv-transcript-2025-full-year-results.pdf), [questions-réponses de la conférence d'été 2026](https://www.givaudan.com/files/giv-transcript-qa-2026-summer-investor-conference.pdf).
- **Jeu de données de l'équipe Data** (`equipe10/data/raw/`, version du 2026-11-28, fictif) : sur 12 projets de création, 17 échantillons ont été envoyés (24,5 kg) ; 6 projets sont devenus des commandes, avec 1 à 3 versions d'échantillon chacun (11 échantillons au total). Le projet PJ-012 a été annulé après un échantillon noté 8/10 : un échantillon réussi ne garantit pas une commande. La FAQ fixe la politique actuelle : échantillons gratuits jusqu'à 2 kg par version, versions V1 à V3 incluses, 350 € à partir de la V4. Les commandes vont de 10 à 120 kg pour une PME, de 300 à 800 kg pour une ETI et jusqu'à 1 200 kg pour un grand compte.
- **Catalogue** (`products.csv`, 30 références) : chaque référence n'est autorisée que sur certains marchés ; deux sont en diffusion restreinte (`PR-007` Vanille Amande : revue réglementaire hors France et Belgique ; `PR-025` Vétiver Fumé : mise à jour IFRA), une est en développement (`PR-015`, échantillons seulement). Chaque fiche donne aussi le prix au kilo, la quantité minimale et le délai de fabrication.

## Options

1. **Garder l'échantillon gratuit pour tous :** le plus simple, mais l'objection de Constance reste sans réponse : le coût monte avec le trafic.
2. **Faire valider chaque échantillon par un expert :** sûr, mais le problème est seulement déplacé, des échantillons vers les experts, que le prototype veut justement soulager.
3. **Qualifier le projet par quelques questions métier, et en déduire l'offre d'échantillon (proposée) :** le client répond à 4 questions à l'écran 3 ; l'API décide, avec des règles lisibles, si l'échantillon est offert, facturé, ou si un expert doit d'abord intervenir.

## Décision

Nous proposons l'option 3.

**Les questions (écran 3, obligatoires pour valider le brief) :**

| Clé          | Question                                       | Réponses                                                                                                          |
| ------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `market`     | Où vendrez-vous ce produit en premier ?        | France, Belgique, Allemagne, Italie, Pays-Bas, Espagne, autre pays                                                |
| `volume`     | Quel volume d'arôme (de parfum) par an ?       | moins de 20 kg, 20 à 100 kg, plus de 100 kg, je ne sais pas encore (seuils tirés des réassorts du jeu de données) |
| `launch`     | Quand pensez-vous lancer ?                     | moins de 6 mois, 6 à 12 mois, pas de date fixée                                                                   |
| `constraint` | La contrainte qui compte le plus (par univers) | arômes : sans sucre ajouté, stabilité dans la base, faible acidité ; parfums : allergènes, tenue ; ou aucune      |

**L'offre d'échantillon (`api/src/qualification.ts`), dans cet ordre :**

1. La référence n'est pas autorisée sur le marché visé, ou elle est en diffusion restreinte → **expert d'abord** : pas d'échantillon commandable en ligne.
2. Sinon, un score : volume (plus de 100 kg : 2 ; 20 à 100 kg : 1), lancement (moins de 6 mois : 2 ; 6 à 12 mois : 1), compte `premium` ou `strategic` : 1. À partir de 2 points, et tant que le client a reçu moins de 3 échantillons offerts sur 90 jours → **offert**.
3. Sinon → **facturé, déduit de la première commande** : le client qui teste pour de vrai ne paie rien au final, l'échantillon de curiosité a un coût.

Chaque décision affiche ses raisons à l'écran 5, en clair. Le choix (`free` ou `paid`) est enregistré avec la commande (`projects.sample_terms`), pour mesurer ensuite.

**Lien avec la politique de la FAQ Data :** la règle décide des conditions de la première version. Une fois le projet lancé, la politique existante s'applique : 2 kg gratuits par version, V1 à V3 incluses. La qualification filtre donc l'entrée du parcours, pas les itérations d'un projet déjà engagé.

**Les curseurs (écran 3)** restent trois réglages **indépendants** à trois niveaux, sans pourcentage ni total : ce sont des orientations pour l'aromaticien ou le parfumeur, pas un dosage de formule. L'écran le dit. Leurs libellés dépendent de l'univers (« Frais / Gourmand » et « Sucrosité perçue » pour les arômes, « Frais / Chaud » et « Intensité » pour les parfums).

**Critère de succès de la règle :** le taux de conversion échantillon → commande (pilote ou réassort), et le coût des échantillons par commande gagnée, comparés au parcours actuel. Seuils et quota sont des hypothèses à caler avec les données réelles de Givaudan.

## Conséquences

- Positives : une réponse chiffrée et défendable à « ça ne fait que déplacer le problème » ; les questions sont propres au métier et utilisent les données du catalogue (marchés, statut) ; l'expert n'est sollicité que lorsque c'est nécessaire (réglementaire, marché) ; les réponses enrichissent le brief transmis.
- Négatives, à accepter : 4 questions de plus avant l'échantillon ; le volume en kilos désavantage le parfum fin, cher et vendu en petites quantités (Atelier Botanique : 10 kg à 145 €/kg), une valeur estimée (volume × prix catalogue) serait plus juste ; des seuils arbitraires tant qu'ils ne sont pas calés sur des données réelles ; un client peut surestimer son volume pour obtenir l'échantillon offert (à contrôler à la première commande) ; le paiement est simulé dans le prototype.
- Changement de base : colonnes `qualification` et `sample_terms` dans `projects` ; `npm run db:reset -w api` pour une base existante.
- À revoir si : Givaudan fournit le coût réel d'un échantillon et l'historique de conversion par segment, ou préfère un autre mécanisme (quota par compte, échantillon numérique d'abord).
