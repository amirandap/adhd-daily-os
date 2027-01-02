# Architecture and development

[← Back to the README](../README.md)

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>React 19 + Vite] -->|/api| S[Express + TypeScript]
    S --> DB[(MariaDB / MySQL<br/>or SQLite)]
    S -.optional.-> X[Home Assistant<br/>WhatsApp]
```

| Path | Contents |
|---|---|
| `src/` | React frontend: components, hooks, context, services |
| `backend/src/` | Express API: routes, services, middleware, jobs, schemas |
| `backend/db/` | Full schema for new installs and demo data |
| `backend/migrations/` | Incremental SQL migrations for existing databases |
| `tests/`, `backend/tests/` | Vitest suites |
| `docker/` | Dockerfiles, Compose file and nginx configuration |
| `docs/` | Technical documentation |

The coin balance is derived from `activity_log`, which acts as the ledger.

## Development

```bash
npm run test:all        # frontend and backend tests
npm run validate:all    # lint, type-check and build for both packages
```

Integration tests run against a real MariaDB database whose name ends in `_test`:

```bash
cd backend && INTEGRATION_DB_URL='mysql://user:password@127.0.0.1:3306/app_test' npm run test:integration
```

The workflow in `.github/workflows/deploy.yml` deploys the author's own instance. It only runs when the repository
variable `DEPLOY_ENABLED` is set, and you do not need it to run the project.
