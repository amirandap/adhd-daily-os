/**
 * Genera un token de embed (iframe de Home Assistant → /embed/timeline).
 *
 *   cd backend && npm run embed:token                  # alcance `read`: solo lectura (por defecto)
 *   cd backend && npm run embed:token -- --interactive # alcance `interactive`: Chichi puede tocar
 *
 * Imprime DOS cosas por la salida estándar (no escribe ningún archivo ni lo guarda):
 *   - EMBED_TOKEN / EMBED_INTERACTIVE_TOKEN → el secreto. Va SOLO en la URL de la tarjeta de HA. No se guarda en el servidor.
 *   - EMBED_TOKEN_SHA256 / EMBED_INTERACTIVE_TOKEN_SHA256 → su hash. Es lo único que se guarda en Doppler (CHICHIRUTINAS_BACKEND_ENV).
 *
 * Rotación sin corte: dejar el hash viejo y añadir el nuevo separados por coma
 * (EMBED_INTERACTIVE_TOKEN_SHA256=<viejo>,<nuevo>), cambiar la tarjeta de HA y luego quitar el viejo.
 */
import crypto from 'crypto';
import { hashEmbedToken } from '../src/services/embedToken.js';

const TOKEN_BYTES = 32;
const TOKEN_PREFIX = 'cre_';

const args = process.argv.slice(2);
const unknown = args.filter(arg => arg !== '--interactive');
if (unknown.length > 0) {
  console.error(`Argumento desconocido: ${unknown.join(' ')}\nUso: npm run embed:token [-- --interactive]`);
  process.exit(1);
}

const interactive = args.includes('--interactive');
const tokenVar = interactive ? 'EMBED_INTERACTIVE_TOKEN' : 'EMBED_TOKEN';

const token = `${TOKEN_PREFIX}${crypto.randomBytes(TOKEN_BYTES).toString('base64url')}`;

console.log(`${tokenVar}=${token}`);
console.log(`${tokenVar}_SHA256=${hashEmbedToken(token).toString('hex')}`);
console.error(
  `\nAlcance: ${interactive ? 'interactive (puede completar tareas y canjear premios como Chichi)' : 'read (solo lectura)'}.` +
  `\nGuarda ${tokenVar}_SHA256 en Doppler y el token solo en la URL de HA. No lo commitees ni lo pegues en chats.`
);
