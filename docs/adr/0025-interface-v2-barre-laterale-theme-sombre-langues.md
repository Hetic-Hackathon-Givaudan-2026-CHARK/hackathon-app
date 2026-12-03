# 0025. L'interface suit la V2 du prototype : barre latérale, thème sombre, trois langues

- Statut : acceptée ; dosage de la fiche affiché à l'affinage, sans composition, précisé par [0036](0036-curseurs-a-cinq-crans-notes-et-dosage.md)
- Date : 2026-12-02
- Décideurs : Bryan (tech), sur la demande de l'équipe produit (tickets #64 à #70)

## Contexte

L'équipe produit a comparé `develop` à la V2 de son prototype, le canevas Design « The flavour that takes shape » (https://claude.ai/artifact/UvtR4uuw9PaF7XvKNLe4pj). Le 2026-12-01, elle a ouvert sept tickets (#64 à #70), tirés de son audit « develop vs prototype ». Trois d'entre eux changent des décisions de l'[ADR 0018](0018-interface-du-prototype-haute-fidelite.md) :

- **#65 et #70 :** une barre latérale, avec la liste des conversations du client, remplace l'en-tête. 0018 reprenait « le même en-tête » que la V1.
- **#64 :** l'anglais et l'allemand s'ajoutent au français. 0018 dit « Textes en français » et prévoyait d'être revu « si le produit doit être bilingue ».
- **#68 :** un thème sombre s'ajoute. 0018 ne définit qu'un thème clair.

Les trois autres tickets restent dans le cadre de 0018 : cartes de proposition (#66), infobulle du bouton « + » (#67), boutons de la maquette (#69). Un point de #66 le contredit pourtant : « liste des ingrédients avec icône et % ». Le catalogue ne donne aucune composition ; afficher des pourcentages reviendrait à les inventer, ce que 0018 écarte.

Contraintes : démo le 3 décembre, gel du code prévu par le cours la veille ; le front est en TypeScript sans framework (0018) ; aucune nouvelle dépendance n'est nécessaire.

## Options

1. **Reprendre la V2 telle quelle :** fidèle au canevas, mais avec la police Jost chargée depuis Google, des compositions en pourcentages sans source, et des textes en anglais seulement.
2. **Reprendre la navigation, les thèmes et les langues de la V2, en gardant les décisions métier et la police de 0018 (retenue).**
3. **Garder l'en-tête et le français seul :** aucun travail, mais les écarts « Must » E01 et E02 de l'audit restent ouverts.

## Décision

Nous choisissons l'option 2. Elle remplace 0018 sur trois points : l'en-tête, la langue et le thème. Le reste de 0018 tient : univers d'abord, 6 étapes, affinage sans pourcentage, police Inter hébergée avec l'application.

- **Barre latérale** (#65), à la place de l'en-tête :
  - en haut : « + Nouveau projet », Tableau de bord, Projets enregistrés, Commandes, Parler à un expert ;
  - au milieu : les conversations du client ;
  - en bas : thème clair ou sombre, Réglages (dont la langue), puis le profil (nom et entreprise).
  - La page active est mise en évidence. La barre se replie en rail d'icônes, et l'état replié est gardé dans le navigateur. Sur mobile, une barre en haut de l'écran l'ouvre en tiroir.
- **Conversations** (#70) : un projet est une conversation, nommée par le nom court du projet.
  - La liste vient de `GET /api/projects`, déjà cloisonnée par client (0011), et la conversation ouverte est surlignée.
  - Un clic rouvre le projet à son étape. L'écran « Votre idée » retrace l'échange à partir du brief et des réponses enregistrées, sans nouveau stockage.
- **Thème sombre** (#68) : les jetons de couleur clairs et sombres de la V2 (gris anthracite chaud) passent par des variables CSS. Par défaut, le thème suit le réglage du système ; le choix fait dans la barre latérale est gardé dans le navigateur. Changer de thème ne recharge rien : le client reste à la même étape.
- **Langues** (#64) : français par défaut, anglais et allemand.
  - **Front :** tous les textes de l'interface client passent par un dictionnaire par langue (`web/src/i18n/`), sans dépendance. Un test vérifie que les trois dictionnaires ont les mêmes clés. La langue se choisit dans Réglages, reste gardée dans le navigateur, et `<html lang>` la suit.
  - **API :** le front envoie l'en-tête `Accept-Language`, documenté dans `openapi.yaml`. L'API rédige dans cette langue les textes qu'elle produit : explication du classement (0023), glossaire, critères de compatibilité (0020), messages d'erreur.
  - **Projets existants :** les explications enregistrées avec un projet gardent la langue de leur création ; une relance les réécrit.
  - **Hors périmètre :** les fiches du catalogue (noms, notes, applications) restent en français, comme l'indique #64 ; CHARK Intelligence, interne, aussi.
- **Pourcentages** (#66) : la carte liste les notes de la fiche, sans pourcentage, tant que Givaudan ne fournit pas de compositions réelles.

## Conséquences

- Positives :
  - l'application rejoint la V2 que l'équipe produit montre ;
  - un client anglophone ou germanophone suit tout le parcours dans sa langue ;
  - le mode sombre suit le réglage du système.
- Négatives, à accepter :
  - chaque nouveau texte doit exister en trois langues ;
  - les fiches du catalogue restent en français dans une interface en anglais ou en allemand ;
  - les traductions sont faites par l'équipe, sans relecture par un locuteur natif ;
  - la barre latérale est à maintenir sur trois tailles d'écran ;
  - l'écart sur les pourcentages avec la V2 reste visible.
- À revoir si :
  - Givaudan fournit des compositions réelles ou des fiches traduites ;
  - une autre langue est demandée (espagnol, portugais : liste finale du PO, #64).
- Précisé par : [0031](0031-preuves-alertes-et-radar-tires-du-pack-data.md) (2026-12-02). Les applications des fiches sont traduites quand le pack Data les traduit.
