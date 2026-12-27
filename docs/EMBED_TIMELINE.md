# Timeline embebido en Home Assistant (token de lectura o interactivo)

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

## Dos alcances (cada uno con su propio token)

| | `read` (solo lectura) | `interactive` (Chichi puede tocar) |
|---|---|---|
| Variable en Doppler | `EMBED_TOKEN_SHA256` | `EMBED_INTERACTIVE_TOKEN_SHA256` |
| Generar | `npm run embed:token` | `npm run embed:token -- --interactive` |
| Lee | allowlist del timeline (abajo) | lo mismo **+** `GET /api/categories` y `GET /api/categories/type/:type` |
| Escribe | **nada** (toda escritura → 403 `embed_read_only`) | solo las 3 escrituras de la lista blanca (abajo) |
| UI en `/embed/*` | círculos, tienda e incentivos deshabilitados | círculos, tienda e incentivos habilitados |

Un token de un alcance **no vale** en el otro. Si por error el mismo hash está en las dos listas se trata como `read` (mínimo privilegio).
`GET /api/embed/status` devuelve `scope: "read" | "interactive"`; el frontend habilita acciones **solo** con `interactive` (y falla cerrado:
un alcance ausente o desconocido es de solo lectura). Aunque alguien manipulara la UI, la API aplica la lista blanca por su cuenta.

### Lectura (ambos alcances)

`GET`/`HEAD` sobre lo que pinta el timeline: `/api/tasks`, `/api/tasks/consistency`, `/api/progress`, `/api/stats`, `/api/routine`,
`/api/rewards`, `/api/settings/{task-deadline,timeline-rescroll,sensory}` y `/api/embed/status`. El alcance `interactive` suma las categorías
(taxonomía compartida, sin datos de la niña) que necesitan la tienda y los incentivos para agrupar sus fichas.

### Escrituras permitidas al alcance `interactive` (lista blanca exacta, en `backend/src/services/embedToken.ts`)

Es exactamente lo que Chichi hace sola en la app, sin PIN de padre (los mismos endpoints que ya permite el perfil de la niña):

| Método y ruta | Para qué |
|---|---|
| `POST /api/progress/complete` | tocar un círculo del timeline, o completar una tarea de incentivo |
| `POST /api/rewards/:id/redeem` | canjear un premio en la tienda |
| `POST /api/rewards/redemptions/:id/undo` | «Deshacer compra» de **su** canje dentro de la ventana de gracia |

Todo lo demás responde **403 `embed_not_allowed`** aunque el token sea válido: CRUD de tareas/premios/categorías, `uncomplete`, reordenar,
ajustes y precios, supermercado, rutinas (`PUT`/`advance`), perfiles, PIN/sesiones, ruleta, castigos, calendario, devoluciones de un padre
(`unclaim`), prerequisitos, y cualquier moneda o bono manual. `requireOrganization` / `requireParentOrg` rechazan siempre al token de embed.

Los límites de la app siguen aplicando porque los handlers son los mismos: ventana horaria del premio, límites diario/semanal/global,
cooldown anti-binge de 5 min por premio, saldo suficiente, prerequisitos, tarea «no corresponde hoy» o ya completada, y las monedas salen de
la tarea en la base (nunca del body).

### Siempre

- Fijo a una niña: `child_id = 2` (`EMBED_CHILD_ID` en el env solo si algún día cambia). Se **ignora** cualquier `childId`/`child_id` del cliente
  (body, query o headers) y se descarta cualquier `Authorization: Bearer` enviado junto al token.
- Nunca es padre ni organización.
- En `/embed/*` no hay navegación fuera del embed: la tienda y los incentivos viven en `/embed/tienda` y `/embed/incentivos` (mismo prefijo
  enmarcable que `/embed/timeline`, así que **no hay cambios de nginx**), y «Ruta» vuelve a `/embed/timeline` conservando `rows/fit/pad`.
  Las pantallas `/embed/tienda` e `/embed/incentivos` exigen alcance `interactive`; con `read` muestran «Esta pantalla es solo para ver».

