# ChichiRutinas — Contexto para Claude

App gamificada para que niños y niñas con TDAH o TEA maneje rutinas diarias con sistema de monedas.

## Arquitectura

```
DO Droplet (app.example.com)
├── nginx   → sirve /home/linuxuser/chichirutinas/dist (frontend estático)
│            → proxy /api/* → localhost:3001 (backend)
├── PM2     → backend Node en /opt/chichirutinas/backend (cluster mode)
└── MariaDB → chichirutinas_db (accesible via MCP db-chichirutinas)
```

**Frontend**: React 19 + TypeScript + Vite + Tailwind + React Query  
**Backend**: Node 20 + Express + TypeScript (`backend/src/`)  
**DB**: MariaDB/MySQL — MCP `db-chichirutinas` para queries directas  
**CI**: GitHub Actions (solo validación, no deploy)  
**Deploy**: manual — SSH al droplet, git pull, npm ci, npm run build, pm2 reload

## Multi-tenant

| child_id | nombre      | estado |
|----------|-------------|--------|
| 1        | Demo Child  | Solo 2 movimientos huérfanos del 24 mayo 2026. Ignorar. |
| 2        | Chichi      | **Producción real.** DEFAULT_CHILD_ID=2 en .env del servidor. |

En local, `.env` no existe — el default es `DEFAULT_CHILD_ID=1`. En prod es 2.  
Siempre verificar con `SELECT child_id, COUNT(*), SUM(coins_change) FROM activity_log GROUP BY child_id` antes de tocar datos.

## Base de datos — tablas clave

| tabla | para qué |
|-------|----------|
| `activity_log` | Fuente de verdad de monedas. `coins_change` positivo = ganó, negativo = canjeó. Siempre filtrar por `child_id`. |
| `rewards` | Premios canjeables. Columnas: `id (varchar)`, `name`, `cost`, `base_cost`, `price_trend`, `ha_action`, `daily/weekly/global_redeem_limit`. |
| `reward_price_history` | Auditoría de cambios de precio de premios. |
| `tasks` | Rutinas diarias con coins asignados. |
| `children` | id, name. |

## Lógica de precios dinámicos

- Cada redeem multiplica `cost × 1.5` (cap: `base_cost × 3`).
- Cron nocturno divide `cost ÷ 1.5` si el premio no fue canjeado ese día.
- Para resetear un premio a su precio base: `UPDATE rewards SET cost = base_cost, price_trend = 'stable' WHERE id = ?`

## Cooldown anti-binge

5 minutos entre redeems del mismo premio por child.  
**Ojo con PM2 cluster mode**: si `PM2_INSTANCES` > 1, el in-memory Map en `rewards.ts` no se comparte entre workers. El check de DB sigue funcionando como fallback pero tiene la race condition original en cargas altas. Verificar con `pm2 list` cuántas instancias corren.

## Rutas del frontend

| URL | Vista |
|-----|-------|
| `/` | MVPView — vista principal de Chichi |
| `/tienda` | Shop de premios |
| `/timeline` | Timeline del día |
| `/calendario` | Timeline por calendario |
| `/papa` | Vista de papá (redeem manual) |
| `/admin` | AdminPanel — tabs: Tareas, Recompensas, Categorías, Config, Historial |

## API — endpoints principales

```
GET  /api/timeline                              — actividad del día (formato widget)
GET  /api/timeline?mode=history&type=reward|task&limit=N&offset=N  — historial paginado admin
POST /api/rewards/:id/redeem                    — canjear premio
GET  /api/rewards/price-history                 — últimos cambios de precio
GET  /api/stats                                 — balance y stats
GET  /api/tasks                                 — tareas activas
```

## MCP db-chichirutinas — flujo obligatorio

```
SELECT verificación → UPDATE/INSERT con params → SELECT confirmación
```

Nunca string interpolation en queries. Siempre params:
```python
execute_query(query="UPDATE rewards SET cost = :val WHERE id = :id", params={"val": 30, "id": "youtube-tv-30min"})
```

## Desarrollo local

```bash
npm install          # instala frontend + backend (postinstall hace cd backend && npm install)
npm run dev          # arranca frontend (Vite) + backend (ts-node-dev) en paralelo
```

Backend corre en `:3001`, frontend en `:5173` con proxy `/api` → `:3001`.

## Deploy al servidor

```bash
# En el droplet (SSH)
cd /home/linuxuser/chichirutinas
git pull origin main
npm ci
npm run build          # genera dist/
cd backend && npm ci && npm run build   # genera backend/dist/
pm2 reload ecosystem.config.cjs        # recarga backend sin downtime
# nginx sirve el nuevo dist/ automáticamente
```

## Historial de bugs importantes

| fecha | bug | fix |
|-------|-----|-----|
| jun 2026 | 5 redeems simultáneos de YouTube en 10 seg bypassaron cooldown | In-memory Map sincrónico antes de await en `rewards.ts` |
| jun 2026 | Corrección de +120 monedas insertada en child_id=1 en vez de child_id=2 | `UPDATE activity_log SET child_id=2 WHERE id=307` |
| jun 2026 | YouTube subió a 90 (3× base) por redeems duplicados | `UPDATE rewards SET cost=base_cost, price_trend='stable' WHERE id='youtube-tv-30min'` |
