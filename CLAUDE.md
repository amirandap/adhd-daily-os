# ChichiRutinas — Contexto para Claude

App gamificada para que niños y niñas con TDAH o TEA maneje rutinas diarias con sistema de monedas.

## Servidor de producción

> **Reverificado 2026-09-10** (`dig`, vhost nginx, `pm2 list`, prueba de API key end-to-end).
> Historial del baile de servidores: el doc apuntó a `203.0.113.10`, se "corrigió" a
> `203.0.113.13` (chatwoot-do1) el 2026-08-18, y el 2026-09-06 una migración movió la app
> **de vuelta** a `203.0.113.10` bajo `github-deploy` + nginx (vhost propio, cert LE, token
> Doppler) sin actualizar este doc ni el CI. El 2026-09-10 el sitio estaba en 401 total porque
> (a) el bundle live se había compilado con `VITE_API_KEY` vacía y (b) el CI seguía desplegando
> a chatwoot-do1, donde el backend ya estaba `stopped`. Ambas causas resueltas ese día.

```
Host:    203.0.113.10  (hostname: digitaloc-ubuntu25)
User:    github-deploy   (deploy/CI)  ·  root (admin, vía alias docean_ubuntu)
Proxy:   nginx
Acceso:  ssh docean_ubuntu            # entra como root
         ssh github-deploy@203.0.113.10   # usuario de deploy
```

Droplet **compartido** (misma caja que doctorcita, gpesports, sdkarting, vivaldi, ramonlizardo,
MCPs, etc. — ~20 procesos pm2 bajo `github-deploy`). El proxy es **nginx** (no Caddy), vhost en
`/etc/nginx/sites-enabled/app.example.com`: `location /api/` → `proxy_pass
http://127.0.0.1:3001/api/`; el resto sirve `/opt/chichirutinas/dist` estático con
`try_files $uri $uri/ /index.html`. Cert Let's Encrypt propio en el server
(`/etc/letsencrypt/live/app.example.com/`).

> El backend viejo en chatwoot-do1 (`203.0.113.13`) quedó **stopped** a propósito — no lo
> reinicies ni despliegues ahí. Si `app.example.com` deja de resolver a `203.0.113.10`,
> el DNS se movió otra vez: verificá con `dig +short app.example.com` antes de tocar nada.

⚠️ **`GET /health` no está bajo `/api/`**, así que nginx NO lo proxea al backend — pegarle desde
afuera devuelve el `index.html` de la SPA (200, fallback de `try_files`, no el health real). Para
chequear el backend de verdad: `ssh docean_ubuntu "curl -s http://localhost:3001/health"`, o
cualquier ruta bajo `/api/` desde afuera (ej. `curl https://app.example.com/api/tasks -H
'x-api-key: <API_SECRET>'`).

### Paths en el servidor

| Qué | Path |
|-----|------|
| Frontend compilado (servido por nginx) | `/opt/chichirutinas/dist/` |
| Backend compilado | `/opt/chichirutinas/backend/dist/` |
| .env backend (API_SECRET, DB, HA) | `/opt/chichirutinas/backend/.env` |
| ecosystem.config.cjs | `/opt/chichirutinas/ecosystem.config.cjs` |
| Logs PM2 | `/opt/chichirutinas/logs/` |
| nginx vhost | `/etc/nginx/sites-enabled/app.example.com` |
| token Doppler en el server | `/etc/doppler/repos.token` (project `repos`, owner `github-deploy`) |

### PM2 — corre bajo `github-deploy` en este droplet

`chichirutinas-backend` (puerto 3001, `fork`, `instances: 1`) corre en el pm2 daemon de
**`github-deploy`**, junto al resto de los proyectos de la caja. El CI entra por SSH como
`github-deploy`, así que `pm2` sin sudo ya habla con el daemon correcto.

Comandos útiles (equivalentes: `docean_ubuntu` entra como root, `pm2` de root NO ve este
proceso — usá `sudo -u github-deploy pm2 …` o entrá como `github-deploy@203.0.113.10`):
```bash
ssh github-deploy@203.0.113.10 "pm2 list"
ssh github-deploy@203.0.113.10 "pm2 logs chichirutinas-backend --lines 50"
ssh github-deploy@203.0.113.10 "pm2 restart chichirutinas-backend --update-env"
```

## CI/CD — GitHub Actions