## Rate limit y auditoría

- **Intentos fallidos** (cualquier alcance): 20 respuestas 401/403 por IP cada 15 min → 429. Las lecturas válidas no cuentan.
- **Escrituras del token interactivo**: 60 por IP cada 10 min → 429 `too_many_embed_writes` (aparte del `strictLimiter` de cada ruta). Cubre una
  ráfaga legítima de Chichi y frena un script.
- **Auditoría**: cada escritura hecha con el token interactivo deja una línea en los logs de PM2 con ruta, hora y resultado, sin token ni body:

  ```
  📝 [embed-audit] scope=interactive POST /api/rewards/:id/redeem path=/api/rewards/abc/redeem status=200 child=2 ip=… at=2026-12-20T21:55:02.113Z
  ```

  ```bash
  ssh deploy@server.example.com "pm2 logs chichirutinas-backend --nostream --lines 500 | grep embed-audit"
  ```

  Las peticiones fuera de la lista blanca quedan como `⚠️ [embed] petición fuera del allowlist del alcance … (MÉTODO ruta)` (también sin token).

### Riesgo residual

**Quien tenga el token interactivo puede completar tareas y canjear premios como Chichi** (y, si un premio tiene acción de Home Assistant,
dispararla) hasta que se revoque. No puede administrar nada, ver datos de otra niña ni saltarse los límites de la app, pero sí gastar sus
monedas y ganar las de las tareas abiertas. El token vive en la URL de la tarjeta de HA (visible para quien edite ese dashboard) y en la
`sessionStorage` del iframe. Mitigaciones: tratar la URL como una contraseña, rate limit, auditoría por línea, y revocación inmediata (abajo).
Rota el token si alguien ajeno vio el dashboard.

## Cómo funciona (y por qué así)

| Decisión | Motivo |
|----------|--------|
| El servidor guarda solo el **hash SHA-256** (`EMBED_TOKEN_SHA256`, en Doppler `CHICHIRUTINAS_BACKEND_ENV`) | Lo más simple: sin migración SQL (se aplican a mano), sin tabla. Una fuga del `.env` no revela el token. |
| Comparación `crypto.timingSafeEqual` de hashes contra **todos** los configurados | Tiempo constante, sin pistas de cuál coincidió. |
| Token en el **fragmento** `#t=` de la URL | El navegador no lo envía: no entra al access log de nginx ni al `Referer`. Al cargar se mueve a memoria (+ `sessionStorage`, para un reload dentro del iframe) y se quita de la URL con `history.replaceState`. |
| Header `X-Embed-Token` en vez de cookie | HA (`http://192.0.2.x`) y chichi (`https`) son *cross-site*: las cookies de terceros se bloquean (SameSite/Secure no ayudan). Sin cookie no hay CSRF ni nada que robar del navegador. |
| Sin sesión intermedia | Revocar = quitar el hash; efecto inmediato en la siguiente petición (la página lo detecta en ≤5 min y muestra «Enlace revocado»). |
| El alcance lo decide el servidor | El cliente no «elige» `interactive`: sale del hash que coincidió (`/api/embed/status`), y la API vuelve a validar método+ruta en cada petición. |
| Rate limit | Ver «Rate limit y auditoría» arriba. |
| Sin CORS nuevo | La página y la API son el mismo origen (`app.example.com`); `ALLOWED_ORIGINS` no cambia. |
| Logs | El token nunca se loguea (solo método, ruta e IP). Viaja por header, no por URL. |

## Generar el token (una vez por alcance)

```bash
cd backend
npm run embed:token                   # alcance read: EMBED_TOKEN=cre_… y EMBED_TOKEN_SHA256=…
npm run embed:token -- --interactive  # alcance interactive: EMBED_INTERACTIVE_TOKEN=cre_… y EMBED_INTERACTIVE_TOKEN_SHA256=…
```

