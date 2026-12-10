# in-cash-out

This repository contains the local-only foundation for the in-cash-out household finance application. It runs the web application, PostgreSQL, GoTrue authentication, Mailpit, a worker health endpoint, ordered migrations, and sample seed identities with Docker Compose. No Proxmox, Kubernetes, production, or external email configuration is included.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Docker Compose](https://img.shields.io/badge/Docker_Compose-local_stack-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

## 🧭 Local architecture

```mermaid
flowchart LR
    U["🙋 Household user"] --> W["🖥️ Next.js web app"]
    W --> A["🔐 GoTrue authentication"]
    A --> M["📬 Mailpit local inbox"]
    W --> D["🐘 PostgreSQL"]
    Q["⚙️ Worker"] --> D
    V["🧱 Versioned migrations"] --> D
    S["🌱 Sample seed data"] --> D
    T["🧪 Playwright and smoke tests"] --> W
    T --> A
    T --> Q
```

The stack is for local development only. Compose starts the web app, worker, authentication service, database, migration and seed jobs, and Mailpit; it does not configure a hosted or production environment.

## Prerequisites

- Docker Desktop or Docker Engine with the Compose v2 plugin.
- At least 6 GB of available memory for the application and database containers.
- Network access to download the pinned public container images and npm packages on the first build.
- Ports 3000, 3001, 8025, 9999, and 5432 available on loopback. Mailpit SMTP uses 1025.

No host Node.js installation is required; npm and Playwright run in containers.

## Start

From the repository root, copy the local-only environment template and start the stack:

```sh
cp .env.example .env
docker compose up --build --wait
```

The checked-in `.env.example` remains the source of safe sample defaults; `.env` is ignored by Git. The `migrate` service applies versioned SQL migrations and records checksums before authentication and seed services proceed. The `seed` service is idempotent and creates sample households, accounts, categories, transactions, and sign-in identities. Seeded transaction examples use their documented sample accounting period and do not represent current real-world finances.

Migration `0020_account_opening_snapshots.sql` adds a balance class and a confirmed, dated opening snapshot to each account without converting older undated `opening_balance_cents` values into verified balances. New account requests cannot submit an undated opening amount, and account responses omit the legacy column. In Accounts, an administrator must classify each legacy account and explicitly confirm its opening amount and date; new accounts ask for those values during setup. The snapshot is the end-of-day balance on that date and cannot be edited. Credit-card liability openings must be nonnegative. Account corrections will use the shared audited posting ledger introduced in the next closing checkpoint, so no correction action is available yet.

Open <http://localhost:3000/login> and sign in with `he@local.example.invalid`. The local password is the value of `LOCAL_SEED_PASSWORD` in your `.env` file (copied from `.env.example`). This credential is for local development only. The other sample users are `she@local.example.invalid` and `other@local.example.invalid`; they use the same local seed password. The first two identities share a household, while the third belongs to an isolated household.

## Verify

Run the browser flow inside the Compose network. It uses isolated browser contexts to sign in as each identity, create and settle a uniquely named current-period expense, verify sharing within the household and isolation from the other household, and soft-remove its test transaction:

```sh
docker compose --profile test run --rm e2e
```

Run the stack health smoke test inside the Compose network. No host Node.js installation is needed:

```sh
docker compose --profile test run --rm --no-deps \
  -e WEB_HEALTH_URL=http://web:3000/api/health \
  -e WORKER_HEALTH_URL=http://worker:3001/healthz \
  -e AUTH_HEALTH_URL=http://auth:9999/health \
  e2e sh tests/smoke/compose.sh
```

Run all unit and database integration tests:

```sh
docker compose run --rm --no-deps e2e npm test -- --run
docker compose run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run
```

The `e2e` service waits for web and worker health checks (as well as database, auth, migration, and seed readiness). Its default browser target is `http://web:3000`, not a host loopback address. It obtains the seeded password from `LOCAL_SEED_PASSWORD`; do not place a separate password in test code.

The smoke script checks HTTP 200 from web `/api/health`, worker `/healthz`, and GoTrue `/health`. Set `WEB_HEALTH_URL`, `WORKER_HEALTH_URL`, and/or `AUTH_HEALTH_URL` to override the defaults when running the script from a different network context.

Useful local endpoints:

- Request a password recovery link at `http://localhost:3000/forgot-password`.
- Open `http://localhost:8025` to view the local Mailpit inbox. Local recovery emails are captured there and are not delivered to a real mailbox.
- Open the recovery link from Mailpit to choose a new password at `http://localhost:3000/reset-password`.

| Service | Address |
| --- | --- |
| Web application | <http://localhost:3000> |
| Worker health | <http://localhost:3001/healthz> |
| GoTrue health | <http://localhost:9999/health> |
| Mailpit inbox | <http://localhost:8025> |
| PostgreSQL | `localhost:5432` |
| Mailpit SMTP | `localhost:1025` |

## Data lifecycle

`docker compose down` stops and removes containers but preserves PostgreSQL data in its named volume. Migrations and sample seeds are safe to rerun. To intentionally erase all local database data and recreate the stack, the following command is destructive and permanently removes the Compose-managed PostgreSQL volume; inspect the Compose project and back up anything needed first:

```sh
docker compose down --volumes
```

This reset is a manual recovery operation only. It is not run by the start, test, or smoke commands.

## Scope and pending decisions

Phase 0 records known financial behavior and unresolved questions in `docs/phase-0/financial-characterization.md`. The local application includes authentication, household isolation, accounts, categories, transactions, auditing, household income configuration, recurrence generation and history, installment plans and adjustments, the approved Food budget workflow, a household-scoped Vault ledger at `/vault`, Loans & repayments at `/loans`, and a monthly dashboard at `/dashboard` with column-based income/expense comparison and a Food/non-Food pie chart. Both Phase 2 feature checkpoints and integrated Vault/Loans validation are approved. The required local Phase 2 verification passed; Phase 2 remains in progress in accordance with the user's direction. No unconfirmed aggregate account-balance formula is implemented. Approved dashboard and closing rules are documented. Phase 3 is in progress: monthly calculations, authenticated API, and responsive dashboard are locally tested; reconciliation is gated on user review of the corrected source mapping. Investments movement entry and closing are not yet implemented. Proxmox, Kubernetes, hosting, and production hardening remain deferred.

## 🛠️ Development map

This is an npm workspaces monorepo:

```text
apps/
├── web/            # Next.js household finance UI and API
└── worker/         # Background processing and health endpoint
packages/
├── contracts/      # Shared request and response contracts
├── database/       # PostgreSQL access, migrations, and seed logic
└── domain/         # Financial calculations and domain behavior
tests/
└── e2e/            # Browser tests and Compose smoke checks
docs/               # Financial characterization, project rules, and plans
```

For host-independent local verification, use the Compose commands in [Verify](#verify). The root `package.json` also exposes `npm run build`, `npm run lint`, `npm test`, `npm run test:integration`, `npm run test:e2e`, and `npm run typecheck` for environments with Node.js 22 or newer. Integration tests that need PostgreSQL must use a disposable test database; never point them at a household database containing data you need to keep.

See [docs/PROJECT_RULES.md](./docs/PROJECT_RULES.md) for financial, privacy, language, and collaboration constraints. [AGENTS.md](./AGENTS.md) adds repository guidance for automated coding agents.

---

<p align="center">
  <a href="https://github.com/Bedatty-Engineering"><strong>Bedatty Engineering</strong></a> — personal projects and experiments<br />
  <sub>Thank you for stopping by.</sub>
</p>
