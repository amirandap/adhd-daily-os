/**
 * Genera un token de embed de solo lectura (iframe de Home Assistant → /embed/timeline).
 *
 *   cd backend && npm run embed:token
 *
 * Imprime DOS cosas:
 *   - EMBED_TOKEN      → el secreto. Va SOLO en la URL de la tarjeta de HA. No se guarda en el servidor.
 *   - EMBED_TOKEN_SHA256 → su hash. Es lo único que se guarda en Doppler (CHICHIRUTINAS_BACKEND_ENV).
 *
 * Rotación sin corte: dejar el hash viejo y añadir el nuevo separados por coma
 * (EMBED_TOKEN_SHA256=<viejo>,<nuevo>), cambiar la tarjeta de HA y luego quitar el viejo.
 */
import crypto from 'crypto';
import { hashEmbedToken } from '../src/services/embedToken.js';

const TOKEN_BYTES = 32;
const TOKEN_PREFIX = 'cre_';

const token = `${TOKEN_PREFIX}${crypto.randomBytes(TOKEN_BYTES).toString('base64url')}`;

console.log(`EMBED_TOKEN=${token}`);
console.log(`EMBED_TOKEN_SHA256=${hashEmbedToken(token).toString('hex')}`);
console.error('\nGuarda EMBED_TOKEN_SHA256 en Doppler y el token solo en la URL de HA. No lo commitees.');
