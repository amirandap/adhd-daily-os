# ChichiRutinas — Contexto para Claude

App web gamificada para que niños y niñas con TDAH o TEA manejen sus rutinas diarias con una economía de monedas.

Contexto privado de esta instalación (opcional, no versionado):

@private_no_publicar/CLAUDE.private.md

## Stack
- Frontend: React 19 + TypeScript + Vite + Tailwind + React Query (`src/`)
- Backend: Node 26 (mínimo 24) + Express + TypeScript (`backend/src/`); auth con better-auth + JWT legacy (login por PIN)
- DB: MariaDB/MySQL vía `mysql2`. MCP `db-chichirutinas` (Smithery, global) para queries directas
- Deploy: GitHub Actions en push a `main` (`.github/workflows/deploy.yml`, se activa con la variable `DEPLOY_ENABLED`)

## Comandos
- `npm install` — frontend + backend (`postinstall` corre `cd backend && npm install`)
- `npm run dev:prod` — dev server contra una base remota por túnel SSH (requiere `.env.dev-prod.local`); para una base local, ver README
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
- **URLs por perfil:** `https://app.example.com/<familia>/<nino>` (p. ej. `/demo/sofia`, y bajo él `/tienda/premios`, `/horario`, `/timeline`, `/incentivos`) abre SIEMPRE la vista del niño, también con sesión de padre (nunca redirige a `/admin`; `/` sí lo hace con sesión de padre). Sin sesión → `/login?returnTo=…` y vuelve a la misma URL. Slug = `organization.slug` / `children.slug` (o slug del nombre). Detalle en [docs/DOMAIN.md](docs/DOMAIN.md#pantalla-del-niño-por-url-familianino).
- Filtrar SIEMPRE por `child_id` en `activity_log`.
- `GET /health` NO está bajo `/api/`, así que nginx no lo proxea desde afuera (devuelve el `index.html` de la SPA). Chequear el backend con `curl localhost:3001/health` en el server.
- Vite solo lee `VITE_*` de archivos `.env*`, no de variables de shell. `.env.production` no va en git (está en `.gitignore`); la key se escribe en `.env.production.local` al compilar. Un bundle con `VITE_API_KEY` vacía = sitio entero en 401.
- El `.env` del backend y los `VITE_*` viven en Doppler (`CHICHIRUTINAS_BACKEND_ENV` / `CHICHIRUTINAS_FRONTEND_ENV`, project `repos` config `prd`). Un `.env` editado a mano en el server lo revierte el próximo deploy si no se actualiza Doppler también.
- Deploy es por CI (`git push origin main`). No editar el servidor a mano ni rsync/scp como flujo normal.
- `backend/src` con `instances: 1` (fork): el cooldown anti-binge usa un Map en memoria que asume un solo proceso.

## Docs
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md) — variables de entorno y datos por instalación
- [docs/DOMAIN.md](docs/DOMAIN.md) — multi-tenant, tablas clave, auth de niños por PIN (sesiones revocables), precios dinámicos, cooldown, endpoints API, rutas del frontend
- [docs/MODULE_MAP.md](docs/MODULE_MAP.md) — mapa de módulos post-refactor y la regla de 800 líneas
- [docs/DYNAMIC_PRICING.md](docs/DYNAMIC_PRICING.md) — algoritmo de precios dinámicos completo
- [docs/HOME_ASSISTANT_INTEGRATION.md](docs/HOME_ASSISTANT_INTEGRATION.md) — integración con Home Assistant
- [docs/SECURITY.md](docs/SECURITY.md) — notas de seguridad
- [docs/EMBED_TIMELINE.md](docs/EMBED_TIMELINE.md) — `/embed/timeline` para el iframe de Home Assistant: token de lectura o interactivo (`npm run embed:token [-- --interactive]`; generar/rotar/revocar, lista blanca de escrituras, auditoría), nginx y tarjeta de HA
- [docs/api/api-overview.md](docs/api/api-overview.md) — referencia de endpoints (parcialmente desactualizada)
