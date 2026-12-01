// Démarrage de l'API (ADR 0007) : l'application est dans app.ts
import { app } from './app.js';
import { warmUpAssistant } from './assistant.js';
import { config } from './config.js';
import { keepDataAwake, warmUpData } from './data.js';

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(config.port, () => {
  console.log(`API sur http://localhost:${config.port}`);
  // Réveil du service Data sur Modal (ADR 0022) et chauffe d'Ollama, sans
  // retarder le démarrage : le premier brief de la démo ne paie plus leur
  // démarrage à froid.
  void warmUpData();
  void warmUpAssistant();
  // Option de démo, désactivée par défaut (DATA_API_KEEPALIVE_MS)
  keepDataAwake();
});
