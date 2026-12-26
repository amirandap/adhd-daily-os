# Configuración

Nada específico de una instalación va en el código. No hace falta un `config.json`: todo entra por
variables de entorno o por la base de datos.

## `backend/.env` (ver `backend/.env.example`)

| Variable | Tipo | Notas |
|---|---|---|
| `DB_CLIENT`, `SQLITE_PATH` | infra | `DB_CLIENT=sqlite` usa un archivo SQLite (por defecto `data/chichirutinas.db`, relativo a `backend/`) en vez de MariaDB/MySQL. Requiere Node 24+ |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_SSL` | secreto / infra | Base de datos |
| `API_SECRET`, `JWT_SECRET`, `BETTER_AUTH_SECRET` | secreto | Obligatorios |
| `API_SECRET_PREVIOUS` | secreto | Opcional, solo al rotar `API_SECRET`: se sigue aceptando hasta que la borres |
| `ALLOWED_ORIGINS`, `BETTER_AUTH_URL`, `PUBLIC_APP_URL` | infra | Dominios de la instalación |
| `APP_TIMEZONE` | ajuste | Zona IANA. Por defecto `America/Santo_Domingo` |
| `DEFAULT_FAMILY_SLUG` | ajuste | Familia que usa `/login` sin slug |
| `HA_URL_INTERNAL`, `HA_URL_EXTERNAL`, `HA_TOKEN` | secreto / infra | Home Assistant, opcional |
| `WALI_CHAT_API_KEY`, `SUPERMERCADO_CRON_ENABLED` | secreto / ajuste | WhatsApp, opcional |

## `.env` del frontend (ver `.env.example`)

Las variables `VITE_*` quedan dentro del bundle: **son públicas**, no pongas secretos.

| Variable | Notas |
|---|---|
| `VITE_API_URL`, `VITE_API_KEY` | `VITE_API_KEY` debe coincidir con `API_SECRET` |
| `VITE_TIMEZONE` | Debe coincidir con `APP_TIMEZONE` |
| `VITE_PUBLIC_URL`, `VITE_ALLOWED_HOSTS`, `VITE_UMAMI_*` | Dominio y analítica |

## `.env.dev-prod.local` (ver `.env.dev-prod.example`)

`SSH_HOST` y `DB_HOST` para el túnel de `npm run dev:prod`.

## GitHub Actions (Settings → Secrets and variables → Actions)

| Nombre | Clase |
|---|---|
| `SSH_HOST`, `SSH_USERNAME`, `SSH_KEY`, `SSH_KNOWN_HOSTS`, `SSH_HOST_FINGERPRINT`, `DOPPLER_TOKEN` | secretos |
| `DEPLOY_ENABLED` (`true` para desplegar), `DOPPLER_PROJECT`, `DOPPLER_TOKEN_FILE`, `DEPLOY_PATH` (opcional) | variables |

## En la base de datos (datos de cada familia)

Perfiles, tareas, premios e iconos, prerequisitos de premios, etapas y destinatarios de WhatsApp
(`supermercado_stages`, `supermercado_notification_config`) y productos del supermercado. No van en el
repositorio; `backend/db/seed-demo.sql` solo trae datos ficticios.
