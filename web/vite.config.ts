import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (name: string) =>
  fileURLToPath(new URL(`./${name}.html`, import.meta.url));

export default defineConfig({
  server: {
    // Toutes les interfaces, comme --host : par défaut, Vite n'écoute que sur
    // localhost, et le port n'est pas joignable hors du conteneur
    host: true,
    // Les appels /api partent vers l'API, dans le même conteneur
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  build: {
    // Deux pages : l'espace client et le tableau de bord interne CHARK
    // Intelligence (/intelligence, ADR 0020)
    rollupOptions: {
      input: { main: page('index'), intelligence: page('intelligence') },
    },
  },
});