**Reapuntado 2026-09-10** al servidor real (`203.0.113.10` / `github-deploy`, key CI dedicada
`~/.ssh/id_ed25519_chichi_ci` cuyo `.pub` está en `github-deploy@203.0.113.10:~/.ssh/authorized_keys`).
Antes apuntaba a `203.0.113.13` / `root` (chatwoot-do1), que dejó de servir tráfico el 2026-09-06.
**Preferir siempre dejar que el CI haga el deploy** (`git push origin main`) en vez de rsync manual —
queda log de Actions verificable (`gh run watch`).

Push a `main` → `.github/workflows/deploy.yml`:
1. **Build frontend** — lint + typecheck, luego **jala `CHICHIRUTINAS_FRONTEND_ENV` de Doppler**
   (`repos`/`prd`) a `.env.production.local`, con **guard fail-fast** si `VITE_API_KEY` viene
   vacía/corta. Tras `vite build`, un paso **verifica que la key quedó embebida en el bundle**
   (`grep -F` contra `dist/assets/index-*.js`) y aborta si no. → artifact `frontend-dist`
2. **Build backend** — typecheck + tsc → artifact `backend-dist`
3. Antes de reiniciar, el job **refresca `backend/.env` de Doppler** (`doppler secrets get
   CHICHIRUTINAS_BACKEND_ENV --project repos --config prd`) leyendo el token de
   `/etc/doppler/repos.token` en el server — un `.env` editado a mano se pierde en el próximo
   deploy si no se actualiza también en Doppler.
4. rsync artifacts → `npm ci --omit=dev` → `pm2 startOrRestart` (como `github-deploy`) → health
   check interno (`localhost:3001/health` — no pasa por nginx).

**Secrets en GitHub** (única fuente de verdad de los `VITE_*` es Doppler, no GitHub):

| Secret | Valor |
|--------|-------|
| `SSH_HOST` | `203.0.113.10` |
| `SSH_USERNAME` | `github-deploy` |
| `SSH_KEY` | privada de `~/.ssh/id_ed25519_chichi_ci` (ed25519 dedicada al CI de este repo) |
| `DOPPLER_TOKEN` | service token read-only `github-actions-ci` de `repos`/`prd` (para el build del frontend) |

> Los secrets `VITE_API_KEY` / `VITE_API_URL` de GitHub **ya no se usan** — el build los saca de
> Doppler `CHICHIRUTINAS_FRONTEND_ENV`. Fueron la causa raíz del 401 del 2026-09-10 (segundo lugar
> donde vivía la key, se desincronizó y quedó vacío). Si siguen en la lista de secrets, borralos.

El CI en PRs corre solo lint+build+tests (sin deploy) — `.github/workflows/ci.yml`.

### Deploy manual (solo si el CI está roto o urge algo antes de que corra)

Preferir siempre `git push origin main` y dejar correr `.github/workflows/deploy.yml`. Si hace falta
manual, el target es `github-deploy@203.0.113.10` (o `docean_ubuntu` para pasos como root):

```bash
# 1. Backend (si cambió)
cd backend && npm run build

# 2. Frontend — ⚠️ Vite NO lee VITE_API_KEY desde variables de shell (probado
#    2026-07-16: `VITE_API_KEY=xxx npx vite build` bakea la key VACÍA → sitio
#    entero en 401 con "VITE_API_KEY not configured"). Vite solo carga vars VITE_
#    desde archivos .env. Y NUNCA escribir la key en .env.production (está
#    trackeado en git). Solución: escribirla en .env.production.local (Vite lo
#    carga en --mode production, y .env.* está gitignoreado → nunca se comitea).
KEY=$(doppler secrets get CHICHIRUTINAS_FRONTEND_ENV --project repos --config prd --plain | grep '^VITE_API_KEY=' | cut -d= -f2-)
[ ${#KEY} -ge 10 ] || { echo "ABORT: key de Doppler vacía"; exit 1; }
printf 'VITE_API_KEY=%s\nVITE_API_URL=https://app.example.com\n' "$KEY" > .env.production.local
npx vite build --mode production
# VERIFICAR que la key quedó baked ANTES de desplegar (si no, sitio en 401):
ENTRY=$(grep -o 'index-[^"]*\.js' dist/index.html | head -1)
grep -Fq "$KEY" "dist/assets/$ENTRY" && echo "✓ key baked en $ENTRY" || { echo "✗ KEY VACÍA — no desplegar"; exit 1; }
rm -f .env.production.local   # limpiar (ya está gitignoreado, pero por higiene)

# 3. Deploy
DEPLOY=github-deploy@203.0.113.10
rsync -avz --delete dist/ $DEPLOY:/opt/chichirutinas/dist/                       # frontend
rsync -avz backend/dist/ $DEPLOY:/opt/chichirutinas/backend/dist/               # backend, si cambió
ssh $DEPLOY "cd /opt/chichirutinas/backend && npm ci --omit=dev"                # si cambiaron deps
ssh $DEPLOY "pm2 restart chichirutinas-backend --update-env"

# 4. Verificar (health real, no vía nginx — ver nota arriba):
ssh $DEPLOY "curl -s http://localhost:3001/health"
NEWENTRY=$(curl -s https://app.example.com/ | grep -o 'index-[^"]*\.js' | head -1)
echo "deployed entry: $NEWENTRY"   # debe coincidir con dist/ local
# Confirmar que el bundle SERVIDO tiene la key (no vacía) — el check que faltaba:
curl -s "https://app.example.com/assets/$NEWENTRY" | grep -Fq "$KEY" \
  && echo "✓ bundle desplegado tiene la key" || echo "✗ bundle en 401 — key vacía"
```

