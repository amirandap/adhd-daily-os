# ChichiRutinas — Contexto para Claude

App web gamificada para que niños y niñas con TDAH o TEA maneje rutinas diarias con una
economía de monedas. Producción: `https://app.example.com` (app.example.com ya no tiene DNS).

## Stack
- Frontend: React 19 + TypeScript + Vite + Tailwind + React Query (`src/`)
- Backend: Node 20 + Express + TypeScript (`backend/src/`); auth con better-auth + JWT legacy (login por PIN)
- DB: MariaDB/MySQL vía `mysql2`. MCP `db-chichirutinas` (Smithery, global) para queries directas
- Deploy: DigitalOcean `203.0.113.10`, nginx + PM2 bajo `github-deploy`, GitHub Actions en push a `main` — ver [docs/deployment/PRODUCTION.md](docs/deployment/PRODUCTION.md)

## Comandos
- `npm install` — frontend + backend (`postinstall` corre `cd backend && npm install`)
- **Levantar el dev server ("levanta el dev server"): `npm run dev:prod`** (= `bash scripts/dev-prod.sh`) o `preview_start {name: "dev"}`. Hace todo: copia `backend/.env` si falta, escribe `VITE_API_KEY`, abre el túnel SSH a MySQL, y levanta backend `:3001` + frontend `:4010`. Verificar: `curl localhost:3001/health`. ⚠️ Conecta a la **base de PRODUCCIÓN** (escribe datos reales de Chichi) y los crons de las 00:00 (precios/ruleta) correrían también aquí: pararlo antes de medianoche (America/Santo_Domingo).
- **No usar `npm run dev` ni `npm run dev:frontend` a secas:** el `dev-port-guard` (`~/.local/dev-port-guard`) envuelve `npm`, reasigna puertos (backend 3001 → 5400) y rompe el proxy de Vite; además sin túnel el backend no llega a MySQL. `dev:prod` usa el `npm` real. Un service worker viejo en `localhost:4010` ("Sin conexión") se limpia solo: ahora el SW solo se registra en producción.
- `npm test` / `npm run test:backend` / `npm run test:all` — Vitest
- `npm run lint` · `npm run type-check` — ESLint / `tsc -b --noEmit`
- `npm run build` — `tsc -b && vite build`
- `npm run validate:all` — lint + type-check + build en ambos paquetes (lo que valida el CI)
- Migraciones backend: SQL en `backend/migrations/` (se aplican a mano, sin runner; ver su README). `npm run mysql:backup|restore|stats|test` (en `backend/`) envuelven `scripts/mysql-commands.sh`

## Estructura
```
src/                    — frontend React (components/, hooks/, context/, services/, core/, state/)
backend/src/            — Express API (routes/, services/, middleware/, jobs/, schemas/, config/)
backend/migrations/     — migraciones SQL (numeradas 00x_ + varias por-feature)
docs/                   — documentación (ver abajo)
.github/workflows/      — ci.yml (PRs: lint+build+test) · deploy.yml (push a main)
```

## Convenciones / gotchas
- Ningún archivo debe superar 800 líneas; al crecer una vista/router, extraer a módulos — mapa en [docs/MODULE_MAP.md](docs/MODULE_MAP.md).
- **URLs por perfil:** `https://app.example.com/<familia>/<nino>` (p. ej. `/miranda/chichi`, y bajo él `/tienda/premios`, `/horario`, `/timeline`, `/incentivos`) abre SIEMPRE la vista del niño, también con sesión de padre (nunca redirige a `/admin`; `/` sí lo hace con sesión de padre). Sin sesión → `/login?returnTo=…` y vuelve a la misma URL. Slug = `organization.slug` / `children.slug` (o slug del nombre). Detalle en [docs/DOMAIN.md](docs/DOMAIN.md#pantalla-del-niño-por-url-familianino).
- Producción real es `child_id = 2` (Chichi). `child_id = 1` (Demo) está inactivo, ignorarlo. Filtrar SIEMPRE por `child_id` en `activity_log`.
- `GET /health` NO está bajo `/api/`, así que nginx no lo proxea desde afuera (devuelve el `index.html` de la SPA). Chequear el backend con `curl localhost:3001/health` en el server.
- Vite solo lee `VITE_*` de archivos `.env*`, no de variables de shell. `.env.production` no va en git (está en `.gitignore`); la key se escribe en `.env.production.local` al compilar. Un bundle con `VITE_API_KEY` vacía = sitio entero en 401.
- El `.env` del backend y los `VITE_*` viven en Doppler (`CHICHIRUTINAS_BACKEND_ENV` / `CHICHIRUTINAS_FRONTEND_ENV`, project `repos` config `prd`). Un `.env` editado a mano en el server lo revierte el próximo deploy si no se actualiza Doppler también.
- Deploy es por CI (`git push origin main`). No editar `/opt/chichirutinas` a mano ni rsync/scp como flujo normal.
- `backend/src` con `instances: 1` (fork): el cooldown anti-binge usa un Map en memoria que asume un solo proceso.

## Docs
- [docs/deployment/PRODUCTION.md](docs/deployment/PRODUCTION.md) — servidor de producción, paths, nginx/PM2, pipeline CI/CD, deploy manual, historial del baile de servidores
- [docs/DOMAIN.md](docs/DOMAIN.md) — multi-tenant, tablas clave, auth de niños por PIN (sesiones revocables), precios dinámicos, cooldown, endpoints API, rutas del frontend
- [docs/MODULE_MAP.md](docs/MODULE_MAP.md) — mapa de módulos post-refactor y la regla de 800 líneas
- [docs/BUG_HISTORY.md](docs/BUG_HISTORY.md) — bugs importantes fechados y sus fixes
- [docs/DYNAMIC_PRICING.md](docs/DYNAMIC_PRICING.md) — algoritmo de precios dinámicos completo
- [docs/HOME_ASSISTANT_INTEGRATION.md](docs/HOME_ASSISTANT_INTEGRATION.md) — integración con Home Assistant
- [docs/SECURITY.md](docs/SECURITY.md) — notas de seguridad
- [docs/EMBED_TIMELINE.md](docs/EMBED_TIMELINE.md) — `/embed/timeline` para el iframe de Home Assistant: token de lectura o interactivo (`npm run embed:token [-- --interactive]`; generar/rotar/revocar, lista blanca de escrituras, auditoría), nginx y tarjeta de HA
- [docs/api/api-overview.md](docs/api/api-overview.md) — referencia de endpoints (parcialmente desactualizada)
