# ChichiRutinas — Contexto para Claude

App gamificada para que niños y niñas con TDAH o TEA maneje rutinas diarias con sistema de monedas.

## Servidor de producción

```
Host:    203.0.113.10  (alias SSH: docean_ubuntu)
User:    root
Key:     ~/.ssh/id_ed25519_vps
Acceso:  ssh docean_ubuntu
```

Este droplet de DigitalOcean también corre doctorcita, gpesports, sdkarting, los MCPs de DB, etc.

### Paths en el servidor

| Qué | Path |
|-----|------|
| Repo completo | `/opt/chichirutinas/` |
| Frontend compilado (servido por nginx) | `/opt/chichirutinas/dist/` |
| Backend compilado | `/opt/chichirutinas/backend/dist/` |
| .env backend (API_SECRET, DB, HA) | `/opt/chichirutinas/backend/.env` |
| .env frontend (VITE_API_KEY, VITE_API_URL) | `/opt/chichirutinas/.env` |
| Logs PM2 | `/opt/chichirutinas/logs/` |
| Nginx config | `/etc/nginx/sites-enabled/chichirutinas` |

### PM2

```
Proceso: chichirutinas-backend  (id 8)
Mode:    fork (1 sola instancia)
Puerto:  3001
```

Comandos útiles:
```bash
ssh docean_ubuntu "pm2 list"
ssh docean_ubuntu "pm2 logs chichirutinas-backend --lines 50"
ssh docean_ubuntu "pm2 reload ecosystem.config.cjs"
```

## CI/CD — GitHub Actions

Push a `main` → `.github/workflows/deploy.yml`:
1. Build frontend (lint + typecheck + vite build) → artifact `frontend-dist`
2. Build backend (typecheck + tsc) → artifact `backend-dist`
3. rsync artifacts al servidor → `npm ci --omit=dev` → `pm2 reload` → health check

**Secrets en GitHub (todos configurados):**

| Secret | Valor |
|--------|-------|
| `SSH_HOST` | `203.0.113.10` |
| `SSH_USERNAME` | `root` |
| `SSH_KEY` | llave `~/.ssh/id_ed25519_vps` |
| `VITE_API_URL` | `https://app.example.com` |
| `VITE_API_KEY` | mismo valor que `API_SECRET` en backend/.env |

El CI en PRs corre solo lint+build (sin deploy) — `.github/workflows/ci.yml`.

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