> **Nota (2026-07-16):** un deploy manual metió un bundle con `VITE_API_KEY` vacía
> (la receta vieja usaba shell-vars que Vite ignora) → env-urls/browser-sessions y
> todo lo demás en 401 "solo cargando la página". El fix fue el método
> `.env.production.local` de arriba. **Siempre correr el grep de verificación de la
> key contra el bundle antes y después de desplegar.**

Si el `.env` del backend necesita un cambio, aplicarlo en **ambos lados**: `ssh github-deploy@203.0.113.10` a mano en `/opt/chichirutinas/backend/.env` (efecto inmediato) *y* en el secret de Doppler `CHICHIRUTINAS_BACKEND_ENV` (`project repos`, `config prd`) — si no, el próximo deploy (manual o automático) lo revierte.

## Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind + React Query
- **Backend**: Node 20 + Express + TypeScript (`backend/src/`)
- **DB**: MariaDB/MySQL — MCP `db-chichirutinas` para queries directas desde Claude
- **Doppler**: instalado en el servidor pero sin proyecto configurado para chichirutinas

## Multi-tenant

| child_id | nombre | notas |
|----------|--------|-------|
| 1 | Demo Child | Solo 2 movimientos huérfanos (24 mayo 2026). `active=FALSE` (jul 2026) para que no compita como "hijo por defecto" del org de Chichi. Ignorar. |
| 2 | **Chichi** | **Producción real.** Único hijo `active=TRUE` en el org de Chichi. |

`DEFAULT_CHILD_ID` (env var) ya no existe — el fallback fue eliminado de `mysql.ts` (jul 2026). La resolución de child ahora es: JWT legacy → sesión better-auth resuelta contra el único hijo `active=TRUE` del org (sin default si hay 0 o >1). Ver `middleware/auth.ts`'s `resolveChildIdFromSession`.

Siempre verificar con: `SELECT child_id, COUNT(*), SUM(coins_change) FROM activity_log GROUP BY child_id`

## Base de datos — tablas clave

| tabla | para qué |
|-------|----------|
| `activity_log` | Fuente de verdad de monedas. `coins_change +/-`. Filtrar siempre por `child_id`. |
| `rewards` | Premios: `id (varchar)`, `name`, `cost`, `base_cost`, `price_trend`, `ha_action`, `*_redeem_limit` |
| `reward_price_history` | Auditoría de cambios de precio |
| `tasks` | Rutinas diarias |
| `children` | id, name |
| `users` | Login: padres (email/pass vía better-auth) y niños (`role='child'`, `pin_hash`). |
| `child_sessions` | Sesiones del login por PIN. `id`=jti (va en el JWT como `sid`), `revoked_at`. Hace revocable el token que nunca expira. Ver abajo. |

## Auth de niños (login por PIN) — sesiones revocables

El login por PIN (`POST /api/child-auth/login`) emite un JWT **sin expiración** (jul 2026). Para poder revocarlo, cada login crea una fila en `child_sessions` cuyo `id` viaja en el token como `sid`. `requireChild` valida en cada request que el `sid` exista y no esté revocado (falla cerrado ante error de DB). Tokens viejos sin `sid` son rechazados → fuerzan un re-login limpio.

**Gestión desde el panel de papá** (pestaña "🔐 Accesos" en `/admin`, componente `src/components/admin/AccessTab.tsx`):
- `GET/PUT /api/child-auth/manage/children/:userId/pin` — cambiar PIN (revoca las sesiones de ese niño).
- `GET /api/child-auth/manage/sessions` + `DELETE /api/child-auth/manage/sessions/:id` — ver/cerrar sesiones activas.
- Gateado por `requireParentOrg` (middleware/auth.ts): resuelve la org **solo** desde la sesión better-auth del padre, nunca del JWT — así un JWT de niño no puede tocar estos endpoints. Todo scoping por `organization_id`.

