# ChichiRutinas — Contexto para Claude

App gamificada para que niños y niñas con TDAH o TEA maneje rutinas diarias con sistema de monedas.

## Servidor de producción

> **Corregido 2026-08-18.** Este archivo documentaba `203.0.113.10` como servidor de
> producción — **es incorrecto y nunca lo fue** para este dominio (verificado: `app.example.com`
> no resuelve ahí, y ese droplet no tiene ni tuvo ningún proceso `chichirutinas-backend`). El
> servidor real se descubrió inspeccionando a qué IP resuelve realmente `app.example.com` y qué
> Caddyfile la sirve. `203.0.113.10` (alias SSH `docean_ubuntu`) es un droplet real pero de
> **otros** proyectos (doctorcita, gpesports, sdkarting, MCPs de DB) — no toques ahí nada de
> chichirutinas. El CI/CD llevaba apuntando ahí desde siempre (nunca se validó de punta a punta por
> la excusa de "sin créditos de Actions"), y por eso nadie lo notó.

```
Host:    203.0.113.13  (hostname interno: chatwoot-do1)
User:    root
Key:     ~/.ssh/id_ed25519_dockerocean
Acceso:  ssh chatwoot_do   (alias equivalente: dockerocean)
```

Droplet **compartido**: además de chichirutinas corre Chatwoot, `apex`/`apex-portal`
(gpesportsrd.com), y otros sites vía **Caddy** (no nginx). El proxy es Caddy, config en
`/etc/caddy/Caddyfile` — bloque `app.example.com`: `handle /api/*` → `reverse_proxy
127.0.0.1:3001`, el resto sirve `/opt/chichirutinas/dist` como estático con `try_files`.

⚠️ **`GET /health` no está bajo `/api/*`**, así que Caddy NO lo proxea al backend — pegarle desde
afuera devuelve el `index.html` de la SPA (200, pero es el fallback de `try_files`, no el health
real). Para chequear el backend de verdad: `ssh chatwoot_do "curl -s http://localhost:3001/health"`,
o cualquier ruta bajo `/api/` desde afuera (ej. `curl https://app.example.com/api/tasks` con
`x-api-key`).

### Paths en el servidor

| Qué | Path |
|-----|------|
| Frontend compilado (servido por Caddy) | `/opt/chichirutinas/dist/` |
| Backend compilado | `/opt/chichirutinas/backend/dist/` |
| .env backend (API_SECRET, DB, HA) | `/opt/chichirutinas/backend/.env` |
| ecosystem.config.cjs | `/opt/chichirutinas/ecosystem.config.cjs` |
| Logs PM2 | `/opt/chichirutinas/logs/` |
| Caddy config | `/etc/caddy/Caddyfile` (bloque `app.example.com`) |

### PM2 — corre bajo root en este droplet (NO github-deploy)

A diferencia de otros repos de Alejandro (donde el patrón es `github-deploy` con sudoers acotado),
en **este** droplet compartido el proceso que sirve tráfico real de chichirutinas
(`chichirutinas-backend`, puerto 3001) corre bajo el **pm2 de root** — así se lo encontró
funcionando (estable, no algo que se decidió ahora). Existe un usuario `github-deploy` en este
droplet con una key dedicada (`github-actions-deploy`, usada por otros repos como `apex`), pero
`chichirutinas` nunca tuvo ese acceso configurado — el CI se apuntó directo a `root` el 2026-08-18
al corregir el pipeline, que es lo que realmente estaba sirviendo tráfico. Migrar a `github-deploy`
propiamente (least privilege) queda pendiente como mejora futura, no bloqueante.

Comandos útiles:
```bash
ssh chatwoot_do "pm2 list"
ssh chatwoot_do "pm2 logs chichirutinas-backend --lines 50"
ssh chatwoot_do "pm2 restart chichirutinas-backend --update-env"
```

## CI/CD — GitHub Actions

**Corregido 2026-08-18** — `SSH_HOST`/`SSH_USERNAME`/`SSH_KEY` apuntaban al droplet equivocado
(`203.0.113.10` como `github-deploy`, un usuario que ni existe en el servidor real). Actualizados a
`203.0.113.13` / `root` / `~/.ssh/id_ed25519_dockerocean`. La nota vieja sobre "Actions sin
créditos desde 2026-07-10" puede haber sido parte del problema (o una tapadera para que nadie
notara que tampoco habría funcionado contra el host correcto). **Preferir siempre dejar que el CI
haga el deploy** (`git push origin main`) en vez de rsync manual — así no se satura el droplet
compartido con builds/pasos manuales y queda un log de Actions verificable (`gh run watch`).

