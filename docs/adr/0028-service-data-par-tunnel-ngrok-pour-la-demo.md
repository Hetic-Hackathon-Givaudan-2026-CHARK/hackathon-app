# 0028. Pour la démo, le service Data passe par le tunnel ngrok de l'équipe Data, et le pack prend le relais

- Statut : acceptée
- Date : 2026-12-02
- Décideurs : Bryan (tech), équipe Data

## Contexte

[0022](0022-service-data-heberge-sur-modal.md) a fixé l'hébergement du service Data sur Modal (URL fixe, réveil au démarrage) et supprimé l'en-tête ngrok. Le 1er décembre, Modal a désactivé l'espace de l'équipe Data (crédits épuisés) : son URL répond 404 à toute requête, et l'équipe Data ne le rétablira pas avant la démo.

L'équipe Data sert maintenant la version 2.1.0 de son API depuis un poste, derrière un tunnel ngrok gratuit : `https://overture-eccentric-finicky.ngrok-free.dev`. Le tunnel ne répond que lorsque ce poste est allumé et connecté ; sinon, ngrok répond aussitôt 404 (`ERR_NGROK_3200`).

Constats du 2026-12-02 sur ce tunnel :

- réponses de `/search` en 0,5 à 3 s ;
- cloisonnement par client vérifié ([0026](0026-cloisonnement-par-client-dans-le-service-data.md)) ;
- un client Node reçoit le JSON sans en-tête particulier : seuls les navigateurs reçoivent la page d'avertissement de ngrok.

Le pack de données ([0027](0027-pack-de-donnees-data-embarque.md)) couvre les coupures.

## Options

1. **Garder l'URL Modal :** chaque brief passe par le pack ; la démo n'a jamais la recherche en direct.
2. **Tunnel ngrok de l'équipe Data, avec le pack en relais (retenue).**
3. **Héberger le service Data ailleurs** (Hugging Face Spaces, Modal sans GPU…) : c'est l'objectif de #32, hors de portée avant la démo.

## Décision

Nous choisissons l'option 2, pour la démo et jusqu'à un hébergement stable (#32).

- `DATA_API_URL` vaut l'URL du tunnel, dans la console Render et dans `api/.env.example`.
- `callData` envoie l'en-tête `ngrok-skip-browser-warning: true` à chaque appel. Il n'est pas nécessaire aujourd'hui pour un client Node, mais c'est le moyen que ngrok documente pour éviter sa page d'avertissement, et il est sans effet sur un autre hébergeur. L'équipe Data l'a demandé.
- Le maintien éveillé (`DATA_API_KEEPALIVE_MS`) reste désactivé : un tunnel ne s'endort pas, c'est le poste qui doit rester allumé.
- Inchangés : la fonction unique `callData`, les délais par usage (8 s pour le brief d'un client), le réveil au démarrage, l'envoi de `client_id` ([0026](0026-cloisonnement-par-client-dans-le-service-data.md)), les replis (pack, puis mots du brief) et la copie du contrat.
- Dans [0022](0022-service-data-heberge-sur-modal.md), cet ADR remplace l'URL Modal, la suppression de l'en-tête ngrok et le maintien éveillé pour les crédits Modal. Le reste de 0022 reste valable.

## Conséquences

- Positives :
  - la démo a la recherche Data en direct quand le tunnel répond ;
  - un tunnel coupé ne fait pas attendre le client : 404 immédiat, puis le pack ;
  - aucun changement de code en dehors de l'en-tête.
- Négatives, à accepter :
  - la démo dépend du poste et de la connexion d'un membre de l'équipe Data. S'ils se coupent, l'application passe sur le pack sans que le client le voie ;
  - le tunnel expose le service Data publiquement, sans authentification : c'est l'inverse de l'objectif de #32 (un service joignable par l'API seule). Les données sont synthétiques et la solution est temporaire ;
  - si l'équipe Data change de compte ngrok, l'URL change et il faut la recopier dans Render.
- À revoir après la démo, avec #32.
