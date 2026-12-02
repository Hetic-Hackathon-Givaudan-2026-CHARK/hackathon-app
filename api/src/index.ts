// Démarrage de l'API (ADR 0007) : l'application est dans app.ts
import { app } from './app.js';
import { warmUpAssistant } from './assistant.js';
import { config } from './config.js';
import { keepDataAwake, warmUpData } from './data.js';
import { loadDataPack } from './pack.js';

// Le pack de données Data (ADR 0027), lu une fois avant la première requête
loadDataPack();

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(config.port, () => {
  console.log(`API sur http://localhost:${config.port}`);
  // Réveil du service Data (ADR 0022) et chauffe d'Ollama, sans
  // retarder le démarrage : le premier brief de la démo ne paie plus leur
  // démarrage à froid.
  void warmUpData();
  void warmUpAssistant();
  // Option de démo, désactivée par défaut (DATA_API_KEEPALIVE_MS)
  keepDataAwake();
});
