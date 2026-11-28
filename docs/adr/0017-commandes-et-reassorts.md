# 0017. L'API enregistre les commandes et les réassorts dans PostgreSQL, aux règles de la FAQ Data

- Statut : proposée
- Date : 2026-11-28
- Décideurs : Bryan (tech), à valider par l'équipe produit

## Contexte

L'énoncé de la thématique 2 porte sur la commande : « échantillons, réassorts, ingrédients ». Le constat de départ : une grande partie des commandes et ré-commandes passe encore par email. Le critère de succès du pitch est « hausse des commandes passées hors email ». Jusqu'ici, le parcours s'arrête à l'échantillon validé : rien ne permet de commander, ni de renouveler une commande.

Le jeu de données de l'équipe Data (V2.2) contient 10 commandes (`orders.csv`) et une FAQ qui fixe les règles :

- une commande part d'un projet dont un échantillon est validé, ou directement d'une référence « disponible » ;
- quantité au moins égale au minimum de la fiche ;
- prix catalogue au kilo hors transport, remise de 5 % dès 500 kg et de 10 % dès 1 000 kg ;
- délai égal à la fabrication (fiche) plus 3 à 5 jours ouvrés de transport ;
- statuts : confirmée, en préparation, en production, expédiée, livrée, annulée ;
- une référence « en développement » n'est pas commandable.

Le service Data expose `GET /orders/{order_id}`, mais cette route renvoie une commande à quiconque connaît son numéro (constat de l'[ADR 0008](0008-integration-du-service-data.md)), et le service n'enregistre rien.

## Options

1. **L'API enregistre les commandes dans PostgreSQL (proposée) :** une table `orders` cloisonnée par client comme les projets ([0011](0011-comptes-de-demo-et-cloisonnement.md)), et les règles de la FAQ codées dans `api/src/orders.ts`.
2. **Passer par le service Data :** une seule source pour les commandes, mais il n'a ni écriture ni cloisonnement, et il tourne derrière un tunnel instable.
3. **Envoyer un email pré-rempli au service client :** rien à stocker, mais c'est exactement le canal que la plateforme doit remplacer.

## Décision

Nous proposons l'option 1.

- **Table `orders`** : référence, quantité, prix unitaire, remise, montant, pays de livraison, projet d'origine éventuel, statut, date de commande et date de livraison estimée. Les commandes du jeu Data des deux comptes de démo (`ORD-2026-…`) sont reprises dans le seed. Les nouvelles commandes sont numérotées `CMD-AAAA-NNNN`.
- **Devis avant commande** (`POST /api/orders/quote`) : le client voit le prix, la remise et la date de livraison avant de confirmer. L'API recalcule tout à la commande : le front n'envoie jamais de prix.
- **Deux entrées**, comme dans la FAQ :
  - depuis un projet au statut `validated` (sa référence choisie) ;
  - en réassort, depuis « Mes commandes » : une référence déjà commandée par le client, ou une référence `approved` du catalogue.
- **Marché** : le pays de livraison doit faire partie des marchés de la référence. Une référence en diffusion restreinte n'est donc commandable que là où elle est autorisée.
- **Simulé** : le paiement, l'adresse de livraison (confirmée par le service client) et l'avancement des statuts après `confirmed`.

## Conséquences

- Positives : le parcours va jusqu'à la commande et au réassort, sans email ; le critère de succès devient mesurable (commandes passées dans l'application, délai entre l'échantillon validé et la commande, nombre de réassorts) ; aucun prix n'est inventé, tout vient de la fiche et de la FAQ.
- Négatives, à accepter : les règles de prix sont dupliquées entre la FAQ Data et le code ; pas de lien avec un ERP, les statuts n'avancent pas tout seuls ; les commandes du seed ne sont pas reliées aux projets de démo (ce sont des projets Data, `PJ-…`).
- À revoir si : Givaudan fournit une API de commande (ERP, portail client) : la table deviendrait un cache de suivi, et le devis viendrait de leurs tarifs réels.