## Lógica de precios dinámicos

- Cada redeem: `cost × 1.5` (cap: `base_cost × 3`)
- Cron nocturno: `cost ÷ 1.5` si no fue canjeado ese día
- Reset manual: `UPDATE rewards SET cost = base_cost, price_trend = 'stable' WHERE id = ?`

## Cooldown anti-binge

5 min entre redeems del mismo premio. Implementado con:
1. In-memory Map sincrónico (antes del await) — bloquea ráfagas simultáneas
2. Check SQL como fallback post-restart

Con `instances: 1` (fork mode) el Map funciona correctamente.

## API — endpoints principales

```
GET  /api/timeline                                              — actividad del día
GET  /api/timeline?mode=history&type=reward|task&limit=N&offset=N — historial paginado
POST /api/rewards/:id/redeem                                    — canjear premio
GET  /api/rewards/price-history                                 — cambios de precio
GET  /api/stats                                                 — balance y stats
GET  /health                                                    — health check (sin auth)
```

## Rutas del frontend

| URL | Vista |
|-----|-------|
| `/` | MVPView — vista de Chichi |
| `/tienda` | Shop de premios |
| `/timeline` | Timeline del día |
| `/papa` | Vista de papá |
| `/admin` | AdminPanel (Tareas / Recompensas / Categorías / Config / **Historial**) |

## Estructura de módulos (post-refactor jul 2026)

Los 7 "god files" (>800 líneas) se dividieron en módulos cohesivos. Al buscar código, mirar primero estas carpetas:

| Carpeta / archivo | Qué contiene |
|---|---|
| `src/components/MVPView.tsx` (693) | Orquestador de la vista de Chichi. La lógica vive en hooks: |
| `src/hooks/mvp/` | `useMvpUiState` (reducer de flags de UI), `usePurchaseFlow` (3 flujos de compra), `useTaskInteractions` (click/uncomplete/feedback/reorder/drag) |
| `src/components/mvp/` | `RewardInfoModal` |
| `src/components/AdminPanel.tsx` (162) | Solo contenedor de tabs + contadores. Cada tab es un componente en `src/components/admin/`: |
| `src/components/admin/` | `TasksAdminSection`, `RewardsAdminSection`, `CategoriesAdminSection`, `HAConfigPanel`, `ActivityHistoryPanel`, `CastigosTab`, `AccessTab` (PIN/sesiones). Las 3 CRUD se mantienen montadas (`hidden`) para que su estado de filtros persista al cambiar de tab. |
| `src/components/supermercado/` | Pantallas y modales del módulo supermercado (SupermercadoView, ProductsView, InvoicesView los importan). Tipos compartidos en `types.ts`. Hooks: `useInvoiceEditing`. |
| `backend/src/routes/supermercado.ts` + `supermercado-variants.ts` | Router de supermercado; variants en su propio router (mismo prefijo). Helpers de negocio en `backend/src/services/supermercado.service.ts`. |
| `backend/src/routes/supermercado-invoices.ts` | Rutas delgadas; la lógica (parsing de secciones, `findOrCreateVariant`, transacción de `/import`) está en `backend/src/services/supermercado-invoices.service.ts`. |

**Regla:** ningún archivo debe volver a superar 800 líneas — al crecer una vista/router, extraer a estos módulos.

## Desarrollo local

```bash
npm install   # instala frontend + backend (postinstall automatico)
npm run dev   # frontend :5173 + backend :3001
```

## Historial de bugs importantes

