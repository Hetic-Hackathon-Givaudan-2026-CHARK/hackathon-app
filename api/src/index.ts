// Démarrage de l'API (ADR 0007) : l'application est dans app.ts
import { app } from './app.js';
import { warmUpAssistant } from './assistant.js';
import { config } from './config.js';
import { warmUpData } from './data.js';

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(config.port, () => {
  console.log(`API sur http://localhost:${config.port}`);
  // Chauffe du service Data et d'Ollama, sans retarder le démarrage : le
  // premier brief de la démo ne paie plus leur chargement à froid.
  void warmUpData();
  void warmUpAssistant();
});