Imprime el secreto (`…_TOKEN=cre_…` → solo en la URL de la tarjeta de HA) y su hash (`…_SHA256=…` → lo único que va al servidor). No escribe
ningún archivo. No lo pegues en chats, commits ni issues.

Guardar el hash en Doppler (el secreto `CHICHIRUTINAS_BACKEND_ENV` es el `.env` entero; se añade una línea):

```bash
umask 077
doppler secrets get CHICHIRUTINAS_BACKEND_ENV --plain --project <proyecto> --config prd > /tmp/chichi-be.env
echo 'EMBED_INTERACTIVE_TOKEN_SHA256=<hash>' >> /tmp/chichi-be.env   # o EMBED_TOKEN_SHA256=<hash> para el de lectura
doppler secrets set CHICHIRUTINAS_BACKEND_ENV="$(cat /tmp/chichi-be.env)" --project <proyecto> --config prd
rm /tmp/chichi-be.env
```

Luego `git push origin main` (el deploy refresca el `.env` desde Doppler y reinicia) o, solo si ya está desplegado el código:
`ssh deploy@server.example.com "cd /opt/chichirutinas/backend && doppler secrets get CHICHIRUTINAS_BACKEND_ENV --plain --project <proyecto> --config prd > .env && pm2 restart chichirutinas-backend --update-env"`.

Verificar sin imprimir el token (devuelve el alcance):

```bash
curl -s https://app.example.com/api/embed/status -H "X-API-Key: $VITE_API_KEY" -H "X-Embed-Token: $TOKEN"   # {"ok":true,"scope":"interactive","childId":2}
```

## Rotar (sin corte)

1. `npm run embed:token -- --interactive` (o sin flag) → token nuevo + hash nuevo.
2. Doppler: `EMBED_INTERACTIVE_TOKEN_SHA256=<hash_viejo>,<hash_nuevo>` (acepta varios, separados por coma) y reiniciar el backend.
3. Cambiar la URL de la tarjeta de HA al token nuevo.
4. Doppler: dejar solo `<hash_nuevo>` y reiniciar.

## Revocar

Quitar el hash de `EMBED_INTERACTIVE_TOKEN_SHA256` (o de `EMBED_TOKEN_SHA256`) y reiniciar el backend. Si quitas las dos variables el embed
queda deshabilitado. Todas las pantallas que usen ese token pasan a «Enlace de acceso inválido o revocado». **Revocar solo el interactivo
deja la pantalla de lectura funcionando** (cámbiale la URL al token de lectura si hace falta).

## nginx (aplicar a mano en el servidor)

`docker/nginx.vhost.example.conf` del repo es solo una plantilla. El vhost real es `/etc/nginx/sites-available/app.example.com` (como root, `ssh root@server.example.com`)
y **no lo despliega el CI**. Ese vhost manda `X-Frame-Options: SAMEORIGIN` a nivel `server` (hardening 2026-09-28), que bloquea cualquier iframe:
por eso el bloque de `/embed/` lleva sus propios `add_header` (los de un `location` reemplazan a los del `server`, así que ahí NO hay `X-Frame-Options`)
y fija `frame-ancestors`. Se añade antes de `location / {`:

```nginx
    # Camino diario embebido en Home Assistant (token de lectura o interactivo). Único path enmarcable desde los HA locales.
    location /embed/ {
        add_header Content-Security-Policy "frame-ancestors 'self' https://home.example.com http://192.0.2.10:8123 http://192.0.2.11:8123" always;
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

Para la pantalla **interactiva** (Chichi toca los círculos, la tienda y los incentivos) es la misma tarjeta con el token interactivo; tienda e
incentivos se abren dentro del mismo iframe (`/embed/tienda`, `/embed/incentivos`) y «Ruta» regresa al timeline:

```yaml
type: iframe
url: https://app.example.com/embed/timeline?rows=3&fit=height&pad=0#t=<TOKEN_INTERACTIVO>
aspect_ratio: 165%
```

Las pantallas de tienda e incentivos ocupan todo el alto del iframe (no usan `fit`; el carril de 25 rem cabe en ~504 px de ancho).
