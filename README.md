# ChichiRutinas

Aplicación web gamificada para que niños y niñas con TDAH o TEA (autismo) manejen sus rutinas diarias: tareas
visuales paso a paso, una economía de monedas, tienda de premios y un panel para madres, padres y cuidadores.

> Capturas de pantalla: _pendiente de añadir_ (`docs/screenshots/`).

Licencia: por definir por el titular

## Inicio rápido (5 minutos, Docker)

Requisitos: Docker con Compose v2.

```bash
git clone <url-de-este-repositorio> chichirutinas && cd chichirutinas
cp .env.docker.example .env.docker      # reemplaza TODOS los placeholders (openssl rand -base64 48)
docker compose --env-file .env.docker up --build
```

Abre <http://localhost:8080>. En el primer arranque MariaDB carga `backend/db/schema.sql` y los datos de demostración
`backend/db/seed-demo.sql`:

| Perfil | Credenciales (**SOLO DEMO**, son públicas) |
|--------|---------------------------------------------|
| Niño/a "Demo" (login por PIN) | PIN `1234` |
| Padre/madre (panel `/admin`, better-auth) | `demo@example.com` / `demo-password` |

Antes de exponer la instancia fuera de tu máquina: quita `seed-demo.sql` del `docker-compose.yml` (o borra esos
usuarios) y usa HTTPS delante (proxy inverso).

**Sin SQL:** regístrate en `/signup` y sigue la bienvenida (`/bienvenida`): crea el perfil del niño/a (con una rutina de
ejemplo opcional), su PIN y tu PIN de padre/madre. No hace falta cargar el seed de demo.

## Desarrollo local sin Docker

Requisitos: Node.js 24+ (recomendado 26, ver `.nvmrc`) y MariaDB/MySQL 10.5+.

```bash
npm install                                   # frontend + backend (postinstall instala backend/)
mysql -u root -p < backend/db/schema.sql      # crea la base chichirutinas_db
mysql -u root -p chichirutinas_db < backend/db/seed-demo.sql   # opcional: datos demo
cp .env.example .env && cp backend/.env.example backend/.env   # edita los valores
cd backend && npm run dev                     # API en http://localhost:3001
# en otra terminal, en la raíz:
npm run dev                                   # frontend en http://localhost:4010 (proxy /api -> :3001)
```

`VITE_API_KEY` (frontend) debe coincidir con `API_SECRET` (backend). Comprueba el backend con
`curl localhost:3001/health`.

## Sin MySQL: SQLite

Con Node 24 o superior no hace falta instalar ninguna base de datos. En `backend/.env` pon `DB_CLIENT=sqlite`
(además de `API_SECRET`, `JWT_SECRET` y `BETTER_AUTH_SECRET`) y arranca el backend como siempre: el archivo y las
tablas se crean solos en `backend/data/chichirutinas.db`.

```bash
cd backend && npm run sqlite:demo   # opcional: copia la base de ejemplo (db/demo.sqlite)
```

Pensado para una sola familia en un solo proceso. Para respaldar, detén el backend y copia el archivo. No hay
migración automática entre SQLite y MariaDB, ni actualización del esquema de un archivo ya creado: las tablas
nuevas se crean solas, pero las columnas nuevas hay que añadirlas a mano. Docker Compose usa MariaDB.

La base de ejemplo trae la familia de demostración: `demo@example.com` / `demo-password`, niño "Demo" con PIN `1234`.
Son credenciales públicas: no la uses para datos reales.

## Arquitectura

```
Navegador (React 19 + Vite) --/api--> nginx --> Express + TypeScript --mysql2--> MariaDB/MySQL
```

- **Frontend** (`src/`): React 19, TypeScript, Tailwind, React Query, Framer Motion. PWA solo en producción.
- **Backend** (`backend/src/`): Express, validación con Zod, logs con Winston, trabajos programados con `node-cron`
  (precios dinámicos, ruleta diaria, recordatorios de supermercado).
- **Base de datos**: MariaDB/MySQL. Esquema consolidado en `backend/db/schema.sql` (instalaciones nuevas);
  `backend/migrations/` es la ruta de actualización de bases existentes.
