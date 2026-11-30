// Pseudonymes des clients envoyés au service Data (ADR 0020) : HMAC-SHA256
// de l'identifiant avec la clé PSEUDONYM_KEY. Stable tant que la clé ne
// change pas ; impossible à inverser sans elle. Le service Data ne voit
// jamais un identifiant CL-… ni un nom de client.
import { createHmac, randomBytes } from 'node:crypto';
import { config } from './config.js';

let key = config.pseudonymKey;

export function pseudonymize(clientId: string): string {
  if (!key) {
    // Sans clé configurée : une clé tirée au hasard, gardée en mémoire. Les
    // pseudonymes changent alors à chaque redémarrage de l'API.
    key = randomBytes(32).toString('hex');
    console.warn(
      'PSEUDONYM_KEY absente de api/.env : pseudonymes valables jusqu’au prochain redémarrage',
    );
  }
  return `app-${createHmac('sha256', key).update(clientId).digest('hex').slice(0, 12)}`;
}
