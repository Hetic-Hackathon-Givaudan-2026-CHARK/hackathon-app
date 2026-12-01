# 0024. La démo est déployée sur Render (image Docker) avec PostgreSQL chez Neon, depuis `main`

- Statut : acceptée
- Date : 2026-12-01
- Décideurs : Bryan (tech)

## Contexte

La semaine 2 du hackathon demande « un lien public, cliquable », qui fonctionne sans nos machines, du 3 au 31 décembre, pour 0 €. Le projet doit être conteneurisé, sans secret dans l'image. Démo le jeudi 3 décembre ; tag `m3` sur `main` avant le dimanche 6 décembre à 23 h 50. Le site du challenge demande aussi un « lien URL » du prototype (slide 05).

L'application tient en une image depuis [0014](0014-tranche-verticale-docker-compose.md) : l'API Express sert aussi le front construit par Vite. Elle a besoin de PostgreSQL et du service Data, déjà hébergé par l'équipe Data sur Modal ([0022](0022-service-data-heberge-sur-modal.md)). Elle n'a plus de LLM côté Tech ([0023](0023-pas-de-llm-cote-tech.md)). Le `compose.yaml` sert au développement : il ne part pas en production.

Constats du 2026-12-01 :

- **Image :** le `Dockerfile` de 0014 tient en une seule étape, tourne en root et garde les dépendances de développement.
- **Neon :** la base gratuite est en PostgreSQL 18, contre 17 en local et en CI. Les scripts `db/init` y passent sans changement.
- **Réseau :** depuis le dev container, le port 5432 est bloqué en sortie. Le schéma a donc été joué par l'API SQL de Neon, en HTTPS.

## Critères

Fixés avant de comparer les offres :

1. **Éliminatoires :**
   - 0 €, sans carte bancaire ;
   - accepte un `Dockerfile` ;
   - en ligne jusqu'au 31 décembre au moins ;
   - HTTPS fourni ;
   - secrets saisis dans la console, hors de l'image.
2. **Pondérés :**
   - redéploiement automatique depuis `main` (3) ;
   - retour à la version précédente en un clic (2) ;
   - région européenne (2) ;
   - journaux lisibles (2) ;
   - temps de réveil après une mise en veille (1).

## Options

Offres relevées par le cours en novembre 2026, à revérifier le jour du choix :

1. **Render (image Docker) et Neon (PostgreSQL), retenue.**
   - Render construit le `Dockerfile` depuis GitHub, fournit l'HTTPS, les journaux et le retour arrière, et propose Francfort. Son offre gratuite se met en veille sans visite.
   - Neon garde une base gratuite sans date d'expiration (1 Go, mise en veille sans activité).
   - C'est aussi l'exemple donné par le cours.
2. **Render pour l'image et pour PostgreSQL :** un seul fournisseur, mais sa base gratuite expire avant le 31 décembre.
3. **Koyeb ou Railway :** acceptent une image. L'offre gratuite de Railway est un crédit d'essai limité dans le temps ; Koyeb n'apporte rien de plus que Render pour notre cas.
4. **Une machine virtuelle avec `docker compose` :** tout sous notre contrôle, mais il faut une carte bancaire et l'administration du système (TLS, mises à jour, pare-feu). Le cours la déconseille.

## Décision

Nous choisissons l'option 1, architecture A du cours : une seule image, l'API sert le front.

## Stratégie de déploiement

- **Déclenchement :** `develop` passe dans `main` par une pull request, avec la CI verte. Render redéploie à chaque push sur `main`.
- **Image :** `Dockerfile` en deux étapes, sur Node 24 et Debian trixie.
  - La première étape fait `npm ci`, puis construit l'API et le front.
  - L'image finale fait `npm ci --omit=dev`, ne copie que `api/dist`, `web/dist` et `docs/contrats`, et tourne en `USER node`.
  - Le port est lu dans `PORT`, fourni par Render. Le contrôle de santé est `/api/health`.
- **Secrets :**
  - aucun dans l'image : `.dockerignore` exclut `**/.env`, `node_modules` et `db/data`, et il n'y a aucun `ENV` ni `ARG` secret ;
  - la CI (job `image`) construit l'image et lance les vérifications du cours : `docker history` sans clé ni mot de passe, aucun fichier `.env` dans l'image ;
  - dans la console Render, on saisit `DATABASE_URL` (Neon, avec `sslmode=require`), `DATA_API_URL`, une `PSEUDONYM_KEY` propre à la production, `NODE_ENV=production` et `COOKIE_SECURE=1`.
- **Cookie de session :** `COOKIE_SECURE=1` ajoute l'attribut `Secure`, sans effet sur `docker compose` en local.
- **Base :** `db/init` n'est pas joué automatiquement sur une base managée.
  - Les scripts `001` à `005` sont joués une fois, dans l'ordre : avec `psql "$DATABASE_URL" -f …` depuis un poste dont le port 5432 est ouvert, sinon par l'éditeur SQL de la console Neon.
  - Données de démo synthétiques uniquement. Pas de sauvegarde, que le cours ne demande pas.
- **IA :** aucun LLM côté Tech (0023). La recherche du service Data sur Modal reste en direct, avec ses replis (0012, 0022).
  - Après une pause, le premier brief passe par le classement sur les mots du brief au lieu d'attendre le réveil du serveur : le client voit un résultat, jamais une erreur.
  - Les réponses ne sont donc pas mises en cache côté Tech.
- **Vérification**, par le tech-lead, après chaque déploiement :
  - `/api/health` répond `"status":"ok"` et `data: "ok"` ;
  - les deux parcours de démo du README passent sur le lien public ;
  - le lien s'ouvre en navigation privée sur un téléphone en 4G, avec toutes nos machines éteintes ;
  - les journaux Render ne montrent aucune erreur.

  Une fois par semaine jusqu'au 31 décembre, on vérifie que le lien répond.

- **Retour arrière :** on redéploie la version précédente depuis la console Render (« Rollback »), puis on corrige par une pull request.

## Conséquences

- Positives :
  - un lien public pour 0 €, redéployé à chaque fusion sur `main` ;
  - une image plus petite, sans dépendance de développement, qui ne tourne plus en root ;
  - aucun secret dans l'image, et c'est vérifié par la CI.
- Négatives, à accepter :
  - **mise en veille :** Render et Neon s'endorment après une période sans visite, et Modal aussi (0022). Le premier visiteur attend le réveil, et son premier brief passe par le repli. On réveille les trois 10 minutes avant une démo ;
  - **PostgreSQL 18** en production, contre 17 en local et en CI ;
  - **une seule instance gratuite**, sans haute disponibilité.
- À revoir si :
  - une offre change avant le 31 décembre ;
  - le prototype reçoit de vraies données client (hébergement validé par Givaudan, sauvegardes) ;
  - la démo doit répondre sans aucun temps de réveil : il faudrait une offre payante ou un maintien éveillé.
