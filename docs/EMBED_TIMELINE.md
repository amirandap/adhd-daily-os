# Timeline embebido en Home Assistant (token de solo lectura)

El camino diario de Chichi se puede mostrar en un iframe de Home Assistant **sin pedir el PIN**:

```
https://app.example.com/embed/timeline#t=<TOKEN>
```

(opcional `?height=500` antes del `#`; sin él usa 580 px y nunca más que la altura del iframe). Para que se adapte solo al
tamaño del iframe, ver [Parámetros de ajuste](#parámetros-de-ajuste-opt-in).

## Parámetros de ajuste (opt-in)

El host solo decide el tamaño del iframe; el embed se adapta solo, sin `transform`/`translate` de CSS en el host. Todo va en la
query (antes del `#`) y **sin ninguno el comportamiento es el de siempre** (`?height=` o 580 px, centrado del par [anterior, próxima]).

| Parámetro | Valores | Efecto |
|-----------|---------|--------|
| `rows=N` | entero 1–6 | Centra en el scroll el grupo de **N filas consecutivas** que incluye la próxima actividad: con `3`, [anterior, próxima, siguiente]; con `2`, el par [anterior, próxima]. El alto del grupo se **mide en el DOM** (el paso entre filas varía: 188, 220 px…). Cerca del inicio/fin de la lista la ventana se corre para conservar N filas. Funciona también en `/timeline`. |
| `fit=width` | — | Escala **toda** la UI para que el carril (400 px + padding lateral) llene el ancho del iframe. |
| `fit=height` | requiere `rows` | Escala toda la UI para que la barra de monedas + las N filas del grupo destino llenen **exactamente** el alto del iframe. El ancho natural pasa a ser `ancho_iframe / escala`: si es menor que 400 px, las tarjetas se estrechan un poco. |
| `fit=contain` | requiere `rows` | El menor de los dos factores: nunca recorta ni a lo ancho ni a lo alto. |
| `pad=px` | 0–48 (por defecto 16) | Padding lateral del carril en modo embed. `pad=0` no desperdicia ancho. |

Notas:

- `fit` solo aplica en `/embed/*` (o `?embed=1`); `fit=height`/`contain` sin `rows` se ignoran. Con `fit`, `?height=` se ignora: manda el iframe.
- La escala es un `transform: scale()` interno (el contenido se dimensiona a `iframe / escala`, así que no hay barras ni huecos y el
  scroll táctil sigue siendo nativo). Todas las medidas usan `offsetTop`/`offsetHeight` (sin escalar), por eso no dependen de la animación de entrada.
- Se recalcula con `ResizeObserver` (tamaño del iframe, tarjetas que cargan, cambios de lista) en el mismo frame, sin parpadeo: el embed
  permanece oculto hasta el primer ajuste. Un cambio de contenido no recentra mientras haya un toque/rueda en los últimos 1,5 s, y el
  re-scroll por inactividad (`timelineRescrollSeconds`) sigue igual.
- Con `fit=height` la escala sale del grupo destino actual: al completarse una actividad y moverse el destino puede cambiar unas décimas.
- Limitación conocida: si el ancho natural baja de 400 px (solo con `fit=height` en un iframe muy angosto) el conector punteado se estira
  horizontalmente y su extremo puede quedar unos px fuera del centro del círculo.

## Qué puede y qué no puede el token

- **Solo `GET`/`HEAD`** y solo sobre lo que pinta el timeline: `/api/tasks`, `/api/tasks/consistency`, `/api/progress`,
  `/api/stats`, `/api/routine`, `/api/rewards`, `/api/settings/{task-deadline,timeline-rescroll,sensory}` y `/api/embed/status`
  (allowlist en `backend/src/services/embedToken.ts`). Todo lo demás —completar tareas, monedas, tienda, ajustes, supermercado—
  responde **403 `embed_read_only`** aunque el token sea válido.
- Fijo a una niña: `child_id = 2` (`EMBED_CHILD_ID` en el env solo si algún día cambia).
- Nunca es padre ni organización: `requireParentOrg` / `requireOrganization` lo rechazan.
- La UI en `/embed/*` es de solo lectura: círculos, tienda e incentivos deshabilitados, sin navegación, sin banner PWA.

## Cómo funciona (y por qué así)

| Decisión | Motivo |
|----------|--------|
| El servidor guarda solo el **hash SHA-256** (`EMBED_TOKEN_SHA256`, en Doppler `CHICHIRUTINAS_BACKEND_ENV`) | Lo más simple: sin migración SQL (se aplican a mano), sin tabla. Una fuga del `.env` no revela el token. |
| Comparación `crypto.timingSafeEqual` de hashes contra **todos** los configurados | Tiempo constante, sin pistas de cuál coincidió. |
| Token en el **fragmento** `#t=` de la URL | El navegador no lo envía: no entra al access log de nginx ni al `Referer`. Al cargar se mueve a memoria (+ `sessionStorage`, para un reload dentro del iframe) y se quita de la URL con `history.replaceState`. |
| Header `X-Embed-Token` en vez de cookie | HA (`http://10.0.0.x`) y chichi (`https`) son *cross-site*: las cookies de terceros se bloquean (SameSite/Secure no ayudan). Sin cookie no hay CSRF ni nada que robar del navegador. |
| Sin sesión intermedia | Revocar = quitar el hash; efecto inmediato en la siguiente petición (la página lo detecta en ≤5 min y muestra «Enlace revocado»). |
| Rate limit | 20 respuestas de error (401/403) por IP cada 15 min → 429. Las lecturas válidas no cuentan. |
| Sin CORS nuevo | La página y la API son el mismo origen (`app.example.com`); `ALLOWED_ORIGINS` no cambia. |
| Logs | El token nunca se loguea (solo método, ruta e IP). Viaja por header, no por URL. |

## Generar el token (una vez)

```bash
cd backend && npm run embed:token
```

Imprime `EMBED_TOKEN=cre_…` (secreto → solo en la URL de la tarjeta de HA) y `EMBED_TOKEN_SHA256=…` (lo único que va al servidor).
No lo pegues en chats, commits ni issues.

Guardar el hash en Doppler (el secreto `CHICHIRUTINAS_BACKEND_ENV` es el `.env` entero; se añade una línea):

```bash
umask 077
doppler secrets get CHICHIRUTINAS_BACKEND_ENV --plain --project repos --config prd > /tmp/chichi-be.env
echo 'EMBED_TOKEN_SHA256=<hash>' >> /tmp/chichi-be.env
doppler secrets set CHICHIRUTINAS_BACKEND_ENV="$(cat /tmp/chichi-be.env)" --project repos --config prd
rm /tmp/chichi-be.env
```

Luego `git push origin main` (el deploy refresca el `.env` desde Doppler y reinicia) o, solo si ya está desplegado el código:
`ssh github-deploy@203.0.113.10 "cd /opt/chichirutinas/backend && doppler secrets get CHICHIRUTINAS_BACKEND_ENV --plain --project repos --config prd > .env && pm2 restart chichirutinas-backend --update-env"`.

## Rotar (sin corte)

1. `npm run embed:token` → token nuevo + hash nuevo.
2. Doppler: `EMBED_TOKEN_SHA256=<hash_viejo>,<hash_nuevo>` (acepta varios, separados por coma) y reiniciar el backend.
3. Cambiar la URL de la tarjeta de HA al token nuevo.
4. Doppler: dejar solo `<hash_nuevo>` y reiniciar.

## Revocar

Quitar el hash de `EMBED_TOKEN_SHA256` (o la variable entera → el embed queda deshabilitado) y reiniciar el backend.
Todas las pantallas que lo usen pasan a «Enlace de acceso inválido o revocado».

## nginx (aplicar a mano en el servidor)

`nginx.conf` del repo es solo una plantilla. El vhost real es `/etc/nginx/sites-available/app.example.com` (como root, `ssh do-pm2`)
y **no lo despliega el CI**. Ese vhost manda `X-Frame-Options: SAMEORIGIN` a nivel `server` (hardening 2026-09-28), que bloquea cualquier iframe:
por eso el bloque de `/embed/` lleva sus propios `add_header` (los de un `location` reemplazan a los del `server`, así que ahí NO hay `X-Frame-Options`)
y fija `frame-ancestors`. Se añade antes de `location / {`:

```nginx
    # Camino diario embebido en Home Assistant (solo lectura). Único path enmarcable desde los HA locales.
    location /embed/ {
        add_header Content-Security-Policy "frame-ancestors 'self' https://home.example.com http://192.0.2.235:8123 http://192.0.2.111:8123" always;
        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "no-referrer" always;
        add_header Cache-Control "no-cache" always;
        try_files /index.html =404;
    }
```

Verificar y recargar:

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -sI https://app.example.com/embed/timeline | grep -iE 'content-security-policy|x-frame-options'   # CSP con los 2 HA, sin X-Frame-Options
curl -sI https://app.example.com/timeline        | grep -iE 'content-security-policy|x-frame-options'   # X-Frame-Options: SAMEORIGIN
```

Todo lo demás sigue con `X-Frame-Options: SAMEORIGIN`: ninguna otra ruta se puede enmarcar desde los HA locales.

## Home Assistant

Un iframe `https` dentro de un dashboard `http` **carga sin problema**: el contenido mixto solo bloquea sub-recursos `http` dentro de una página `https`,
no al revés. Tarjeta (vista `chichi` del dashboard `tablet-home-portal`):

```yaml
type: iframe
url: https://app.example.com/embed/timeline?height=500#t=<TOKEN>
aspect_ratio: 120%
```

(en una vista tipo panel, `type: iframe` ocupa todo el alto; `aspect_ratio` solo aplica en vistas normales).

Con ajuste automático (3 filas exactas centradas, sin hacks de CSS en el host; el tamaño lo da el iframe):

```yaml
type: iframe
url: https://app.example.com/embed/timeline?rows=3&fit=height&pad=0#t=<TOKEN>
aspect_ratio: 165%
```