Push a `main` → `.github/workflows/deploy.yml`:
1. Build frontend (lint + typecheck + vite build) → artifact `frontend-dist`
2. Build backend (typecheck + tsc) → artifact `backend-dist`
3. Antes de reiniciar, el job **refresca `backend/.env` jalándolo de Doppler** (`doppler secrets get CHICHIRUTINAS_BACKEND_ENV --project repos --config prd`) — un `.env` editado a mano en el servidor se pierde en el próximo deploy si no se actualiza también en Doppler.
4. rsync artifacts al servidor → `npm ci --omit=dev` → `pm2 startOrRestart` (como root) → health check (interno, `localhost:3001/health` — no pasa por Caddy)

**Secrets en GitHub:**

| Secret | Valor |
|--------|-------|
| `SSH_HOST` | `203.0.113.13` |
| `SSH_USERNAME` | `root` |
| `SSH_KEY` | llave `~/.ssh/id_ed25519_dockerocean` |
| `VITE_API_URL` | `https://app.example.com` |
| `VITE_API_KEY` | mismo valor que `API_SECRET` en backend/.env |

El CI en PRs corre solo lint+build (sin deploy) — `.github/workflows/ci.yml`.

### Deploy manual (solo si el CI está roto o urge algo antes de que corra)

Preferir siempre `git push origin main` y dejar correr `.github/workflows/deploy.yml`. Si hace falta
manual, usar el alias `chatwoot_do`, **no** `docean_ubuntu` (ese es el droplet equivocado):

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
rsync -avz --delete dist/ chatwoot_do:/opt/chichirutinas/dist/                  # frontend
rsync -avz backend/dist/ chatwoot_do:/opt/chichirutinas/backend/dist/           # backend, si cambió
ssh chatwoot_do "cd /opt/chichirutinas/backend && npm ci --omit=dev"           # si cambiaron deps
ssh chatwoot_do "pm2 restart chichirutinas-backend --update-env"

# 4. Verificar (health real, no vía Caddy — ver nota arriba):
ssh chatwoot_do "curl -s http://localhost:3001/health"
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

Si el `.env` del backend necesita un cambio, aplicarlo en **ambos lados**: `ssh chatwoot_do` a mano en `/opt/chichirutinas/backend/.env` (efecto inmediato) *y* en el secret de Doppler `CHICHIRUTINAS_BACKEND_ENV` (`project repos`, `config prd`) — si no, el próximo deploy (manual o automático) lo revierte.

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

> Este section duplicaba (con datos incorrectos, del droplet `docean_ubuntu`/`203.0.113.10`
> equivocado) lo que ya está corregido en "Servidor de producción" al inicio del archivo. Eliminado
> 2026-08-18 para no dejar dos versiones contradictorias — la fuente de verdad es la de arriba
> (servidor real `203.0.113.13` / `chatwoot_do`, pm2 bajo **root**, no github-deploy).

El deploy real es por CI (`git push origin main` → GitHub Actions → `pm2 startOrRestart`). No
edites `/opt/chichirutinas` a mano ni uses rsync/scp como flujo normal — el próximo push del CI
sobrescribe esos cambios sin aviso. Deploy manual solo como excepción, ver receta arriba.
| 2026-07-13 | `AIRTABLE_API_KEY` hardcodeado en `src/components/IncidentReportForm.tsx` (oct 2025, integración Airtable abandonada) quedó expuesto en git history; el archivo se borró en feb 2026 (`ac69fb1`) por ese leak, pero la key siguió viva en Doppler `CHICHIRUTINAS_BACKEND_ENV` y en el `.env` de prod ~5 meses sin que nada la usara | `AIRTABLE_API_KEY` y `AIRTABLE_BASE_ID` eliminados de Doppler y del `.env` del servidor. El feature de incidentes se reconstruyó contra MySQL (`/api/incidentes`, migración `009_registro_incidentes.sql`) sin depender de Airtable |
