# Image de production (ADR 0014, 0024) : l'API sert aussi le front construit,
# sur un seul port. Deux étapes : on construit avec les outils de
# développement, puis l'image finale n'a que le nécessaire, sans secret.

# --- 1. Construction : API (tsc) et front (vite build) ---
FROM node:24-trixie AS build
WORKDIR /app

# Dépendances d'abord : cette couche reste en cache tant que les package.json
# ne changent pas. Les scripts (husky) n'ont pas de sens dans l'image.
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --ignore-scripts

COPY api api
COPY web web
RUN npm run build

# --- 2. Image finale : dépendances de production et fichiers construits ---
FROM node:24-trixie-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000

COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/api/dist api/dist
COPY --from=build /app/web/dist web/dist
# Instantané des KPI livré par l'équipe Data, repli du tableau de bord
# CHARK Intelligence (ADR 0021), le contrat qui le décrit, et le cache de
# recherche précalculé par l'équipe Data (repli de la recherche d'un brief)
COPY docs/contrats docs/contrats

# Les secrets ne sont jamais dans l'image : l'hébergeur (ou compose, avec
# api/.env) les donne au démarrage. Le port vient de PORT.
USER node
EXPOSE 3000
CMD ["node", "api/dist/index.js"]