- **Multi-familia**: cada familia es una organización; los datos se filtran por `organization_id` / `child_id`.
- **Autenticación** (dos modos):
  - *Madres/padres*: [better-auth](https://www.better-auth.com/) (email + contraseña, organizaciones). Dan acceso al
    panel de administración y a la gestión de PIN y sesiones.
  - *Niños/as*: login por PIN (bcrypt) que emite un JWT con una sesión revocable (`child_sessions`); el panel de
    padres puede cambiar el PIN o cerrar sesiones.
- La economía de monedas usa `activity_log` como libro contable (fuente única de verdad del saldo).

## Integraciones opcionales (todas desactivadas por defecto)

| Integración | Para qué | Cómo se activa |
|-------------|----------|----------------|
| WhatsApp (Wali Chat) | Recordatorios de la lista del supermercado | `WALI_CHAT_API_KEY`, `SUPERMERCADO_CRON_ENABLED=true` y `organization.whatsapp_enabled=1`; `PUBLIC_APP_URL` para los enlaces |
| Home Assistant | Premios que ejecutan acciones (apagar/encender dispositivos) | `HA_URL`, `HA_TOKEN` (o `HA_URL_CLOUD/LOCAL`, ver `backend/.env.example`) |
| Umami | Analítica de la página de aterrizaje | `VITE_UMAMI_SRC`, `VITE_UMAMI_WEBSITE_ID` (vacío = apagado), `VITE_UMAMI_DOMAINS` |
| Doppler | Gestión de secretos en el pipeline de despliegue del titular | Solo en `.github/workflows/deploy.yml`; no es necesaria para ejecutar el proyecto |

## Modelo de seguridad (resumen)

- Todas las rutas `/api` exigen la cabecera `x-api-key` (`API_SECRET`). Esa clave viaja en el bundle del navegador:
  es una clave de cliente compartida, **no** una credencial de usuario ni sustituye a la autenticación.
- Datos de familias aislados por organización; consultas con parámetros (prepared statements); `helmet`, `hpp`,
  CORS por lista (`ALLOWED_ORIGINS`) y límites de tasa en login y progreso.
- Los PIN se guardan con bcrypt y los tokens de niño se pueden revocar. El saldo de monedas se muta bajo bloqueo
  transaccional por niño.
- No subas `.env*` (excepto los `*.example`). Política de reporte de vulnerabilidades en [SECURITY.md](./SECURITY.md).

## Estructura del proyecto

```
src/                    frontend React (components/, hooks/, context/, services/, core/, state/)
backend/src/            API Express (routes/, services/, middleware/, jobs/, schemas/)
backend/db/             schema.sql (instalaciones nuevas) y seed-demo.sql (solo DEMO)
backend/migrations/     migraciones SQL incrementales (actualizaciones; ver su README)
docker/                 configuración de nginx para el contenedor del frontend
docs/                   documentación (DOMAIN.md, MODULE_MAP.md, HORARIO_ICALENDAR.md, ...)
.github/workflows/      ci.yml (PRs) y deploy.yml (despliegue del titular)
```

## Pruebas y calidad

```bash
npm test                 # frontend (Vitest)
npm run test:backend     # backend (Vitest, con la BD mockeada)
npm run lint && npm run type-check
npm run validate:all     # lint + type-check + build en ambos paquetes (lo que valida el CI)
```

Hay además pruebas de integración contra MariaDB real: `cd backend && INTEGRATION_DB_URL='mysql://usuario:clave@127.0.0.1:3306/algo_test' npm run test:integration`
(la base debe llamarse `*_test`; se recrea desde `db/schema.sql`).

## Documentación

- [docs/DOMAIN.md](./docs/DOMAIN.md): multi-tenant, tablas, auth por PIN, precios dinámicos, endpoints.
- [docs/MODULE_MAP.md](./docs/MODULE_MAP.md): mapa de módulos y regla de 800 líneas por archivo.
- [docs/HORARIO_ICALENDAR.md](./docs/HORARIO_ICALENDAR.md): horario lineal e integración iCalendar.
- [docs/DYNAMIC_PRICING.md](./docs/DYNAMIC_PRICING.md), [docs/HOME_ASSISTANT_INTEGRATION.md](./docs/HOME_ASSISTANT_INTEGRATION.md).
- [docs/CONFIGURATION.md](./docs/CONFIGURATION.md): variables de entorno y qué se configura dónde.

## Contribuir

Lee [CONTRIBUTING.md](./CONTRIBUTING.md) y el [Código de Conducta](./CODE_OF_CONDUCT.md). Las contribuciones en
español o inglés son bienvenidas.

## Licencia

Licencia: por definir por el titular
