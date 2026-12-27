<div align="center">

# ADHD Daily OS · ChichiRutinas

**A self-hosted, gamified daily-routine app for children with ADHD or autism.**

Visual step-by-step tasks, a coin economy, a reward shop and a parent dashboard.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A524-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/typescript-5-3178C6?logo=typescript&logoColor=white)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

<img src="public/landing/app-siguiente-paso.jpg" alt="Current step with a visual countdown" width="240">
<img src="public/landing/app-timeline.jpg" alt="Daily timeline with tasks and rewards" width="240">
<img src="public/landing/app-tienda.jpg" alt="Reward shop" width="240">

</div>

> [!NOTE]
> The user interface is currently **Spanish only**. Translations are a welcome contribution.

## Table of contents

- [Why](#why)
- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Security](#security)
- [Development](#development)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## Why

Many children with ADHD or autism find it hard to start a task, keep track of time and move from one activity to the
next. This app shows one step at a time, makes time visible and rewards effort right away, so parents can spend less
of the day repeating instructions.

It is a household tool built by a parent. It is **not** a medical device and does not replace diagnosis or therapy.

## Features

**For the child**

- One step at a time, with a visual countdown and gentle transition warnings
- Daily timeline that mixes tasks with shop breaks
- Coins for completed tasks, a reward shop with per-day limits and unlock rules
- Daily bonus roulette
- Sensory settings per child
- PIN login

**For parents and caregivers**

- Manage tasks, rewards, categories and time windows
- Linear schedule with iCalendar import and export
- History, weekly summary and consistency reports
- Penalties, incident log and remote session revocation
- Multiple families and children in one installation

**Extras**

- Household grocery list with barcode scanning
- Optional dynamic pricing for rewards
- Optional Home Assistant integration and embeddable timeline
- Optional WhatsApp reminders

## Screenshots

**Child home screen**

![Child home screen with today's tasks](docs/screenshots/child-home.png)

| Parent dashboard: tasks | Parent dashboard: rewards |
|---|---|
| ![Task management](docs/screenshots/parent-tasks.png) | ![Reward management](docs/screenshots/parent-rewards.png) |

_All screenshots use demo data._

## Quick start

```bash
git clone https://github.com/amirandap/adhd-daily-os.git
cd adhd-daily-os
```

### Option A: SQLite (no database server)

Requires Node.js 24 or later (26 recommended, see [`.nvmrc`](./.nvmrc)).

```bash
npm install                      # installs frontend and backend
```

Create `backend/.env`. Generate each secret with `openssl rand -hex 32`:

```ini
DB_CLIENT=sqlite
API_SECRET=<secret-1>
JWT_SECRET=<secret-2>
BETTER_AUTH_SECRET=<secret-3>
```

Create `.env.local` in the project root. The value must match `API_SECRET`:

```ini
VITE_API_KEY=<secret-1>
```

Load the demo family (optional) and start both servers:

```bash
cd backend && npm run sqlite:demo && npm run dev   # API on http://localhost:3001
```

```bash
npm run dev:frontend             # in a second terminal, from the project root
```

Open <http://localhost:4010>.

SQLite is meant for one family on a single process. To back it up, stop the backend and copy
`backend/data/chichirutinas.db`. New tables are created automatically, but new columns are not.

### Option B: Docker with MariaDB

Requires Docker with Compose v2.

```bash
cp .env.docker.example .env.docker      # replace ALL placeholders
docker compose -f docker/docker-compose.yml --env-file .env.docker up --build
```

Open <http://localhost:8080>.

### Demo accounts

| Profile | Credentials |
|---|---|
| Parent (`/admin`) | `demo@example.com` / `demo-password` |
| Child "Demo" (PIN login) | PIN `1234` |

> [!WARNING]
> These credentials are public. Before exposing an instance to a network, remove the demo data
> (`seed-demo.sql` in `docker/docker-compose.yml`, or do not run `sqlite:demo`) and serve it over HTTPS.

To start from scratch instead, sign up at `/signup` and follow the onboarding wizard.

## Configuration

All settings are environment variables. See [docs/CONFIGURATION.md](./docs/CONFIGURATION.md),
[`backend/.env.example`](./backend/.env.example) and [`.env.example`](./.env.example).

Optional integrations are off by default:

| Integration | Purpose | Main variables |
|---|---|---|
| WhatsApp (Wali Chat) | Grocery list reminders | `WALI_CHAT_API_KEY`, `SUPERMERCADO_CRON_ENABLED` |
| Home Assistant | Rewards that control devices | `HA_URL`, `HA_TOKEN` |
| Umami | Landing page analytics | `VITE_UMAMI_SRC`, `VITE_UMAMI_WEBSITE_ID` |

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

## Security

- Parents sign in with [better-auth](https://www.better-auth.com/). Children use a bcrypt-hashed PIN that issues a
  revocable session.
- Data is isolated per family, queries are parameterized, and login routes are rate limited.
- The `x-api-key` header ships inside the browser bundle. Treat it as a shared client key, **not** as user
  authentication.

Please report vulnerabilities as described in [SECURITY.md](./SECURITY.md), not in public issues.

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

## Documentation

Most technical documents are written in Spanish.

- [Domain model](./docs/DOMAIN.md)
- [Module map](./docs/MODULE_MAP.md)
- [Linear schedule and iCalendar](./docs/HORARIO_ICALENDAR.md)
- [Dynamic pricing](./docs/DYNAMIC_PRICING.md)
- [Home Assistant integration](./docs/HOME_ASSISTANT_INTEGRATION.md)
- [Embeddable timeline](./docs/EMBED_TIMELINE.md)

## Contributing

Contributions in English or Spanish are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) and the
[Code of Conduct](./CODE_OF_CONDUCT.md) first.

## License

[MIT](./LICENSE) © Alejandro Miranda