| fecha | bug | fix |
|-------|-----|-----|
| jun 2026 | 5 redeems simultáneos bypassaron cooldown de 5 min | In-memory Map en `rewards.ts` antes del await |
| jun 2026 | Corrección +120 monedas en child_id=1 en vez de child_id=2 | `UPDATE activity_log SET child_id=2 WHERE id=307` |
| jun 2026 | YouTube a 90 monedas (3×) por redeems duplicados | `UPDATE rewards SET cost=base_cost, price_trend='stable' WHERE id='youtube-tv-30min'` |
| 2026-07-10 | `MYSQL_PASSWORD` en `.env` truncado por `dotenv`: el valor sin comillas (`***REDACTED-ROTATED-PASSWORD***`) se cortaba en el `#` (tratado como comentario), dejando solo `"YO4"`. Rota desde 2026-07-05 (cuando se agregó el paso de CI que refresca `.env` desde Doppler) — **todas** las queries del backend fallaban con `Access denied`, sin que nadie lo notara por ~5 días. | Comillas en el valor: `MYSQL_PASSWORD="***REDACTED-ROTATED-PASSWORD***"` — corregido en el `.env` del servidor **y** en el secret de Doppler `CHICHIRUTINAS_BACKEND_ENV` (si no, el próximo deploy lo revierte) |
| 2026-07-10 | JWT del login por PIN (niño) expiraba a los 7 días (`JWT_EXPIRES_IN`), sin refresh ni aviso en la UI — Chichi quedó bloqueada silenciosamente ~8 días (`activity_log` sin filas desde 2026-07-02) | `jwt.sign(payload, JWT_SECRET)` sin `expiresIn` en `backend/src/routes/auth.ts` — el token ya no vence. Un token viejo ya emitido sigue vencido; requiere un re-login una vez |
| 2026-07-10 | `AuthContext` solo chequeaba que el token *existiera* en `localStorage`, no que fuera válido — un 401 dejaba a React Query reintentando indefinidamente contra un token muerto en vez de mandar a login. Además `/tienda`, `/timeline`, `/calendario` y la ruta catch-all renderizaban `MVPView`/`TimelineView` sin ningún `ProtectedRoute` | `api.service.ts` dispara evento `chichi:auth-expired` en cualquier 401 → `AuthContext` limpia el token legacy → `react-query` no reintenta en `Unauthorized` → esas rutas ahora pasan por `ProtectedRoute` |
| 2026-07-10 | Deploy manual (sin Actions) con `npm run build` sin exportar `VITE_API_KEY` → bundle con la key vacía → **sitio completo en 401** (no solo Chichi). Casi se comitea el secreto: `.env.production` resultó estar trackeado en git pese al patrón `.env.*` de `.gitignore` (no aplica retroactivo a archivos ya trackeados) | Rebuild inyectando `VITE_API_KEY` por variable de shell (nunca escribir en `.env.production`), `git checkout -- .env.production` antes de cualquier commit. Ver receta completa en "Deploy manual" arriba |

## pm2 en el servidor real — ver "Servidor de producción" arriba

> Fuente de verdad única: la sección "Servidor de producción" al inicio del archivo
> (`203.0.113.10` / `digitaloc-ubuntu25`, nginx, pm2 bajo `github-deploy`). Reverificado
> 2026-09-10. No dupliques los datos acá.

El deploy real es por CI (`git push origin main` → GitHub Actions → `pm2 startOrRestart`). No
edites `/opt/chichirutinas` a mano ni uses rsync/scp como flujo normal — el próximo push del CI
sobrescribe esos cambios sin aviso. Deploy manual solo como excepción, ver receta arriba.
| 2026-07-13 | `AIRTABLE_API_KEY` hardcodeado en `src/components/IncidentReportForm.tsx` (oct 2025, integración Airtable abandonada) quedó expuesto en git history; el archivo se borró en feb 2026 (`ac69fb1`) por ese leak, pero la key siguió viva en Doppler `CHICHIRUTINAS_BACKEND_ENV` y en el `.env` de prod ~5 meses sin que nada la usara | `AIRTABLE_API_KEY` y `AIRTABLE_BASE_ID` eliminados de Doppler y del `.env` del servidor. El feature de incidentes se reconstruyó contra MySQL (`/api/incidentes`, migración `009_registro_incidentes.sql`) sin depender de Airtable |
| 2026-09-10 | Sitio completo en 401 ("API key required") — 2 causas: (1) el bundle live en `203.0.113.10:/opt/chichirutinas/dist` se había compilado con `VITE_API_KEY` vacía; (2) el CI (`SSH_HOST`) seguía apuntando a `203.0.113.13` (chatwoot-do1), servidor que quedó fuera de servicio en la migración del 2026-09-06, así que ningún push actualizaba el server real. `VITE_API_KEY` vivía a la vez en un secret de GitHub (vacío) y en Doppler — se desincronizaron sin que nadie lo notara porque Vite bakea string vacío sin fallar. | (1) Rebuild con la key de Doppler + rsync manual al server real. (2) Secrets `SSH_HOST`/`SSH_USERNAME`/`SSH_KEY` reapuntados a `203.0.113.10`/`github-deploy`/key CI dedicada; `deploy.yml` ahora saca `VITE_API_KEY` de Doppler `CHICHIRUTINAS_FRONTEND_ENV` (nuevo secret `DOPPLER_TOKEN`) con guard fail-fast + verificación de que la key quedó embebida en el bundle antes de desplegar. Secrets `VITE_*` de GitHub quedan obsoletos. |
