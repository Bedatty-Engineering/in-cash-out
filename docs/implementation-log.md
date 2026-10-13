# Implementation log

Chronological record of the verifications required by the plan. Times use `America/Sao_Paulo`.

## 2026-09-23 — Task 0.1.1

### Scope

- Created the financial characterization record.
- Cataloged confirmed facts, scope decisions, types, statuses, categories, and the 12 open questions with their impacts.
- Recorded the R$ 0.01 tolerance and the absence of `RTK.md`.

### Verification

**Command:** `rg -n "RTK.md|Total Expense|Savings Vault|Fund/Pix|Investments|Open questions" docs/phase-0/financial-characterization.md infrastructure-requireds.md`

**Result:** PASS. The command found all required boundaries and questions in both documents, including known formulas, blocked indicators, open questions, and the absence of `RTK.md`.

**Limitations:** documentation-only verification; this task does not create executable code. `docs/PROJECT_RULES.md` also does not exist in the repository, so the TypeScript standard provided by the cycle will be applied directly to coding tasks.

## 2026-09-23 — Task 0.2.1

### Scope

- Created a JSON fixture with strictly sample financial data.
- Included positive and negative results that can be calculated manually.
- Limited the examples to ordinary income/expense transactions with `paid` and `cancelled` statuses.

### Verification

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim node -e "JSON.parse(require('fs').readFileSync('packages/domain/test/fixtures/monthly-summary.json'))"`

**Result:** PASS (exit code 0). Node 22 in a container read and parsed the fixture without errors.

**Limitations:** the first attempt could not reach Docker because the socket was blocked in the sandbox (`permission denied while trying to connect to the docker API`). The authorized retry outside the sandbox downloaded the pinned image and passed. This task validates the JSON structure; semantic invariants are exercised in Task 0.2.2.

## 2026-09-23 — Task 0.2.2

### Scope

- Created the minimum npm workspace bootstrap for domain and contracts.
- Implemented the pure `calculateRealizedMonthlySummary` function only for realized ordinary income and expenses.
- Implemented the Zod contract for positive integer cents, `YYYY-MM` competence, and mandatory settlement when `paid`.
- Kept Savings Vault, Food, Fund/Pix, and Investments out of the forecast calculation.

### RED

**Domain:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/domain -- --run'`

**Observed expected result:** FAIL (exit code 1): `Cannot find module '../src/monthly-summary.js'`; 1 test file failed before the implementation existed.

**Contracts:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim npm test --workspace @in-cash-out/contracts -- --run`

**Observed expected result:** FAIL (exit code 1): `Cannot find module '../src/transaction.js'`; 1 test file failed before the implementation existed.

### GREEN and mandatory verification

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/domain -- --run && npm test --workspace @in-cash-out/contracts -- --run'`

**Result:** PASS (exit code 0). Domain: 1 file and 3 tests passed. Contracts: 1 file and 9 tests passed. The clean installation found 0 vulnerabilities.

### Additional verifications

**Consolidated command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm install --package-lock-only --ignore-scripts && npm ci && npm audit --json && npm test --workspace @in-cash-out/domain -- --run --coverage && npm test --workspace @in-cash-out/contracts -- --run --coverage && npm run typecheck'`

**Result:** PASS (exit code 0). `npm audit` found 0 vulnerabilities; both packages reached 100% for statements, branches, functions, and lines; strict TypeScript passed in both workspaces.

**Dependency security:** the initially evaluated Vitest version (`3.2.4`) had one critical and one moderate vulnerability. The dependency was updated and pinned to `5.0.1`, identified by the audit as the fix, and the final lockfile contains SHA-512 integrity hashes. Zod, TypeScript, and Node types are also pinned to exact versions. Decision: APPROVED, with low residual risk for this local foundation.

**Limitations:** the first GREEN test pass was followed by a failure only in the additional typecheck because `DOMHighResTimeStamp`, exposed by the runner declarations, was not in the shared `lib`. The configuration was corrected with `DOM`, and the full retry passed. This task has no local runtime, health check, or Docker Compose; those items belong to Phase 1 and were not brought forward.

## 2026-09-23 — Phase 0 review gate remediation

### Scope

- Restricted `amountCents` to a positive safe integer in both the contract and the domain runtime boundary.
- Added checked addition that rejects intermediate overflow before precision is lost.
- Changed `RealizedTransaction` to a discriminated union: `paid` requires `settledAt`; `cancelled` does not require settlement.
- Prevented a `paid` transaction without settlement from being included at runtime, even if a caller bypasses TypeScript.
- Replaced the fixture cast with Zod validation over `unknown` input.
- Added explicit proof that the fixture contains positive and negative results.
- Added complete matrices of the five allowed types and five allowed statuses, plus rejection of `unknown`, empty string, `null`, and `undefined` for both.

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm install --package-lock-only --ignore-scripts && npm ci && npm test --workspace @in-cash-out/domain -- --run; npm test --workspace @in-cash-out/contracts -- --run; exit 1'`

**Observed expected result:** FAIL (exit code 1). Domain: 6 failures in 10 tests — `paid` without settlement did not throw; `0`, `-1`, `10.5`, and `9007199254740992` were accepted; intermediate overflow was not detected. Contracts: 1 failure in 28 tests — `9007199254740992` was accepted as cents. The type/status matrices, invalid input rejections, and fixture runtime validation already ran during RED.

### GREEN

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm audit --json && npm test --workspace @in-cash-out/domain -- --run --coverage && npm test --workspace @in-cash-out/contracts -- --run --coverage && npm run typecheck'`

**Result:** PASS (exit code 0). Domain: 10/10 tests. Contracts: 28/28 tests. Both production files reached 100% for statements, branches, functions, and lines. Strict typecheck passed in both workspaces. `npm audit` found 0 vulnerabilities in 82 dependencies.

**Limitations:** the runtime robustness test uses a deliberate cast only to simulate JavaScript input that bypasses the discriminated union; normal TypeScript consumers cannot construct `paid` without `settledAt`. No financial rule or Phase 1 item was added.

## 2026-09-23 — Final Phase 0 review gate remediation

### Scope

- Changed `transactionSchema` to a union discriminated by `status`.
- The inferred `Transaction` type now requires `settledAt: string` in the `paid` branch.
- The `planned`, `pending`, `overdue`, and `cancelled` branches preserve `settledAt` as optional without creating a nonexistent prohibition.
- The `cancelled` branch of `RealizedTransaction` also accepts optional settlement and remains excluded from the realized summary.

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm run typecheck'`

**Observed expected result:** FAIL (exit code 2). Contracts: `expectTypeOf` reported `Expected: string, Actual: undefined` after narrowing `status === 'paid'`. Domain: `cancelled` with `settledAt` was not assignable to `RealizedTransaction`, with two `TS2322`/`TS2345` errors.

### GREEN

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm audit --json && npm test --workspace @in-cash-out/domain -- --run --coverage && npm test --workspace @in-cash-out/contracts -- --run --coverage && npm run typecheck'`

**Result:** PASS (exit code 0). Domain: 11/11 tests. Contracts: 30/30 tests. Coverage for both production files: 100% for statements, branches, functions, and lines. Strict typecheck passed in both workspaces. `npm audit` found 0 vulnerabilities.

**Limitations:** none. The change is exclusively structural and preserves the already characterized catalogs, validations, and calculations. No Phase 1 item was modified.

## 2026-09-23 — Task 1.1.1

### Scope

- Expanded npm workspaces to `apps/*` and `packages/*` with root scripts for development, build, lint, typecheck, unit tests, integration, and E2E.
- Created the minimum `web`, `worker`, and `database` manifests without bringing forward schema, CRUD, or financial rules.
- Added Git and Docker context exclusions for local secrets, dependencies, and artifacts.
- Kept the shared strict TypeScript configuration for all workspaces.

### TDD

**Not applicable:** this task changes only configuration and manifests without introducing production behavior. The gate was the exact clean installation, typecheck, and test command from the plan.

### Mandatory verification

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm run typecheck && npm test -- --run'`

**Result:** PASS (exit code 0). The clean installation audited 96 packages with no vulnerabilities; all five workspaces passed typecheck; contracts passed 30/30 tests and domain passed 11/11. Workspaces without executable tests explicitly exited with `--passWithNoTests`.

### Dependency security

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm install --package-lock-only --ignore-scripts && npm audit --json'`

**Result:** PASS. The initially considered Next.js version had critical/high vulnerabilities and was rejected. `next@16.3.6`, `react@19.2.4`, and `react-dom@19.2.4` were pinned to exact versions; the final audit found 0 vulnerabilities and the lockfile preserves SHA-512 integrity hashes. Dependencies are official, widely adopted packages without suspicious lookalike names. Decision: APPROVED, with low residual risk for local development.

**Limitations:** the first attempt at the mandatory command was blocked by the Docker socket in the sandbox; the authorized retry ran the same command and passed. `lint` uses the strict TypeScript compiler in this minimal foundation; additional style rules may be added when there is enough application surface without changing this gate.

## 2026-09-23 — Task 1.2.1

### Scope

- Created a single `.env.example` with distinct internal/external URLs, explicit ports, and deliberately insecure credentials for local use only.
- Created a Zod contract that validates presence, types, port ranges, HTTP(S) URLs, a minimum JWT secret, and prevents this configuration from being used in `production`.
- Configured Mailpit as GoTrue's only SMTP server, with no external relay.

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env'`

**Observed expected result:** FAIL (exit code 1): `Cannot find module '../src/env.js'`; the test failed before the implementation existed. After the minimum implementation, a second behavioral RED showed that `z.string().url()` accepted `auth:9999`; the contract was then explicitly restricted to `http://` or `https://`.

### GREEN

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env'`

**Result:** PASS (exit code 0). 1 file and 7 tests passed, covering valid configuration, a missing value, three invalid ports, a URL without HTTP(S), and production-mode blocking.

**Limitations:** the `docker compose ... config --quiet` half of the mandatory verification will be recorded with the consolidated Task 1.2.2 verification once `compose.yaml` exists. No credential in this file is appropriate for any shared or production environment.

## 2026-09-24 — Task 1.2.2

### Scope

- Created `compose.yaml` with persistent PostgreSQL, GoTrue, Mailpit, web, worker, explicit `migrate`/`seed` jobs, and `e2e` in the `test` profile.
- Created versioned multi-stage images for web and worker, running as a non-root user.
- Created health endpoints for web and worker and health checks for PostgreSQL, GoTrue, web, and worker.
- Created a minimal Next.js shell only to enable build/health; authentication and CRUD remain reserved for later epics.
- Isolated the web, worker, and database `tsconfig.json` files so each workspace checks only its own files.

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/worker -- --run health-server'`

**Observed expected result:** FAIL (exit code 1): `Cannot find module '../src/health-server.js'`; the test failed before the implementation existed. The first attempts were interrupted without output, so the production files were removed, RED was repeated, and only then was the minimum implementation reapplied.

### GREEN and mandatory verification

**Command:** `docker compose --env-file .env.example config --quiet && docker compose --env-file .env.example build web worker && docker compose --env-file .env.example run --rm --no-deps worker npm test -- --run health-server`

**Result:** PASS (exit code 0). Compose was validated, Next.js generated `/` and `/api/health`, the web/worker images were built, and the worker passed 3/3 tests. `--no-deps` is mandatory at this checkpoint because migrations and seed will only be implemented in Epic 1.3.

**Typecheck:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm run typecheck'`

**Result:** PASS (exit code 0) in web, worker, contracts, database, and domain.

### Adjustments during GREEN

- The first verification found `tsconfig.base.json` scanning the Next.js app from other workspaces; isolated configs were created.
- The first Compose test run invoked the root script because the worker image used `/workspace`; the final `WORKDIR` changed to `/workspace/apps/worker`, and the retry passed.
- The PostgreSQL volume created by `compose run` remains empty at this stage; no financial data or migration was applied.

### Limitations

The complete stack does not start yet because `migrate` and `seed` are declared contracts, but their executables belong to Epic 1.3. The `docker compose up --build --wait` validation remains in Task 1.3.4. No Proxmox, Kubernetes, or production resource was added.

## 2026-09-24 — Review gate remediation for batch 1.1–1.2

### Scope

- Corrected precedence: `.env.example` provides defaults and the optional `.env` is loaded last.
- Restricted all published ports to `127.0.0.1`.
- The contract now validates operational ports, the GoTrue database URL, and exclusive Mailpit use; the worker calls this validation before startup.
- `migrate`, `seed`, and `e2e` now use a non-root tooling target with `npm ci` and copied sources, without a repository bind mount.
- Excluded `*.tsbuildinfo` from Git and the Docker context. The temporary Next.js `skipLibCheck` received an explicit `TODO(review)`.

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env; npm test --workspace @in-cash-out/worker -- --run environment; exit 1'`

**Observed expected result:** FAIL. Contracts: 3/9 failures (missing `AUTH_PORT`, external SMTP accepted, and mismatched credentials accepted). Worker: `Cannot find module '../src/environment.js'`.

### GREEN

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm install --package-lock-only --ignore-scripts && npm ci && npm test --workspace @in-cash-out/contracts -- --run env && npm test --workspace @in-cash-out/worker -- --run environment && npm run typecheck && npm audit --json'`

**Result:** PASS. Contracts 9/9, worker environment 2/2, typecheck for all workspaces, and audit with 0 vulnerabilities.

**Image command:** `docker compose --env-file .env.example config --quiet && docker compose --env-file .env.example build web worker migrate seed e2e && docker compose --env-file .env.example run --rm --no-deps worker npm test -- --run`

**Result:** PASS. Five images built; worker 5/5 tests. Integrated startup remains in Task 1.3.4 because the migration/seed commands do not exist yet by design.

## 2026-09-24 — English-only repository policy

### Scope

- Translated the requirements, implementation plan, implementation log, financial characterization, fixtures, test descriptions, and web copy to English.
- Renamed the plan to `docs/plans/2026-09-23-phases-0-1-local-foundation.md` and updated all references.
- Changed the document language to English and selected `en-BR` for BRL formatting requirements.
- Added `scripts/check-english.mjs` and wired it into `npm run lint` through `npm run check:english`.

### Verification

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim node scripts/check-english.mjs`

**Result:** PASS — `English-only repository check passed.`

**Web verification:** the rebuilt local web container is healthy at `http://localhost:3000`, serves `<html lang="en">`, and displays `Local environment is running.`

## 2026-09-24 — Final local-environment validation remediation

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env'`

**Observed result:** FAIL, 1/10 tests. A mismatched `DATABASE_URL` was accepted. A second RED proved that production-mode Next.js could not pass the previous development-only environment contract.

### GREEN

- Both `DATABASE_URL` and `GOTRUE_DB_DATABASE_URL` must match the configured local PostgreSQL credentials, host, port, and database.
- Web, migration, seed, and E2E entrypoints run the shared environment validator before their main command.
- `APP_ENV=local` protects the local-only credentials independently from `NODE_ENV=production`, which removes the Next.js runtime warning.

**Result:** environment contracts 10/10, worker environment 2/2, all workspace typechecks passed, the English-only check passed, all five images rebuilt, and the web container returned healthy.

## 2026-09-24 — Health and shutdown review remediation

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/worker -- --run shutdown; npm test --workspace @in-cash-out/web -- --run health; exit 1'`

**Observed result:** FAIL. The worker shutdown controller and the web health route were intentionally absent when their tests were first executed.

### GREEN

- Added an idempotent worker shutdown controller that logs lifecycle events, closes the HTTP server once, and force-closes lingering connections after a bounded timeout.
- Added direct coverage for repeated shutdown signals and timeout handling.
- Restored the web health route with a direct route-level test.

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/worker -- --run shutdown && npm test --workspace @in-cash-out/web -- --run health && npm run typecheck && node scripts/check-english.mjs'`

**Result:** PASS. Worker shutdown 2/2, web health 1/1, all workspace typechecks, dependency audit during `npm ci` with 0 vulnerabilities, and the English-only repository check passed.

## 2026-09-24 — Local service boundary review remediation

### RED

**Command:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim npm test --workspace @in-cash-out/contracts -- --run env`

**Observed result:** FAIL, 2/12 tests. Coordinated SMTP overrides could redirect both compared values away from Mailpit, and an internal GoTrue API port override could diverge from the fixed Compose target and health check.

### GREEN

- Restricted GoTrue and application SMTP configuration to the Compose service `mailpit:1025`.
- Required `GOTRUE_API_PORT=9999`, matching the fixed Compose target and health check.
- Changed the web image entrypoint to replace its shell with the Next.js process after successful environment validation, allowing the application to receive container signals directly.
- Corrected the earlier shutdown RED record to include the exact containerized command.

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env && npm test --workspace @in-cash-out/worker -- --run environment && npm run typecheck && node scripts/check-english.mjs'`

**Result:** PASS. Environment contracts 12/12, worker environment 2/2, all workspace typechecks, and the English-only check passed.

**Runtime verification:** `docker compose --env-file .env.example build web && docker compose --env-file .env.example up -d --no-deps web`, followed by `curl -fsS http://127.0.0.1:3000/api/health`.

**Result:** PASS after the container became ready. The rebuilt web image returned `{"status":"ok"}` and its startup log confirmed successful environment validation before Next.js started.

## 2026-09-24 — Task 1.3.1

### Scope

- Added a deterministic TypeScript migration runner that discovers ordered SQL files and records SHA-256 checksums in `schema_migrations`.
- Serialized runners with a PostgreSQL session advisory lock and applied each migration together with its history record in one transaction.
- Added explicit checksum mismatch rejection, idempotent re-execution, and a CLI entrypoint for the Compose `migrate` service.
- Added the initial PostgreSQL extension and authentication-schema migration.
- Changed the isolated E2E checkpoint dependency from web/seed to healthy PostgreSQL; integrated stack startup remains in Task 1.3.4.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps -e TEST_FILE=migrate e2e npm run test:integration --workspace @in-cash-out/database -- --run migrate`

**Observed expected result:** FAIL (exit code 1). Vitest loaded `test/migrate.integration.test.ts` and failed with `Cannot find module '../src/migrate.js'` before the runner existed.

### GREEN and mandatory verification

**Command:** `docker compose --env-file .env.example run --rm -e TEST_FILE=migrate e2e npm run test:integration --workspace @in-cash-out/database -- --run migrate`

**Result:** PASS (exit code 0). The migration integration suite passed 3/3 tests against a newly created PostgreSQL database: the first run applied migration `0001`, the second run was a no-op, a changed checksum was rejected, and two concurrent runners recorded a later migration exactly once.

### Additional verification

- Database strict typecheck: PASS.
- English-only repository check: PASS.
- `npm audit --audit-level=high`: PASS, 0 vulnerabilities.

### Dependency security

`pg@8.23.0` is the official, established node-postgres client and `@types/pg@8.23.1` is its DefinitelyTyped package. Both are pinned exactly, the lockfile contains SHA-512 integrity hashes, the tooling image completed `npm ci`, and the final audit found 0 vulnerabilities. Decision: APPROVED, low residual risk.

### Limitations

The full stack still depends on seed work scheduled for Task 1.3.4. This task creates only migration infrastructure and the initial extension/auth schema; it does not add financial tables, RLS, auditing, CRUD, or seed data.

## 2026-09-24 — Task 1.3.2

### Scope

- Added households, membership, accounts, categories, transactions, audit events, and idempotency records with UUID identities and UTC timestamps.
- Added value constraints for positive safe integer cents, month-aligned accounting periods, confirmed transaction types/statuses/responsible parties, and mandatory settlement for `paid` records.
- Added composite foreign keys that prevent cross-household account, category, and parent-category references.
- Added soft-delete timestamps for editable records and uniqueness/hash/status constraints for idempotency records.
- Preserved account and category type catalogs as non-empty text because the requirements do not define their complete values or type-specific financial behavior.
- Aligned the transaction type enum with the requirements' `withdrawal` term without assigning it financial semantics.
- Added `scripts` to the non-root tooling image so the English-only lint gate can run inside the project tools container.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm -e TEST_FILE=schema e2e npm run test:integration --workspace @in-cash-out/database -- --run schema`

**Observed result:** FAIL, 5/5 tests. The expected `households` relation did not exist before the core schema migration was added.

### GREEN and mandatory verification

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm -e TEST_FILE=schema e2e npm run test:integration --workspace @in-cash-out/database -- --run schema`

**Result:** PASS, schema integration 7/7. The tests cover valid paid data, invalid cents, settlement and period constraints, cancelled settlement retention, cross-household references, soft deletion, and scoped idempotency.

**Migration regression:** Task 1.3.1 integration 3/3, including ordered application of migrations 0001 and 0002, no-op repeat, checksum mismatch, and concurrent advisory-lock behavior.

**Full unit suite:** PASS — web 1/1, worker 7/7, contracts 42/42, database integration 10/10, domain 11/11.

**Typecheck and lint:** PASS across all workspaces, including the English-only repository check. `npm audit --audit-level=high`: PASS, 0 vulnerabilities. `git diff --check`: PASS.

### Decisions and open scope

- `withdrawal` is the exact term in RF-02; `redemption` was removed from the contract because it was not in the requirements.
- The database stores `planned`, `pending`, `paid`, and `cancelled`; `overdue` remains derived and is not accepted as a persisted status.
- Account and category type values remain open catalogs, stored as non-empty text. No accounting behavior is inferred from those values.
- The database can store settled timestamps on cancelled rows because the confirmed rule requires settlement for `paid` but does not prohibit retaining a prior settlement date after cancellation.

### Limitations

RLS policies, database roles, auditing triggers, seed data, auth-backed membership provisioning, and full Compose startup remain in Tasks 1.3.3 and 1.3.4. No financial formula for contributions, withdrawals, Savings Vault, Food, Fund/Pix, or Investments was introduced.

## 2026-09-24 — Task 1.3.3

### Scope

- Added `app_migrator`, non-login `app_authenticated`, and a non-superuser `app_runtime` login. The runtime login must explicitly `SET LOCAL ROLE app_authenticated` and cannot bypass RLS.
- Made `app_migrator` the owner of all seven business tables and the migration history table. It has `BYPASSRLS` only as a non-login owner so fixed-search-path `SECURITY DEFINER` helpers and audit triggers can work with forced RLS.
- Enabled and forced RLS on households, memberships, accounts, categories, transactions, audit events, and idempotency records.
- Added membership-scoped reads, transaction writes for active members, account/category writes and membership management for active administrators, and actor-scoped insert-only idempotency records.
- Added fixed-search-path membership/admin helper functions and account/category/transaction audit triggers that record actor, action, entity, and before/after JSON.
- Withheld direct audit event writes and trigger-function execution from `app_authenticated`; physical deletes remain unavailable to the application role and normal deletion is represented by `deleted_at`.
- Added the local `APP_DATABASE_URL` and validated it against a fixed local runtime-role credential provisioned by migration 0003.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run`

**Observed result:** FAIL as expected before migration 0003. Five RLS/audit checks failed because `app_authenticated` and forced row policies did not exist; the core schema and migration tests remained green.

### GREEN and mandatory verification

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run`

**Result:** PASS — PostgreSQL integration 17/17 across core schema, RLS, audit, and migration tests. Coverage includes two isolated households, a real `app_runtime` connection, member/admin permissions, forced RLS on every business table, object ownership, audit before/after state, actor attribution, direct-write denial, and idempotency actor scoping.

**Consolidated verification:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm e2e npm test -- --run && docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck && docker compose --env-file .env.example run --rm --no-deps e2e npm run lint && docker compose --env-file .env.example run --rm --no-deps e2e npm audit --audit-level=high && git diff --check`

**Result:** PASS. Web 1/1, worker 7/7, contracts 44/44, database 17/17, domain 11/11; all workspace typechecks and lint/English-only checks passed; audit reported 0 vulnerabilities; `git diff --check` passed.

### Adjustments and decisions

- PostgreSQL roles are cluster-wide, so database integration files run sequentially to avoid racing on shared role catalogs. Migration application within one database remains protected by the advisory lock and has a concurrent-runner integration test.
- `app_runtime` uses an intentionally public local-only password because this phase has no secret provisioning service. The environment contract rejects coordinated credential changes until the role provisioning migration is deliberately updated. This credential is unsuitable outside the local Compose environment.
- RLS enforces household membership; it does not hide a member's transaction from another member based on `responsible_party`. Personal visibility remains an open product question and no separate privacy rule was invented.
- RLS exposes soft-deleted rows to authorized household members for audit/history integrity; API queries must filter `deleted_at IS NULL` for normal active lists.

### Limitations

Auth-backed household provisioning, seed data, integrated Compose startup, and API transaction-context middleware remain in Tasks 1.3.4 and 1.4. The app role setup exists, but the web API does not yet connect as `app_runtime` until that API task is implemented.

## 2026-09-24 — Task 1.3.4

### Scope

- Added three sample local-only GoTrue users across two households. Seed lookups are paginated by email before account creation; returned GoTrue IDs drive deterministic membership and financial-row upserts.
- Added two sample households, two accounts, three categories, and three ordinary synthetic transactions. No special transaction-type accounting behavior is encoded.
- Made financial seed writes conditional upserts to avoid duplicate records and unnecessary audit events on unchanged reruns.
- Added an idempotent compatibility migration for the `postgres` role required by the pinned GoTrue image; Auth starts only after migrations succeed.
- Added a dedicated `LOCAL_SEED_PASSWORD` and validated GoTrue admin access against the local service-role JWT.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run seed.integration`

**Observed expected result:** FAIL before `seed.ts` existed with `Cannot find module '../src/seed.js'`.

### GREEN and mandatory verification

**Command:** `docker compose --env-file .env.example up --build --wait && docker compose --env-file .env.example run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run seed.integration`

**Result:** PASS. All Compose services reached healthy/completed status. Seed integration passed 1/1, rerunning seed preserved fixture counts and all three sample accounts authenticated through GoTrue with stable user IDs.

### Decisions and limitations

- Seed account emails use the reserved `.invalid` domain and are confirmed only inside the isolated local auth service; the password is explicitly local-only.
- Seed transactions are ordinary income/expense examples with paid and pending statuses. No formulas, category mapping, or behavior for Vault, Fund/Pix, investments, transfers, contributions, or withdrawals were inferred.
- The existing local Postgres volume was preserved; no destructive reset was needed.
- API authentication, CRUD, and the user-facing login/financial interface remain in Epics 1.4 and 1.5.

## 2026-09-24 — Task 1.4.1

### Scope

- Added HS256 JWT verification with strict algorithm, signature, issuer, audience, expiry, subject UUID, and `authenticated` role checks. All authentication failures return the same status-only 401 error.
- Added a shared PostgreSQL transaction helper using the dedicated `app_runtime` connection, `SET LOCAL ROLE app_authenticated`, and a transaction-scoped `request.jwt.claim.sub` value.
- Added RFC-style Problem Details response support for API handlers.
- Added unit coverage for accepted/rejected JWT cases and PostgreSQL integration coverage for household RLS isolation, identity context, rollback, and connection-state isolation.
- Disabled incremental TypeScript build info for the web workspace because the container tooling runs as a non-root user against read-only image-owned sources.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth`

**Observed expected result:** FAIL before the authentication boundary existed: `Cannot find module '../../src/server/auth.js'`.

### GREEN and mandatory verification

**Commands:**

- `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run database.integration`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run lint --workspace @in-cash-out/web`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm audit --audit-level=high`

**Result:** PASS. Authentication 9/9; RLS-context database integration 2/2; web typecheck/lint passed; dependency audit found 0 vulnerabilities.

### Dependency security

`pg@8.23.0` was already the database workspace's pinned, audited PostgreSQL client and is now explicitly declared by the web workspace that imports it. The exact version is present in the lockfile with integrity metadata; clean tooling install succeeded and audit reported 0 vulnerabilities. Decision: APPROVED, low residual risk.

### Adjustments and limitations

- The first valid-token test exposed an escaped regular-expression typo in the bearer-token parser; it was corrected and the complete suite passed against a rebuilt tooling image.
- The plan's original integration verification combined the existing `test:integration` script's `--run integration` argument with another `--run` filter, which Vitest rejects. The plan now uses the workspace test command to filter `database.integration` directly.
- JWTs are currently accepted through the Authorization bearer header. HttpOnly-cookie session transport is implemented in Task 1.5.1; login, refresh, logout, and API CRUD remain outstanding.

## 2026-09-24 — Task 1.4.2

### Scope

- Added Zod account/category create, patch, and bounded pagination contracts. Type catalogs remain open non-empty strings; account opening balances are stored as safe integer cents, including negative balances, without interpreting their accounting effect.
- Added authenticated, household-scoped account and category list/create/update/soft-delete routes with stable ordering, explicit output serializers, and RFC-style Problem Details responses.
- Restricted writes to the current user's administrator membership. The role lookup filters the current `request.jwt.claim.sub` so another administrator's membership row cannot grant authority to a member.
- Added household-safe category parent validation via the existing composite foreign key. No category type-compatibility rule is assumed.
- Added `/api/v1/openapi.json` for the account and category routes.
- Added contract and PostgreSQL integration tests for validation, pagination limits, authentication, roles, isolation, parent references, soft deletion, and audit history.

### RED and GREEN

**Initial command:** `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration`

**Observed result:** FAIL, 1/3 tests. The member-write path returned 500 instead of 403 because an RLS-visible household administrator row was selected without filtering by the authenticated user ID. The authorization query was corrected to bind the current subject, with a defensive 42501-to-403 mapping for database permission denials.

**Mandatory verification command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run resources && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration && docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web && docker compose --env-file .env.example run --rm --no-deps e2e npm run lint --workspace @in-cash-out/contracts && docker compose --env-file .env.example run --rm --no-deps e2e npm audit --audit-level=high`

**Result:** PASS (exit code 0). Contracts: 4/4; account/category API integration: 4/4; web typecheck, contracts lint, and audit passed. Audit found 0 vulnerabilities.

### Decisions and limitations

- Categories retain arbitrary non-empty type labels and may have a parent of another type; the requirements do not specify category type compatibility.
- This task exposes a minimal OpenAPI document only for the implemented account/category endpoints. Transaction endpoints and their documentation are pending Task 1.4.3.
- The red integration failure was an authorization regression test that revealed the issue; all existing account/category test cases passed after the subject-scoped lookup.

## 2026-09-24 — Task 1.4.3

### Scope

- Extended transaction API contracts for ordinary income/expense creation and update, positive safe integer cents, competence, ISO dates, responsible party, optional account/category, bounded list filters, and required settlement date for paid records.
- Added transaction list/create/update/soft-delete, settle, and cancel routes with explicit DTOs, household-scoped RLS context, stable ordering, filters, and `America/Sao_Paulo`-based overdue derivation for pending records.
- Added transactional idempotency using a transaction advisory lock, payload SHA-256, stored response replay, and 409 for a reused key with a different request body. The mechanism requires no broader update grant on the idempotency table.
- Expanded OpenAPI with the implemented transaction routes and filter catalogs.
- Added integration coverage for concurrent same-key replay, payload conflict, filtered overdue results, unsupported financial types, settlement, cancellation, soft deletion, and audit events.
- Added an explicit open question for post-cancellation/status transition policy. The API does not enforce an unconfirmed cancellation/reopening rule.

### RED and GREEN

**Command:** `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration`

**Observed result:** FAIL, 1/5 tests. Transaction creation returned 403 because the initial idempotency implementation attempted to update the idempotency table, which intentionally has no application update grant or update policy. Replaced placeholder/update with a transaction-scoped advisory lock and insert-only finalized records; this preserves atomic replay safety without expanding database privileges.

**Mandatory verification command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run transaction && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration && docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`

**Result:** PASS. Transaction contracts 34/34; shared API integration suite 5/5; web typecheck passed. The integration suite includes all account/category checks alongside the transaction flow and OpenAPI assertions.

### Decisions and limitations

- API writes support only ordinary `income` and `expense`. `transfer`, `contribution`, and `withdrawal` remain in the schema/query catalog but are rejected for create/update until semantics are confirmed.
- `overdue` is derived only for `pending` transactions with a due date earlier than the current `America/Sao_Paulo` date. It is never persisted.
- Status changes are not restricted beyond the confirmed requirement that `paid` needs a settlement timestamp. In particular, no rule was invented for reopening a cancelled record.
- The plan's former separate transaction test filename was corrected to the shared existing `resources.integration.test.ts` file.

## 2026-09-24 — Task 1.5.1

### Scope

- Replaced the status-only landing page with an accessible English login experience and authenticated application shell using an initial household ledger visual direction.
- Added server-side password and refresh exchanges with GoTrue, HttpOnly/SameSite=Lax cookies, Secure cookies outside the local environment, and logout revocation with unconditional local cookie clearing.
- Added a signed-in session endpoint that exposes only the authenticated user's active household memberships.
- Added `proxy.ts` protection and refresh-before-redirect behavior for pages; all JWT validation uses Web Crypto so it also runs in the proxy runtime.
- Kept access and refresh tokens out of browser storage and API response bodies.
- Added responsive layout, semantic labels, visible keyboard focus, reduced-motion handling, and meaningful login errors.

### RED

**Command:** `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run session`

**Observed expected result:** FAIL before the auth routes existed: `Cannot find module '../../src/app/api/auth/login/route.js'`.

### GREEN and mandatory verification

**Commands:**

- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run session`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth.test`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth-form`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`
- `docker compose --env-file .env.example build web`

**Result:** PASS. Session routes 4/4; JWT tests 9/9; accessible login form static render 1/1; session household integration and existing API cases 6/6; strict web typecheck and optimized Next.js build passed.

### Adjustments and limitations

- Vitest's Oxc transformer required explicit automatic JSX configuration and the runner config loader to avoid writing bundled config artifacts into root-owned tooling-image sources.
- Next.js 16 deprecates `middleware.ts`; page protection uses the current `proxy.ts` convention.
- The session endpoint filters household rows to the exact JWT subject because administrators can otherwise read every member row in an authorized household.
- Invitations, password recovery, magic links, and user management remain out of scope. The transaction screen is currently a placeholder and is implemented next.

## 2026-09-24 — Task 1.5.2

### Scope

- Added responsive account, category, and transaction pages with forms, filters, status actions, household-scoped API requests, and readable BRL amounts.
- Replaced the initial login/application-shell palette with the requested deep navy, vivid blue, cyan, and cool white theme, retaining accessible focus states, readable secondary text, and the existing responsive layouts.
- Renamed the visible web brand, login wordmark, and document title to `in-cash-out`; kept internal package, Compose, database, and API names unchanged.
- Preserved English-only UI copy and added no financial rules, formulas, or dashboard indicators.

### Verification

**Commands:**

- `docker compose --env-file .env.example build web e2e`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run`
- `docker compose --env-file .env.example run --rm --no-deps e2e node scripts/check-english.mjs`
- `git diff --check`
- `docker compose --env-file .env.example up -d --wait web`
- `curl -fsS http://127.0.0.1:3000/login`

**Result:** PASS. Optimized web image built; 8 web test files and 35 tests passed; English-only and diff checks passed. The rebuilt local login page returned `<html lang="en">`, `<title>in-cash-out</title>`, and the new `in-cash-out` wordmark. Docker reported web, Postgres, auth, and Mailpit healthy; migration and seed jobs completed successfully.

### Branding decision and limitations

- The provided screenshot is the visual direction: midnight background `#071225`, navy `#0D2147`, blue `#168CC2`, cyan `#56E2EA`, and cool white `#F5FBFF`, with muted blue-gray secondary text.
- Repository and application copy remain English. `in-cash-out` is the user-facing web name; internal package, Compose, database, and API identifiers remain unchanged.
- Browser automation was unavailable in this session, so visual verification used the served login HTML and production build rather than a browser screenshot. Playwright remains in Task 1.5.3.
- Sample local credentials: `she@local.example.invalid` or `he@local.example.invalid`; shared seed password `LocalOnly-Seed-Password-2026!`. These are for the isolated local environment only.

## 2026-09-24 — Login redirect loop remediation

### Root cause

- Local GoTrue access tokens omitted `iss` because `GOTRUE_JWT_ISSUER` was unset and carried an empty `role` because no default JWT group was configured.
- The web proxy correctly rejected those tokens: its verifier requires the exact `${API_EXTERNAL_URL}/auth/v1` issuer and `role=authenticated`. With an otherwise valid refresh token, each request refreshed into another unusable access token, causing the repeated `/transactions` reload/redirect behavior.
- Existing Auth users retain their stored GoTrue role when the default-group setting changes, so configuration alone did not repair the already-seeded local accounts.

### RED

**Commands:**

- `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run seed.integration`

**Observed failures:** First, the real GoTrue integration assertion failed with an empty role claim. After configuring and reconciling that claim, an expanded assertion failed because the issuer claim was missing (`expected undefined to be http://localhost:9999/auth/v1`). A fresh-token probe also received 401 from `/api/auth/session` and 307 from `/transactions` before the issuer was configured.

### GREEN and verification

**Changes:**

- Configured `GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated` and `GOTRUE_JWT_ISSUER=http://localhost:9999/auth/v1` in the local GoTrue environment, and added environment-contract checks that bind both values to the app verifier.
- Updated the idempotent seed through the GoTrue admin API to set existing local users to role `authenticated`; new users receive that role explicitly. No direct writes to GoTrue's internal tables and no data-volume reset were used.
- Extended the real GoTrue seed integration test to assert both `iss` and `role` on emitted access tokens.

**Commands:**

- `docker compose --env-file .env.example build web e2e && docker compose --env-file .env.example up -d --build --wait web`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run env`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run seed.integration`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test -- --run`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run lint`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck`
- `docker compose --env-file .env.example run --rm --no-deps e2e npm audit --audit-level=high`
- `docker compose --env-file .env.example run --rm --no-deps e2e node scripts/check-english.mjs`
- `git diff --check`
- Fresh local login flow probe against GoTrue, `/api/auth/session`, and `/transactions`

**Result:** PASS. Contract tests 16/16; real GoTrue seed integration 1/1; full suite 125/125 across five workspaces; lint, all workspace typechecks, English-only check, dependency audit (0 vulnerabilities), and diff validation passed. The fresh token contained issuer `http://localhost:9999/auth/v1` and role `authenticated`; the session endpoint returned 200 with one household, and `/transactions` returned 200 with no redirect. The rebuilt web container is healthy.

### Limitations

- Existing browser cookies may contain access tokens issued before the fix. The proxy can refresh them using the updated GoTrue configuration and reconciled role. If a refresh token has already expired or been revoked, sign in again with the local demo account; financial data was preserved.
- The first full-suite run after making the issuer and role mandatory exposed a worker-test environment fixture missing those fields. The fixture was updated, then the entire suite passed.

## 2026-09-24 — Household income configuration, steps 1 and 2

### Scope

- Recorded the confirmed household income rules: the monthly total is the sum of configured net monthly amounts; each participant enters their own net 13th salary independently; the company is a separate PJ source.
- Recorded that income configuration is not a transaction and adds no recurring transaction generation, tax calculation, forecast, or transaction-indicator behavior.
- Added strict PF/PJ source contracts. Participant records are linked to authenticated household members; household members can view the sources, while each participant can only create and edit their own PF source. Company records are household-visible and editable by household members.
- Added migration `0005_household_income_sources.sql`, household-scoped RLS, audit events, list/create/update API routes, and OpenAPI descriptions.

### Decisions and boundaries

- Source amounts are non-negative safe integer cents. Zero remains valid because no minimum-salary rule was specified. The participant's 13th salary is stored as an independent entered amount. Company sources have no 13th salary field.
- Names are user-defined. No tax, deductions, salary projection, recurring transaction, or indicator formulas were introduced.
- No sample income amounts were seeded; configuration begins empty rather than presenting invented sample values as user data.

### RED

- `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run income-source` — failed as expected because `packages/contracts/src/income-source.ts` did not yet exist.
- The first migration-suite run found hard-coded expectations for four migration files. Updated those expectations to include migration 0005; no migration behavior was changed to satisfy the old count.

### Verification

- `docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run migrate.integration` — PASS, 3 tests, including ordered application, no-op rerun/checksum, and concurrent runner behavior with five migrations.
- `docker compose --env-file .env.example run --rm e2e npm test --workspace @in-cash-out/contracts -- --run income-source` — PASS, 3 tests.
- `docker compose --env-file .env.example run --rm e2e npm test --workspace @in-cash-out/web -- --run api/resources.integration` — PASS, 7 tests, including participant ownership, household isolation, audit trail, and PJ configuration.

## 2026-09-24 — Household income configuration, step 3

### Scope

- Added the English-only Income navigation item and responsive Income page with the configured household monthly total, the signed-in participant's editable PF form, read-only other-participant sources, and editable company PJ sources.
- Added amount parsing and total-sum helpers without transaction or forecast behavior.
- Kept the existing navy/blue/cyan palette and dark form controls; the layout changes to one column on narrow screens.

### RED and verification

- `docker compose --env-file .env.example build e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run income-source-form` — failed as expected because the Income form and display helpers did not yet exist.
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run income-source-form` — PASS, 2 tests for amount parsing/summing and participant fields.
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web` — PASS after narrowing the optional source prop when rendering.

### Limitations

- The Income page has not yet been visually inspected in a browser. Full-stack build, English-only checks, and complete tests remain in step 4.

## 2026-09-24 — Household income configuration, step 4

### Verification

- `docker compose --env-file .env.example build web e2e` — PASS. The optimized web build includes `/income` and both income-source API routes.
- `docker compose --env-file .env.example run --rm --no-deps e2e npm test -- --run` — PASS, 131 tests across web (38), worker (7), contracts (57), database (18), and domain (11).
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run lint` — PASS, including the English-only repository check.
- `docker compose --env-file .env.example run --rm --no-deps e2e npm run typecheck` — PASS across all workspaces.
- `git diff --check` — PASS.
- `docker compose --env-file .env.example up -d --build --wait web` — PASS; local Postgres, Auth, Mailpit, and web health checks completed. `/api/health` returned `{"status":"ok"}` and unauthenticated `/income` redirected to `/login?next=%2Fincome` as expected.

### Limitations

- The available browser automation did not expose a browser instance in this session, so no screenshot-based visual review was possible. The production web build, route protection, response health, component markup, and responsive CSS were validated instead.
- This remains local-only. Proxmox, Kubernetes, production deployment, and unrelated financial calculations remain out of scope.

## 2026-09-24 — Task 1.5.3 and Phase 1 completion

### Scope

- Added a Playwright E2E flow that signs in as both members of one household and a separate household, creates and settles a sample expense, verifies household sharing/isolation, and removes the test row.
- Added a Compose-network smoke check for web, worker, and GoTrue health endpoints and documented local setup, verification, and the explicitly destructive manual volume reset.
- Added the pinned Playwright test image and workspace. The Playwright npm package and browser image use the same version.
- Preserved English-only code, comments, test names, UI copy, and repository documentation.

### RED and discovered defects

- Initial E2E RED: the planned Playwright command failed because `tests/e2e/playwright.config.ts` did not yet exist.
- E2E exposed that `crypto.randomUUID()` is unavailable in the Compose browser's insecure HTTP context. Replaced it with UUID v4 generation using `crypto.getRandomValues` and added a unit test.
- E2E exposed that cookie authentication constructed a new `Request` from the incoming POST request, consuming its JSON body before the API handler parsed it. Added a regression test; RED observed `TypeError: Body is unusable: Body has already been read`. Authentication now validates a minimal request containing only the bearer header and leaves the original body readable.
- E2E also exposed unsafe use of `event.currentTarget` after an asynchronous fetch. The form now captures its element before awaiting and resets that captured element after a successful response.
- The first image build found the E2E test-result directory was not writable by the non-root Playwright user; the Dockerfile now assigns ownership of the E2E test workspace.

### Verification

- `docker compose --env-file .env.example --profile test run --rm e2e sh -c 'npm run lint && npm run typecheck && npm test -- --run'` — PASS. English-only check, all workspace lint/typechecks, and the entire unit/integration suite passed: web 40, worker 7, contracts 57, database 18, domain 11, and Playwright E2E 1 (134 total tests).
- `docker compose --env-file .env.example --profile test run --rm e2e` — PASS. Playwright login/create/settle/household-sharing/other-household-isolation flow passed.
- `docker compose --env-file .env.example --profile test run --rm --no-deps -e WEB_HEALTH_URL=http://web:3000/api/health -e WORKER_HEALTH_URL=http://worker:3001/healthz -e AUTH_HEALTH_URL=http://auth:9999/health e2e sh tests/smoke/compose.sh` — PASS. All three health endpoints returned HTTP 200.
- `docker compose --env-file .env.example --profile test config --quiet` — PASS.
- `/bin/zsh -lc "docker run --rm -v \"$PWD:/workspace:ro\" -w /workspace node:22.20.0-bookworm-slim node scripts/check-english.mjs"` — PASS against the full repository.
- `git diff --check` — PASS.
- E2E image dependency installation reported 0 known vulnerabilities.

### Limitations and next phase

- Docker image pulls and one read-only Node verification initially hit the local Docker socket permission boundary; authorized retries completed successfully. No database volume was removed, no real data was used, and no production, Proxmox, or Kubernetes resource was added.
- Phase 2 is planned in `docs/plans/2026-09-24-phase-2-financial-planning.md`. Recurrence day 29–31 behavior, installment allocation/numbering, Food consumption/carryover/alerts, and Vault/Fund/Pix accounting treatment remain unconfirmed and block their dependent implementation. They are recorded in `docs/phase-0/financial-characterization.md` and `infrastructure-requireds.md`.

## 2026-09-24 — Phase 2 decision gates

### Approved rules recorded

- Weekly, monthly, and annual recurrences have inclusive start/end dates, a rolling idempotent 12-month generation window, and a preserved day-of-month anchor. Missing dates clamp to the last day of the target month; same-day rule edits require confirmation. Generated occurrences are retained; paid or individually edited occurrences are not overwritten.
- Installment totals split evenly in integer cents, with any remainder in the final installment. The initial installment is generated; cancellation affects only future unpaid installments and preserves paid rows, history, numbering, and original count.
- Food consumption includes only paid Food transactions in accounting competence. There is no carryover, overspend is allowed, edits/reopening/cancellation recalculate with audit, and 80%/100% thresholds deduplicate once per competence.
- Vault balance is contributions minus withdrawals; Fund/Pix is a counterparty principal receivable reduced by partial repayments. Both affect involved account balances but remain outside ordinary income, expense, and result. No automatic next-Vault forecast or inferred fees, interest, discounts, or losses.

### Remaining gates

- Custom recurrence units and automatic accounting-competence assignment remain open; persistence/API work must not infer them.
- Installment first due-date and subsequent spacing remain open; only amount allocation/cancellation can proceed without them.
- Food alert delivery surface and Vault/Fund-Pix account/state details remain open; no external delivery or unapproved transitions are added.

### Documentation verification

- `rg -n "RESOLVED — Monthly and annual recurrence dates|inclusive|rolling 12-month window|edit date|individually edited" docs/phase-0/financial-characterization.md` — PASS.
- `rg -n "equal cent|remainder|future unpaid|original numbering" docs/phase-0/financial-characterization.md` — PASS.
- `rg -n "custom recurrence|accounting competence|installment due-date|alert delivery|account transfer pairing" docs/phase-0/financial-characterization.md` — PASS.
- `rg -n "Food consumption|Food limit|Food thresholds|80%|100%" docs/phase-0/financial-characterization.md` — PASS.
- `rg -n "RESOLVED — Fund/Pix principal classification|Next Vault forecast|Vault balance|partial repayments|ordinary income" docs/phase-0/financial-characterization.md` — PASS.
- `git diff HEAD --check` — PASS after removing trailing whitespace from the edited requirements header.

### Limitations

- No Phase 2 production code has been added yet in this decision-recording step. The pure date/amount/budget/receivable tests and implementations remain next; persistence that requires unresolved choices remains gated.

## 2026-09-25 — Task 2.1.1

### Scope

- Added pure weekly, monthly, and annual recurrence date generation for ISO date-only values.
- Preserved weekly start-date anchoring and monthly/annual day anchors when clamping to short months or common years.
- Kept bounds inclusive and caller-supplied; this function does not calculate the rolling 12-month horizon or persist occurrences.
- Added coverage for inclusive boundaries, January 31, February 29, deterministic bounds, and invalid dates.
- Recorded the user's complete Vault/Fund-Pix principal, linked-account balance, ordinary-indicator exclusion, no-forecast, and audit-preservation approval. Operational account/repayment transitions remain gated.

### TDD

**RED:** the agent recorded a failing import before implementation: `Cannot find module '../src/recurrence.js'` in `test/recurrence.test.ts`.

**GREEN command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run recurrence && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`

**Result:** PASS. Recurrence: 1 file, 7 tests; domain typecheck passed; `git diff --check` passed.

### Limitations

Custom intervals, accounting competence mapping, persistence/idempotency keys, and the rolling-window endpoint are not implemented. No transaction or indicator semantics were added.

## 2026-09-25 — Task 2.2.1

### Scope

- Added pure installment allocation in integer cents. The final installment receives the remainder.
- Added a pure selector for future unpaid installment numbers; it does not mutate rows or alter original numbering/count.
- Did not generate due dates or persist cancellations.

### TDD

**RED command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment`

**Observed expected result:** FAIL because `../src/installment.js` did not exist. An initial stale-image attempt had no matching test files; the image was rebuilt before recording the meaningful RED result.

**GREEN command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`

**Result:** PASS. Installment: 1 file, 4 tests; domain typecheck passed; `git diff --check` passed.

### Limitations

First due-date input, monthly spacing, and short-month due dates remain gated. Candidate selection does not perform a status transition, write audit history, or delete a row.

## 2026-09-25 — Task 2.1.1 clarification follow-up

### Approved behavior

- Custom recurrences support every N days, weeks, months, or years from the original start date, with month/year day-anchor clamping.
- Generated occurrence competence defaults to the due-date month and remains independently editable.
- The rolling generation window is semi-open: `start ≤ occurrence < start + 12 calendar months`.

### TDD

**RED:** custom interval and competence tests failed because the generator did not support `custom`; the subsequent rolling-window test failed because the window helper was absent.

**GREEN command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run recurrence && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`

**Result:** PASS. Recurrence: 12/12; full domain: 27/27; typecheck and diff check passed.

### Limitations

The helper supplies pure dates and a default competence only. Individual overrides, persistence, audit, and generation idempotency require the database/API stage.

## 2026-09-25 — Task 2.2.3

### Scope

- Added pure installment due-date generation from the user-supplied first due date.
- Preserved the original day-of-month anchor across short months, including common and leap February.

### TDD

**RED:** the schedule test failed because `generateInstallmentDueDates` was not implemented.

**GREEN command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`

**Result:** PASS. Installment: 1 file, 5 tests; domain typecheck and diff check passed.

### Limitations

This helper generates pure dates only. Plan persistence, cancellation transitions, audit, and household isolation remain future tasks.

## 2026-09-25 — Task 2.3.2

### Scope

- Added a pure Food budget calculation that counts only paid expenses named Food in the selected accounting competence.
- Returns consumed, available (including negative), percentage, and the currently reached 80%/100% thresholds.
- Uses integer cent comparisons for threshold checks and has no side effect on ordinary income/expense indicators.

### TDD

**RED command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run food-budget`

**Observed expected result:** FAIL because `../src/food-budget.js` did not exist.

**GREEN commands:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run food-budget && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run`.

**Result:** PASS. Food budget: 1 file, 4 tests; full domain: 4 files, 32 tests; typecheck and diff check passed.

### Limitations

This is calculation-only. Budget persistence, alert uniqueness/history, household RLS, APIs, and UI remain planned tasks.

## 2026-09-25 — Review follow-up: installment amount invariant and status text

### Findings addressed

- Added a regression test for a one-cent total split across two installments. The pure allocator now rejects totals smaller than the installment count so that no zero-cent transaction can be generated.
- Updated the Phase 2 requirements status paragraph to distinguish implemented pure calculations from the still-missing persistence/API/UI, and to reflect approved Vault/Fund-Pix principal rules.

### TDD

**RED:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment` — 1 test failed because no error was raised for total 1 cent and count 2.

**GREEN command:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`.

**Result:** PASS. Installment: 1 file, 6 tests; domain typecheck and diff check passed.

### Review status

The two dispatched reviewers' findings were addressed. The prior review pool was incomplete because the runtime rejected additional reviewer dispatches with `agent thread limit reached`; do not treat it as a complete review sign-off.

## 2026-09-25 — Task 2.1.2

### Scope

- Added checksummed migration `0006_recurrence_rules.sql` with recurrence rules and linked occurrence records.
- Enforced household-composite foreign keys, one rule/occurrence-date key, one occurrence per generated transaction, interval/date/status constraints, membership RLS, audit triggers, and no app-role delete privilege.
- Added PostgreSQL integration coverage for duplicate occurrence keys, invalid intervals, household isolation, RLS on both tables, and audit events.
- Recorded the unresolved generated transaction status as an explicit gate; no transaction generation was added.

### TDD

**RED:** recurrence integration tests failed because relation `recurrence_rules` did not exist.

**GREEN commands:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run recurrence`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/database`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `git diff HEAD --check`.

**Result:** PASS. Recurrence persistence: 2/2 tests; database integration suite: 6 files, 20 tests; database typecheck, English-only repository check, and diff check passed.

### Limitations

The migration stores recurrence rules and occurrence links but does not generate transactions. Generation awaits approval of the transaction status for a newly generated occurrence.

## 2026-09-25 — Task 2.3.3

### Scope

- Added checksummed migration `0007_food_budgets.sql` with one positive limit per household and accounting competence, plus immutable alert snapshots unique by competence and threshold.
- Added RLS so active members can view budgets and alerts, while only household administrators configure limits. The runtime role cannot directly create, edit, or delete alert records.
- Added transaction and budget triggers that recalculate paid Food consumption in the accounting competence and record the 80%/100% threshold once. Lowering or reopening an expense does not remove an existing alert.
- Audited budget changes and each generated alert. Kept external delivery and ordinary income/expense/result indicators out of scope.
- Updated migration history, forced-RLS/ownership assertions, the Phase 2 plan, and requirements status.

### TDD and verification

**RED:** the Food budget persistence integration test failed because relation `food_budgets` did not exist.

**GREEN commands:** `docker compose --env-file .env.example --profile test build e2e`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/database`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `git diff HEAD --check`.

**Result:** PASS. Database integration suite: 7 files, 22 tests; Food persistence: 2 integration tests included; domain suite: 4 files, 33 tests; database/domain typechecks, English-only repository check, and diff check passed.

### Remaining work

- Food budget configuration and alert display API/UI remain in Task 2.3.4.
- Recurrence transaction generation remains gated on approval of the new transaction's initial status. Vault/Fund-Pix persistence remains gated on remaining account and repayment workflow details.

## 2026-09-25 — Tasks 2.1.3 and 2.3.4

### Scope

- Implemented the recurrence worker using least-privilege PostgreSQL functions. The worker generates each due occurrence idempotently in the semi-open 12-month window, creates it as `planned`, and promotes untouched generated rows to `pending` on the first day of competence.
- Added manual confirmation from `planned` to `pending`; settlement now accepts `pending` transactions and protects linked recurrence rows from later rule automation. The worker never queries recurrence tables directly.
- Added the Food budget API and responsive page. Household members can view the accounting-month budget and stored alerts; only administrators can change the limit.
- Updated product/package branding to `in-cash-out`. Repository search found no old application/package references; the spreadsheet source is now described generically in product documentation.
- Updated the Phase 2 plan, requirements status, README scope, and resolved-question markers.

### RED and correction

- Recurrence worker/configuration tests exposed the missing worker database role/URL contract before implementation; the database role is now limited to approved security-definer functions.
- The first Food E2E run found ambiguous Playwright text selectors. The test now identifies the input by textbox role and exact member-facing text.
- The English-only check found accented location wording in a worker error. The message was generalized to English.

### Verification

**Commands:**

- `docker compose build web worker migrate seed e2e`
- `docker compose up -d --wait web worker`
- `docker compose --profile test run --rm --no-deps e2e npm test`
- `docker compose --profile test run --rm --no-deps e2e npm run lint`
- `docker compose --profile test run --rm --no-deps e2e npm run typecheck`
- `docker compose --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database`
- `docker compose --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/web`
- `curl -fsS http://localhost:3000/api/health`

**Result:** PASS. Workspace tests: web 42, worker 10, contracts 60, database 24, domain 33; Playwright E2E 2/2; lint (including English-only check) and all-workspace TypeScript checks passed; web health returned `{"status":"ok"}`. Database integration and API integration also passed independently against the same local database.

### Environment and limitations

- The pre-existing PostgreSQL data volume/database uses legacy local identifiers. They were preserved; migrations and seeds completed, and the rebuilt `in-cash-out` application is healthy at `http://localhost:3000`. An ignored local `.env` retains compatible settings so normal Compose startup continues to use that existing volume.
- The first integration invocation used the new example database name against the legacy volume and failed before tests; no volume was deleted. The retry used the existing database identity and passed.
- The code-review pool is still incomplete due the earlier agent-thread limit; these passing checks are not a review sign-off.
- Recurrence-rule management, installment persistence/UI, and Vault/Fund-Pix movement APIs/UI remain for later approved Phase 2 tasks. No Proxmox, Kubernetes, production setup, or unapproved financial formula was added.

## 2026-09-25 — Local Compose container branding

### Scope

- Renamed the Compose project and generated service-container/image names to `in-cash-out-local`.
- Added `POSTGRES_VOLUME_NAME` so the checked-in default uses the new project name while a local `.env` can continue pointing to an existing database volume.
- Kept the existing PostgreSQL volume attached during the project rename; no volumes were deleted.

### Verification

**Commands:** `docker compose config --quiet`; `docker compose up --build --wait`; `docker compose ps --format 'table {{.Name}}\t{{.State}}\t{{.Image}}'`; `docker inspect in-cash-out-local-postgres-1 --format '{{json .Mounts}}'`; `docker exec in-cash-out-local-postgres-1 psql [preserved local credentials] -Atc "select current_database(), count(*) from public.households"`; `curl -fsS http://localhost:3000/api/health`.

**Result:** PASS. All running containers now use the `in-cash-out-local-*` prefix; web and worker use `in-cash-out-local` images. The PostgreSQL container is mounted on the same existing volume, the existing database still contains both sample households, and the web health endpoint returns `{"status":"ok"}`.

**Post-rename E2E:** `docker compose --profile test build e2e && docker compose --profile test run --rm e2e` — PASS. The E2E runner also used the `in-cash-out-local-*` prefix; environment validation, E2E lint/typecheck, and both browser tests passed.

**Data safety:** The prior containers and Compose network were removed without `--volumes`. The old volume remains mounted and was verified before and after the rename. A separate empty volume created during an earlier project-name check was left untouched.

## 2026-09-25 — Branded loading states

### Scope

- Copied the three provided loading PNGs into `apps/web/public`; the source images in Documents were left unchanged.
- Added a reusable accessible loading indicator using the 128px, 256px, and full-resolution assets for inline, section, and initial-screen states.
- Applied the rotating mark to session bootstrap, transaction/account/category/income/Food/recurrence loading states, and sign-in/save actions.
- Honored `prefers-reduced-motion` by keeping the mark visible while disabling its rotation.
- Added component and browser checks for accessible status markup and delivery of all three loading images.

### Verification

**Commands:** `docker compose --profile test build e2e`; `docker compose --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`; `docker compose --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run`; `docker compose --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `git diff --check`; `docker compose up -d --build web`; `docker compose --profile test run --rm e2e`; `curl -fsS http://localhost:3000/api/health`.

**Result:** PASS. Web typecheck; 11 test files, 46 tests; English-only repository check; diff check; optimized web build; both browser E2E tests; all loading/logo/favicons delivered over HTTP; local health endpoint remains `{"status":"ok"}`.

## 2026-09-25 — Brand assets and recurrence management foundation

### Scope

- Copied the provided favicon, 192px app icon, horizontal logo, and square symbol from `~/Documents` to `apps/web/public` without changing the originals. Wired icon metadata, the full logo on sign-in, and the symbol in the authenticated header.
- Added English recurrence contracts and authenticated household-scoped create/list/edit/pause/resume endpoints with idempotency support.
- Added the Recurring page for rule creation, future-rule edits, pause/resume, and explicit confirmation when a generated occurrence is due on the edit date. Responsible party and BRL amount are explicit inputs; no party/accounting default was inferred.
- Added migration `0009_recurrence_change_audit.sql` and reconciliation. Incompatible future planned/pending occurrences are cancelled, never deleted, with reason `superseded_by_recurrence_change`, actor, timestamp, and previous-rule snapshot. Paid and individually edited/confirmed occurrences stay unchanged. Compatible occurrence dates retain their existing rows.
- Recorded the approved change behavior in the financial characterization and infrastructure requirements documents.
- Added Playwright checks for logo/icon HTTP delivery. Clarified an existing Food E2E locator so it identifies the repeated monthly-limit label unambiguously.

### Verification

**Commands:** `docker compose --profile test build e2e`; `docker compose --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run recurrence`; `docker compose --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run`; `docker compose --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`; `docker compose --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `git diff --check`; `docker compose up -d --build web`; `docker compose --profile test run --rm e2e`.

**Result:** PASS. Recurrence contracts: 4 tests; web suite including database-backed API reconciliation tests: 10 files, 44 tests; web typecheck; English-only repository check; diff check; web optimized production build; browser E2E: 2 tests. Browser verified login logo, favicon, 192px icon, and header symbol. The E2E browser reports some 400 responses in its console during navigation, but all assertions pass; these requests are not yet traced.

The new migration initially exposed stale fixed migration counts in the database migration tests. Updated the expected ordered migration list/counts; the full database integration suite then passed: 8 files, 24 tests, plus database typecheck. Final local health check: `curl -fsS http://localhost:3000/api/health` — `{"status":"ok"}`.

### Status at this log entry

- Task 2.1.4 remained in progress at this point in the log. Its explicit edit-scope choice is recorded in the following Phase 2 work entry; full series history, installment persistence/API/UI, and gated Vault/Fund-Pix operations remain outstanding.
- No production, Proxmox, or Kubernetes work was added.

## 2026-09-25 — Public brand asset delivery and Phase 2 order

### Scope

- Fixed the production web image to copy `apps/web/public` into the runtime stage; the build stage previously contained the brand PNGs but the final container did not.
- Exempted the exact public brand/image paths from the authentication proxy so unauthenticated browser requests receive the actual image instead of a login redirect.
- Added the conventional `shortcut icon` link to the existing PNG favicon metadata, while retaining the 32px and 192px PNG and Apple touch icon entries.
- Tightened E2E checks to disallow redirects, require HTTP 200 and `image/png`, verify the shortcut favicon link, and confirm the login logo and authenticated header symbol have non-zero rendered image width.
- Recorded the approved Phase 2 delivery order and explicit non-completion gate in the phase plan and infrastructure requirements.

### RED and correction

- The stricter E2E failed before the fix: `/favicon-32.png` returned HTTP 307 to login. This exposed that the earlier `toBeOK()` assertions followed redirects and accepted the login page as a successful asset response.

### Verification

**Commands:** `docker compose --env-file .env up -d --build web`; `docker compose --env-file .env --profile test build e2e`; `docker compose --env-file .env --profile test run --rm e2e npm test --workspace @in-cash-out/e2e`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`; `docker compose --env-file .env --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `curl -fsS http://localhost:3000/login` (metadata inspection); `curl -sSI http://localhost:3000/favicon-32.png`; `curl -fsS http://localhost:3000/api/health`; `git diff --check`.

**Result:** PASS. E2E: 2 tests; web suite: 11 files, 46 tests; web typecheck; English-only repository check; production build; favicon metadata inspection shows `rel="shortcut icon"` and PNG icon links; favicon responds `200 image/png`; health endpoint returns `{"status":"ok"}`. Login logo and authenticated header PNG render with non-zero natural width. The pre-existing PostgreSQL volume was retained and inspected; no volume was removed.

## 2026-09-25 — Recurrence edit scope

### Scope

- Added a required edit-scope choice: “Only this occurrence” or “This occurrence and future eligible occurrences.”
- Single-occurrence edits can change transaction details and accounting competence without changing the due date, recurrence rule, or sibling occurrences. They are auditable and can be applied only once; paid, cancelled, past, and individually edited rows are ineligible.
- Series edits can start from a selected eligible occurrence. Compatible future dates are reconciled idempotently; incompatible unpaid rows are cancelled with audit metadata, while paid and individually edited rows remain intact.
- Added API and browser coverage, including same-day confirmation handling, idempotency replay, audit actor, paid-row preservation, mobile width, and English-only copy.
- Phase 2 remains open. The next implementation item is full series history for planned, pending, paid, cancelled, and individually edited occurrences; installments, Vault, and Fund/Pix remain later in the approved order.

### RED and correction

- The new series-edit integration test first exposed a date serialization defect in the reconciliation query: PostgreSQL `DATE` values were not normalized to ISO date strings. The query now uses the shared date-only conversion before comparing occurrence dates.

### Verification

**Commands:** `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/contracts -- --run recurrence`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/contracts`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/web`; `docker compose --env-file .env up -d --build web`; `docker compose --env-file .env --profile test build e2e`; `docker compose --env-file .env --profile test run --rm e2e npm test --workspace @in-cash-out/e2e -- recurrence-editing.spec.ts`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run`; `docker compose --env-file .env --profile test run --rm e2e`; `docker compose --env-file .env --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `curl -fsS http://localhost:3000/api/health`; `git diff --check`.

**Result:** PASS. Contract recurrence tests: 5; API integration tests: 13; focused browser test: 1; complete web suite: 11 files, 48 tests; contracts, web, and E2E lint/typechecks; full browser suite: 3 tests; English-only repository check; optimized production build; health endpoint `{"status":"ok"}`. The full series-history UI and the remaining Phase 2 epics are not implemented; Phase 2 is not complete.

## 2026-09-25 — Complete recurrence occurrence history

### Scope

- Added a separate household-scoped `occurrenceHistory` collection to the recurrence list API without changing the future planned/pending `editableOccurrences` selector.
- Included every linked occurrence row in chronological order, including paid, cancelled, individually edited, and soft-deleted transactions; included due date, accounting period, current transaction details, cancellation reason/actor/time/prior-rule snapshot, occurrence timestamps, and linked transaction/occurrence audit events.
- Added an accessible native disclosure per recurrence with a responsive occurrence ledger, prominent status labels, individual-edit/deleted/cancellation markers, and an expandable concise audit trail.
- Added API and mobile browser coverage for all four statuses, individual edit state, cancellation metadata, deleted-row retention, and household isolation. No financial calculations or transaction mutation were introduced.

### RED and correction

- The API integration test first failed because the list response had no `occurrenceHistory` field (13 existing integration tests passed).
- The initial browser assertion confirmed the disclosure was absent before UI implementation. During green verification, the mock fixture was corrected to include amount and competence fields required by the history view, and Playwright selectors were scoped to the history disclosure and its direct summary.

### Verification

**Commands:** `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm run typecheck --workspaces --if-present`; `docker compose --env-file .env --profile test build e2e`; `docker compose --env-file .env --profile test run --rm e2e npm test --workspace @in-cash-out/e2e -- recurrence-editing.spec.ts`; `docker compose --env-file .env --profile test run --rm e2e`; `docker compose --env-file .env --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `docker compose --env-file .env up -d --build web`; `curl -fsS http://localhost:3000/api/health`; `git diff --check`.

**Result:** PASS. Recurrence API integration: 14/14 tests; full web suite: 11 files, 49 tests; all six workspaces typecheck; focused mobile recurrence E2E: 1/1 at 390px; full Compose E2E pipeline validated environment, linted/typechecked E2E, and passed all 3 browser tests; English-only repository check and diff check passed; optimized web image built and health endpoint returned `{"status":"ok"}`. Existing PostgreSQL data volume was retained; no volume was removed or reset.

### Status at this log entry

- Recurrence management and full occurrence history are complete. Phase 2 remains in progress; the next approved item is installment persistence and UI, followed by Vault and Fund/Pix. No production, Proxmox, or Kubernetes work was added.

## 2026-09-25 — Recurrence history review remediation

### Scope

- Replaced eager full-history retrieval from the recurrence rules list with a household-authorized occurrence-history endpoint. The route validates rule UUID and pagination input, caps page size at 20, returns total and next offset, and scopes rule, occurrence, transaction, and audit reads to the household and current page.
- Made the recurrence history disclosure fetch only when opened and append pages on request, while retaining every status, soft-deleted transaction, individually edited marker, and cancellation metadata. The separate `editableOccurrences` eligibility query remains unchanged.
- Added readable audit actions, timestamps, member identity, changed-field summaries, and the previous schedule snapshot to the expanded audit disclosure. Raw audit JSON remains API data and is not dumped in the UI.
- Added the paginated history endpoint to the OpenAPI document and asserted that route in the API integration contract test.
- Verified the real single-occurrence PATCH route generates a transaction UPDATE audit event with actor, timestamp, previous state, and subsequent changed state. Corrected the success message to clarify that the due date is unchanged while the accounting period is saved separately.
- No financial behavior, schema migration, physical deletion, or index change was introduced. Phase 2 remains in progress; installment persistence/UI is next.

### TDD and verification

- Integration RED: importing the not-yet-created `/recurrences/[id]/occurrences` route failed with “Cannot find module”; production implementation followed the failing assertion.
- E2E RED: the mocked list response without eager history caused the existing UI to fail to render the recurrence rule, proving the UI still depended on the unbounded list payload.
- OpenAPI RED: the route inventory assertion failed because `/recurrences/{id}/occurrences` was missing; the spec entry was added and the focused contract test passed.
- Focused integration after implementation: `docker compose --env-file .env --profile test build e2e`; `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration` — 14/14 passed.
- Focused browser test: `docker compose --env-file .env --profile test build e2e`; `docker compose --env-file .env --profile test run --rm e2e npm test --workspace @in-cash-out/e2e -- recurrence-editing.spec.ts` — 1/1 passed at 390px, including lazy loading, two-page navigation, statuses, audit snapshot/change summaries, and the corrected message.
- Full web suite: `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run` — 11 files, 49 tests passed.
- All-workspace typecheck: `docker compose --env-file .env --profile test run --rm --no-deps e2e npm run typecheck --workspaces --if-present` — web, worker, contracts, database, domain, and E2E passed.
- Full Compose E2E: `docker compose --env-file .env --profile test run --rm e2e` — environment validation, E2E lint/typecheck, and all 3 browser tests passed.
- `docker compose --env-file .env --profile test run --rm --no-deps e2e node scripts/check-english.mjs` and `git diff --check` — passed. `curl -fsS http://localhost:3000/api/health` returned `{"status":"ok"}`; web and supporting local services remain running.
- The existing PostgreSQL volume was inspected and retained; no volume was removed or reset.

### Status

- Task 2.1.4 history is available through a separate lazy paginated endpoint and an on-demand responsive UI. Recurrence management/history work is complete and tested; Phase 2 remains open. The next approved item is installment persistence/UI, followed by Vault and Fund/Pix. Proxmox, Kubernetes, and production remain deferred.

## 2026-09-25 — Recurrence history review findings

### Scope

- Replaced offset pages and repeated total counts with stable keyset pagination by `(occurrence_date, id)`, fetching only `limit + 1` rows to determine whether another page exists.
- Added `0010_audit_entity_history_index.sql` for household/entity-scoped audit history lookups and added a schema integration assertion for the index.
- Reject malformed rule/household/cursor UUIDs, impossible dates, partial cursors, and unsupported legacy offset parameters. Updated the OpenAPI query contract to document keyset pagination.
- Moved previous-schedule formatting into a tested helper. Incomplete or invalid snapshots now display “Previous schedule details unavailable.” rather than defaulting to an invented monthly schedule.
- Updated the browser history test to exercise cursor pagination and incomplete-snapshot rendering. Task 2.1.4 is reopened pending the review gate; Phase 2 remains in progress.

### RED and GREEN

- Pagination RED: the integration assertion expected `nextCursor` but received `undefined` from the old offset endpoint.
- Snapshot RED: the new helper test failed because the helper did not yet exist.
- Index RED: the schema integration test found no `audit_events_entity_history_idx` before the migration.
- Migration test RED: expected migration history contained nine entries; adding migration 0010 correctly exposed the stale expected migration list/count. Updated it to ten base migrations and eleven after the additional advisory-lock fixture.
- GREEN: recurrence history helper tests 2/2; API integration tests 14/14; database schema integration 8/8; all database integration tests 25/25; all workspace unit tests 51 web, 10 worker, 65 contracts, 25 database, and 33 domain; E2E 3/3.

### Verification

**Commands:** `docker compose build e2e migrate`; `docker compose run --rm --no-deps e2e npm run check:english`; `docker compose run --rm --no-deps e2e npm test --workspaces --if-present`; `docker compose run --rm --no-deps e2e npm run lint`; `docker compose run --rm --no-deps e2e npm run typecheck --workspaces --if-present`; `docker compose run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run`; `docker compose up -d --build web worker`; `docker compose --profile test run --rm e2e`; `git diff --check`.

**Result:** PASS. English-only check, all workspace tests, lint, typecheck, all database integration tests, local web build, and full E2E pipeline passed. The migration applied through the normal Compose migration service. Health endpoint remained available, and the existing PostgreSQL volume dated 2026-09-24 was preserved and not reset.

### Status

- Review findings have been implemented and verified locally. Task 2.1.4 remains in progress until the required independent review passes. Phase 2 remains in progress; installment persistence/UI is still next after recurrence history is signed off.

## 2026-09-25 — Bounded audit history and nontransactional migration remediation

### Scope

- Removed audit snapshots from occurrence-history responses. Added a household-authorized audit endpoint scoped to one rule and occurrence, with strict UUID/cursor validation, a maximum page size of 20, stable `(created_at, id)` keyset pagination, and exact-microsecond cursor serialization.
- Made audit events load only when their disclosure is opened. The interface supports retry and “Load more audit events,” while retaining snapshot summaries and changed-field rendering without exposing full JSON state.
- Marked `.nontransactional.sql` migrations explicitly in the migration runner. Such SQL executes outside a transaction while migration-history recording remains transactional and protected by the session advisory lock.
- Replaced the active blocking index migration with `0010_audit_entity_history_index.nontransactional.sql`, using `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. Kept the previous applied SQL under `migrations/legacy/` as historical source; the runner only reads top-level migration files. Existing databases with the prior index safely record the new migration as a no-op; fresh databases build the index without a long table write lock.
- Corrected the malformed occurrence cursor test so it tests an invalid UUID without adding an unrelated unsupported query parameter. Added E2E assertions for lazy audit loading and a 21-event audit trail split across two pages.

### Verification to date

- Focused web API/component tests: 16/16 passed, including household isolation, audit cursor pagination, and the UUID-only malformed cursor case.
- Migration integration: 4/4 passed, including proof that a `CREATE INDEX CONCURRENTLY` test migration executes outside a transaction.
- All-workspace TypeScript typecheck passed.
- Independent review, full browser E2E, full test suite, English-only check, and diff check remain outstanding; Task 2.1.4 and Phase 2 remain in progress.

## 2026-09-25 — Remediate audit, migration, and coverage review findings

### Changes

- Bounded audit database work as well as response size: each occurrence and transaction branch reads at most `limit + 1` indexed events before a bounded global merge and sort.
- Added a concurrent index for the occurrence-history cursor `(household_id, rule_id, occurrence_date, id)`.
- Made the migration runner infer concurrent-index verification from the SQL statement, validate the index's schema, table, method, uniqueness, predicate/expression state, and ordered columns, and confirm it is ready and valid before recording the migration. Before retry, it drops an invalid same-schema index concurrently and rebuilds it. A valid but mismatched index fails closed without being dropped.
- Added a real migration integration scenario: a unique concurrent index fails on duplicate data, leaves an invalid index, is retried after correcting the data, and is recorded only after successful verification.
- Expanded audit API tests for invalid/partial cursors, invalid occurrence IDs, over-limit requests, exact 20-row pagination boundaries, and an authorized member attempting to read another household's occurrence.
- Expanded the mobile E2E flow to verify loading, malformed-JSON error handling, and successful retry in addition to lazy loading and audit pagination.

### Verification

- TDD RED confirmed the migration retry left an invalid index and the new audit row-boundary test found an additional page. GREEN: migration recovery 5/5; API integration 14/14; schema integration 9/9; recurrence mobile E2E 1/1.
- Full workspace tests passed: web 51, worker 10, contracts 65, database 28, domain 33, and E2E 3. Full integration tests passed: web 16 and database 28. Lint and all-workspace typecheck passed; the English-only repository check passed.
- The focused recurrence E2E passed 1/1, including malformed JSON, visible loading, retry, and successful empty-state recovery. `curl -fsS http://localhost:3000/api/health` returned `{"status":"ok"}` and `git diff --check` passed.
- The existing PostgreSQL volume still reports its original 2026-09-24 creation time; no database volume was removed or reset.

### Follow-up: equal-timestamp audit pagination coverage

- Added 25 audit events with the exact same `created_at` value and distinct UUIDs, then paged them across the 20-row boundary. The assertion verifies all expected IDs occur exactly once across both pages, so removing the ID tie-breaker from keyset pagination is detected.
- The first test run exposed that the fixture's earlier audit records were also included in the query; the bounded query now starts at the shared timestamp using the minimum UUID cursor, isolating the 25 tied events.
- Verification: web integration suite passed 16/16 with the new tied-timestamp boundary case; all-workspace typecheck, English-only check, and `git diff --check` passed. The reviewer confirmed the finding is closed. Task 2.1.4 remains in progress as the approved plan proceeds to installment persistence/UI, and Phase 2 remains open.

### Status

- All independent reviewers passed after the equal-timestamp test follow-up; full verification passed. Recurrence history review is signed off. Phase 2 remains in progress, with installment persistence/UI as the next approved feature.

## 2026-09-26 — Vault ledger feature checkpoint

### Changes

- Added migration `0013_vault_movements.sql` with household-scoped movement storage, positive-cent checks, same-household account foreign keys, RLS, audit triggers, and no physical-delete permission.
- Added the Vault balance domain helper and input/list/audit contracts. Only completed contributions and withdrawals affect the Vault total; planned, cancelled, and reversed movements do not.
- Added household-authorized, idempotent APIs to create, complete, cancel, reverse, list, and inspect the audit history of Vault movements. Completed entries require an account; reversals require a reason and retain the original row.
- Added the responsive `/vault` screen with contribution/withdrawal entry, planned movement confirmation, cancellation and reversal actions, per-movement account impact, paginated audit history, and the separate Vault reserve balance.
- Kept aggregate financial-account balance calculation out of scope because its full formula is not approved. The interface explains this and displays only each Vault movement's account delta.
- Recorded the approved Vault/Fund-Pix account pairing and repayment lifecycle in the financial characterization, and split the plan into user-reviewed Vault, Fund/Pix, and integrated-validation checkpoints. Fund/Pix work has not started.

### Verification

- TDD reproduced and fixed the Vault audit test setup issue: a deliberately rejected `DELETE` had shared a transaction with the reversal update, rolling both back. The test now verifies the rejection in a separate transaction. Vault database integration passed 1/1.
- Full workspace checks passed: English-only repository check; all workspace lint/typechecks; 201 unit/integration tests (web 54, worker 10, contracts 70, database 30, domain 37).
- Full browser suite passed 5/5, including mobile Vault movement cancellation and visible audit history. E2E lint and typecheck passed.
- Production Next.js build completed successfully with `/vault` and Vault APIs registered. The Compose web/worker/auth smoke check and `git diff --check HEAD` passed after the checkpoint documentation update.

### Status

- Vault implementation is ready for the requested user review checkpoint. Phase 2 remains in progress. Do not begin Fund/Pix until this checkpoint is approved. No Proxmox, Kubernetes, or production assets were added.

## 2026-09-27 — Fund/Pix receivables feature checkpoint

### Changes

- Added migration `0014_fund_pix.sql` with household-scoped advance and repayment records, same-household account constraints, RLS, audit triggers, immutable advance terms, no physical-delete permission, and state-aware per-movement account impacts. Database triggers validate repayment status against actual paid receipts, prevent caller-forged status changes, serialize concurrent repayments, reject overpayment, and reject cancellation while an effective repayment remains.
- Added pure Fund/Pix principal/state calculation and request contracts. Actual received repayments only; integer cents; overdue is derived in the household's `America/Sao_Paulo` date; repayment settlement date is stored as the local calendar date. No planned repayment, forecast, aggregate account balance, or ordinary income/expense effect was added.
- Added idempotent household APIs to create/list advances, record/reverse actual repayments, cancel a receivable after repayment reversals, and page combined advance/repayment audit history. Repayment and receivable changes run in one database transaction.
- Added the responsive `/fund-pix` screen with the outstanding principal total, required source/destination account selection, repayment history, reversal and cancellation reasons, and paginated audit history. No graph or next-payment projection was added.
- Updated OpenAPI, Phase 2 task status, requirements status, README scope, and financial characterization. The Vault checkpoint is approved; Fund/Pix is now paused at its own review checkpoint. Task 2.4.4 integrated validation and Phase 2 completion remain gated on Fund/Pix approval.

### TDD and verification

- RED was observed for missing domain/contracts, the absent migration, missing API routes, and the settlement-date contract before each implementation. An API integration run initially returned 500 because PostgreSQL date values were formatted as JavaScript dates incorrectly; the route now normalizes database date values explicitly and the focused API tests pass.
- Database integration: all 33 tests pass, including Fund/Pix account isolation, repayment/reversal/cancellation audit, safe account-impact values, concurrent overpayment, physical-delete denial, and an adversarial caller-set GUC test proving a member cannot forge the `repaid` state. Database typecheck passes.
- Focused domain/contract/component tests: 5 + 4 + 4 passed. Focused Fund/Pix API plus OpenAPI tests: 4 passed. Focused Playwright Fund/Pix flow: 1 passed, covering advance, partial repayment, reversal, cancellation, audit, and 390px overflow.
- Full workspace English-only check, lint, and typecheck pass. Next.js production build includes `/fund-pix` and all five Fund/Pix API routes. `http://localhost:3000/api/health` returned `{"status":"ok"}`; Compose web and PostgreSQL are healthy.
- Integrated Vault/Fund-Pix behavior and full Phase 2 suite were intentionally not run; they are reserved for Task 2.4.4 after this feature checkpoint is approved. No Proxmox, Kubernetes, or production work was performed.

### Status

- Fund/Pix implementation and its isolated feature verification are ready for user review. Phase 2 remains in progress. Do not begin integrated Vault/Fund-Pix validation until this checkpoint is approved.

## 2026-09-27 — Integrated Vault/Fund-Pix and Phase 2 verification

### Integrated validation

- Added a same-household API integration scenario that records a completed Vault contribution, a Fund/Pix advance, and a partial repayment against the same account. The combined result retains separate Vault (2,000 cents) and Fund/Pix (4,000 cents) totals and shows the respective account deltas (-2,000, -5,000, +1,000 cents).
- Confirmed the combined operations create no ordinary transaction rows and do not mutate the account's stored opening balance. This validates per-movement effects without inventing an aggregate account-balance formula.
- Full web/API suite passed: 14 files, 62 tests. Full database integration passed: 11 files, 33 tests, including RLS, migration safety, Vault, Fund/Pix concurrent-repayment protection, and audit tests. The combined API scenario passed 1/1.
- Vault and Fund/Pix E2E flows passed together: 2/2; the Fund/Pix E2E asserts partial repayment, reversal, cancellation, audit, and 390px layout; the Vault E2E asserts planned cancellation history.

### Phase verification

- All workspace unit/integration tests passed: web 62, worker 10, contracts 74, database 33, domain 42 (221 total); the explicit database integration run also passed 33/33.
- Full E2E suite passed 6/6. E2E lint and typecheck passed.
- English-only check, all-workspace lint and typecheck passed. Compose smoke checks passed for web, worker, and auth. `npm audit --workspaces --audit-level=moderate` reported zero vulnerabilities. The local web production build had already completed with Fund/Pix routes registered; the live health endpoint returned `{"status":"ok"}`.
- Confirmed documentation continues to defer dashboard/closing formulas, real spreadsheet import, Proxmox, Kubernetes, hosting, and production hardening. No such deployment assets were added.
- `git diff --check HEAD` passed after documentation updates.

### Status

- The Fund/Pix checkpoint is approved, integrated Vault/Fund-Pix validation is complete, and all required local Phase 2 verification passed. The overall Phase 2 status remains **in progress** in accordance with the user's explicit instruction not to mark it complete.

## 2026-09-27 — Phase 3 planning and approved dashboard semantics

### Decisions and plan

- Recorded the approved formulas and closing lifecycle in `docs/phase-0/financial-characterization.md`: realized/forecast composition; Food as a non-duplicated expense subset; Vault and Investments closing balances; gross Fund/Pix advances plus separate open principal; rigid close, carryover, snapshot revisions, and audited reopen.
- Authored the sequential six-checkpoint plan at `docs/plans/2026-09-27-phase-3-dashboard-closing.md`. Only the first checkpoint is elaborated to task level; later checkpoints remain epic-level for rolling planning.
- The seven originally requested dashboard indicators plus the separately requested Fund/Pix outstanding-principal indicator produce eight displayed values. This distinction is documented to avoid mixing gross outflow and receivable balance.
- Updated requirements and README status. Phase 2 remains in progress as directed. Phase 3 is marked in progress for planning only; no feature code, migration, dashboard, or close behavior has been implemented in this planning entry.

### Verification and limitation

- Repository search found no `.xlsx`, `.xls`, `.ods`, `.csv`, or `.tsv` source workbook; only the existing sample Phase 0 summary fixture is present.
- Spreadsheet reconciliation (maximum BRL 0.01 per comparable indicator and competence) is a hard stage gate. The first implementation checkpoint must not be approved, and the next checkpoint must not begin, until the source workbook is provided and reconciliation passes.
- No tests were run because this entry records decisions and a plan only; no application code changed.

## 2026-09-27 — Phase 3 monthly metric domain calculations

### Implementation

- Added pure monthly calculations for the seven requested indicators plus separately displayed Fund/Pix outstanding principal. The calculator separates monthly flows from competence-end balances and accepts explicit historical inputs; missing investment opening balance remains unavailable rather than defaulting to zero.
- Added sample cases for ordinary paid/cancelled transactions, Food non-duplication, Vault carry-forward, gross Fund/Pix outflows, receivable principal, investment opening/movements, and empty later-period balance carry-forward.
- Supervisor logic review caught a defect where overdue Fund/Pix advances were omitted from open principal. Added a regression case; the first test failed as expected (`expected +0 to be 5000`), then passed after including overdue as an effective actual receivable state.
- Updated plan task statuses 3.1.1–3.1.2; checkpoint 3.1 remains unapproved. API and dashboard UI have not been implemented, and the app is not yet visually showing a dashboard.

### Verification

- `docker compose run --build --rm --no-deps migrate npm test --workspace @in-cash-out/domain -- --run` — PASS, 7 files / 47 tests.
- `docker compose run --build --rm --no-deps migrate npm run typecheck --workspace @in-cash-out/domain` — PASS.
- `docker compose run --build --rm --no-deps migrate npm run check:english` — PASS.
- `git diff --check HEAD` — PASS.

### Limitation

- These tests use sample data. The source spreadsheet is absent, so reconciliation at the approved BRL 0.01 tolerance is not yet performed; do not approve checkpoint 3.1 or begin the annual-view checkpoint.

## 2026-09-27 — Monthly dashboard API and visible web screen

### Implementation

- Added a household-authorized `GET /api/v1/dashboard/monthly` endpoint and response contract. Reads are sequenced on the authenticated PostgreSQL client; integration cases validate household access, invalid requests, and exact metric outputs.
- Added the protected `/dashboard` page, made it the signed-in landing destination, and added a Dashboard navigation link. The page shows realized income, expenses, and result; Food remains labeled as an included subset; Vault, Fund/Pix outflows and open principal remain separate; unconfigured Investments do not appear as zero.
- Added accessible accounting-period selection, loading and retry states, responsive 390px layout, and English explanatory copy. No annual view, forecast, investment entry, chart, or close workflow was added.
- Resolved a production-build integration issue found during this work: Next.js could not resolve `.js` source imports in the TypeScript domain module. The monthly domain source now uses explicit `.ts` imports, enabled for typechecking with `allowImportingTsExtensions` in the domain and web projects.
- Captured desktop and 390px Playwright screenshots for visual QA; both show the expected dashboard and the mobile layout has no horizontal page overflow.

### Verification and limitation

- Web unit/API suite: 15 files / 67 tests passed. Web and domain typechecks pass; domain monthly tests pass. Focused Playwright sign-in/dashboard test passes at desktop and 390px. Production Next.js build includes `/dashboard` and the monthly API.
- English-only check and `git diff --check` pass.
- A normal Compose dependency startup was attempted for E2E and exposed an existing local-database checksum mismatch for migration `0014_fund_pix.sql` (recorded checksum `153e387…`, current file checksum `6d940e6…`). No reset, migration edit, or database data change was made. The already-running local web/PostgreSQL/auth services remain healthy, and the focused E2E was run against them with dependency startup skipped.
- The screenshot uses sample seeded household data. The source spreadsheet is still absent, so the required BRL 0.01 reconciliation has not been performed. Checkpoint 3.1 is not approved; do not start Epic 3.2 until reconciliation passes and the user reviews this checkpoint.

## 2026-09-27 — Monthly dashboard charts

### Implementation

- Added an income-versus-expense comparison chart with a separate result summary and a Food/non-Food expense-mix chart. Values remain tied to the selected monthly competence and paid ordinary totals.
- Added `nonFoodExpenseCents` to the monthly domain result and API response. The domain derives it as total paid ordinary expenses minus paid Food expenses; the two segments partition Total Expenses, and Food is not added again.
- Added text labels and exact monetary values alongside the visual bars, a useful empty state when there are no expenses, and a responsive single-column layout at mobile widths. No chart library or inferred financial indicator was added.
- Updated the monthly API OpenAPI description, approved characterization, Phase 3 plan, and README.

### Verification and limitation

- Component RED was observed for missing charts and the zero-expense state; domain RED was observed for the missing non-Food breakdown. All turned green after implementation.
- Web unit/API suite: 15 files / 68 tests passed. Domain suite: 7 files / 47 tests passed. All workspace typechecks, English-only check, and production Next.js build passed.
- Focused Playwright dashboard flow passed at desktop and 390px, asserting both chart headings and no horizontal overflow. Desktop/mobile screenshots were visually reviewed.
- The source workbook is still absent, so BRL 0.01 reconciliation remains unperformed. Checkpoint 3.1 remains unapproved and Epic 3.2 remains gated.

## 2026-09-27 — Dashboard chart types

### Implementation

- Refined the monthly income/expense comparison to vertical columns and the Food/non-Food composition to a pie/donut. Both render exact values and accessible text; zero expenses use an explicit empty state.
- Updated the dashboard E2E assertion to target the chart's accessible image description rather than the replaced horizontal flow row.
- No financial formula changed. Food remains included once in Total Expenses, and non-Food remains `Total Expenses - Food Expenses`.

### Verification and limitation

- Focused dashboard component tests: 3 passed. Web suite: 68 passed. Domain suite: 47 passed. All workspace typechecks and the English-only check passed.
- Production Next.js build passed. Focused Playwright dashboard flow passed at desktop and 390px with no horizontal overflow; screenshots were reviewed. January 2026's sample seed has no paid expenses, so the pie correctly shows an empty state in that view.
- Workbook reconciliation is still outstanding; Phase 3.1 remains unapproved and Epic 3.2 remains gated.

## 2026-09-27 — Phase 3 source workbook review

### Source handling and approved mappings

- Reviewed the user-provided workbook read-only. It remains in the user's Downloads folder and was not copied into the repository. No individual ledger row, name, description, counterparty, account, or cloud identifier was retained.
- Updated the Phase 3 plan and financial characterization with the approved Food Allowance rule: received benefits count as ordinary income, are separately categorized and linked to the benefit account when applicable, and are never netted against Food expenses.
- Recorded the approved legacy Fund/Pix mapping: valid dated rows count toward historical gross outflows as `legacy_import` / `unreconciled`, with `Unknown legacy`; they do not infer present receivable principal or replay account effects.
- Monthly detail is the traceable basis because the annual summary relies on cached imported-range formulas. Recompute realized expense and Food totals from paid detail rows: aggregate expense status can include non-paid items, and the aggregate Food row can disagree with its detail statuses. The final three source periods are future/planned and are not realized totals.
- Vault history is unavailable. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable. The seven-metric source summary has no Fund/Pix open-principal value. These values are non-comparable to movement-derived balances from this source alone.

### Verification and checkpoint status

- Source review does not compare the workbook against the live app: the local database contains sample seed data, and the workbook's individual rows were not imported. No app-to-source reconciliation pass or claim is made.
- After documentation updates, the complete domain suite passed: 7 files / 47 tests. The repository English-only check passed, and `git diff --check HEAD` passed.
- The host has no `npm`; tests ran in the existing tooling image. Docker Compose created a separate empty legacy-named volume while preparing that test container. No services were restarted, no migration or seed ran, and the active PostgreSQL volume/data were not modified. The unused volume was left untouched.
- Phase 3.1 remains in progress pending an aggregate-only repeatable test where applicable, evidence for non-comparable indicators, and explicit user review. Epic 3.2 remains gated. No importer, deployment, Proxmox, Kubernetes, or production work was performed.

## 2026-09-28 — Aggregate-only dashboard API reconciliation

### Implementation

- Added `apps/web/test/fixtures/dashboard-reconciliation.json` with nine competence-level aggregate records in integer cents only. It contains no source rows, names, descriptions, accounts, counterparties, or external identifiers.
- Added a dashboard API integration case that creates generic paid/pending transactions from those aggregates in the test suite's isolated database. For each month, it checks reported income, paid expenses, result, paid Food, and the non-Food remainder against the approved cent tolerance.
- The test-only income mapping treats historical source income totals as synthetic paid rows because the workbook lacks row-level income statuses. This validates API calculation but does not establish production status mapping or parity with the local sample household.
- The test deliberately excludes Vault and Investments snapshots and Fund/Pix legacy gross outflows. Reconstructing these from synthetic movements would imply movement histories, current receivable principal, repayment state, or account effects not present in the source.
- Updated the living Phase 3 plan and financial characterization. Task 3.1.5 implementation is tested, but Phase 3.1 remains open for user review; Epic 3.2 remains gated.

### TDD and verification

- RED: the new integration test failed because the approved aggregate fixture had not yet been added; the existing 23 API integration cases passed. GREEN: after adding the fixture, the source-derived API integration file passed 24/24.
- Full web suite passed: 15 files / 69 tests, including the nine-period API comparison (45 indicator/competence assertions, each within 1 cent; observed differences were zero cents).
- A targeted TypeScript check of the modified integration test passed. The repository English-only check and `git diff --check HEAD` passed.
- The test harness created and dropped its dedicated temporary database. It did not seed, migrate, reset, or modify the active household database. No Compose services or volumes were changed in this run.
- Review limitations remain explicit: this is API formula validation against synthesized aggregate records, not import or live household-data parity. Income status is only a test mapping, and source stock/legacy metrics remain non-comparable.

## 2026-09-28 — Spreadsheet domain clarification

### Confirmed model corrections

- Reclassified Pix as a transaction payment method, not an expense category or standalone module. The approved dashboard indicator combines the legacy Pix register with paid Pix transactions, remains outside ordinary Total Expenses/Result, and Transactions supports a Pix method filter. Paid Food Pix is still included once in ordinary expenses.
- Separated loans/repayments from Pix. Loans remain a counterparty receivables workflow; a loan sent through Pix is not an ordinary Pix expense.
- Confirmed Food expenses remain purpose/category based and can be paid from a food-benefit account/card, by Pix, or by credit card. Food expenses count once in Total Expenses. A received Food Allowance is separate income and is not netted against those expenses.
- Kept income configuration separate from actual transactions. Configured sources do not create forecasts or transactions. Participant salaries, vacation pay, 13th salary, company dividends, and company monthly revenue are configuration concepts. Actual received household income must be recorded as a paid income transaction. Company monthly revenue is business-only; only received dividends enter household income.
- Kept Investments consolidated on the dashboard while requiring each contribution to name the investment/product. Per-investment position/return calculations remain out of scope.
- Updated requirements, Phase 0 characterization, Phase 3 plan, and the income-configuration plan in English. The prior assumption that every legacy Fund/Pix row is a loan advance is superseded.

### Checkpoint impact

- The existing synthetic API test remains valid as a generic formula test for income, expenses, result, Food, and non-Food. It does not validate Pix subtotals or loan receivables and cannot establish live-ledger parity.
- At the time of this specification update, Phase 3.1 was awaiting source remapping. The corrected mapping was approved, implemented, and tested in the subsequent 2026-09-28 entry below; user checkpoint review remains open. Do not assume legacy Pix rows are loans. Epic 3.2 and later checkpoints remain gated.
- No application code, database schema, fixture values, source workbook, or live household data were changed in this specification update.

### Verification

- Repository English-only check passed in the Compose tooling image. `git diff --check HEAD` passed.
- The host has no `node`; Compose was used only to run the English check with dependencies disabled. Compose created a new empty legacy-named volume; no dependency services or migrations ran, and no existing database volume or household data was changed. The new empty volume was left untouched.

## 2026-09-28 — Phase 3.1 Pix and loans mapping implementation

### Implementation

- Implemented Pix as a transaction payment method, with `transfer` records required to use Pix and ordinary expenses allowed to record Pix, food-benefit-card, credit-card, or other payment methods. Added the nullable database column, validation, filtering, and API representation without replaying account effects for historical aggregate Pix data.
- Added a non-additive monthly Pix outflow indicator: actual paid Pix transfers plus paid ordinary expenses paid via Pix. The legacy Pix-register aggregate is reconciled in the approved aggregate-only fixture; it remains outside ordinary Expenses and Result. Food Pix remains included once in ordinary expenses. Loan receivable principal remains separate and is not inferred from the Pix register.
- Added the dashboard Pix indicator and a Pix payment-method transaction filter. Renamed the visible receivable workflow to “Loans & repayments” at `/loans`; the legacy `/fund-pix` page redirects there. Internal compatibility/API paths remain unchanged for this checkpoint.
- Updated the reconciliation fixture with nine months of anonymized aggregate cents. It contains no individual workbook rows, names, descriptions, accounts, counterparties, or external identifiers. Updated the financial characterization, requirements, Phase 3 plan, OpenAPI description, and README terminology to reflect the approved mapping.
- Corrected the earlier 2026-09-28 specification log entry: Pix is a cross-cutting indicator composed of the legacy Pix register and paid Food Pix, not simply a subset of ordinary expenses; the corrected source mapping has been implemented and the checkpoint is awaiting user review, not paused for further source research.

### TDD and verification

- RED: domain tests first failed for missing Pix aggregation and for counting pending Pix or Pix income. API integration assertions first failed on the old response contract and on an invalid transfer update returning 500 instead of 400. GREEN: domain, validation, and API behavior passed after the implementation.
- Domain monthly tests, including non-duplication and loan separation, passed. Database migration/schema integration, transaction contracts, API integration, and web component tests passed in the recorded focused runs.
- Full web suite passed: 15 files / 69 tests. Full workspace unit/integration suites passed for web, worker, contracts, database, and domain (69 + 10 + 74 + 34 + 48 tests). All-workspace typecheck, lint, English-only check, and production web build passed.
- The nine-month API reconciliation fixture passed with zero-cent differences for the Pix indicator in each comparable month; generic totals, Food/non-Food, and Result remain within the one-cent tolerance. This is synthetic aggregate formula/API verification, not live household-ledger parity.
- `git diff --check HEAD` passed on the host. JSON fixture parsing passed.

### Limitations and checkpoint status

- E2E browser tests could not start because the Playwright Chromium executable is not installed in the available test image. No E2E pass is claimed. An attempt against the long-running local stack is also unsafe because its database records a checksum mismatch for migration `0014_fund_pix.sql`; no active database was reset, migrated, or otherwise modified.
- Phase 3.1 remains **in progress pending user review**. This checkpoint does not claim parity for Vault or Investments snapshots, loan open-principal workbook totals, or live household data. Do not start Phase 3.2 until the user reviews and approves this checkpoint. Phase 2 remains in progress as explicitly directed; no Proxmox, Kubernetes, or production work was performed.

## 2026-09-28 — Refresh the local web app and recover migration progress

### Diagnosis and migration recovery

- The local web container was still serving an image built on 2026-09-27. That image did not include the current `/loans` route or navigation cleanup; the branch source did. This is why the local browser showed the earlier views.
- The active database had already applied an earlier version of `0014_fund_pix.sql`. Its recorded checksum is `153e387…`; the current migration checksum is `6d940e…`. Catalog comparison against an isolated database showed the tables, constraints, indexes, triggers, and policies matched, while three PL/pgSQL guard functions had changed. The earlier functions lacked immutable loan-term checks and the cancelled-advance repayment guard.
- Added a strict compatibility allowlist for this exact old/current checksum pair. Other checksum drift still fails. Added `0016_fund_pix_guard_hardening.sql` to bring databases with the earlier 0014 body to the currently tested guard behavior without editing the applied migration or rewriting its history.
- Applied `0015_transaction_payment_method.sql` and `0016_fund_pix_guard_hardening.sql` to the existing local database. Migration 0015 adds a nullable payment-method column and constraints; existing transaction rows and financial data were preserved. No database reset, seed run, or volume replacement occurred.
- Built and recreated only the web service. The new image includes `/dashboard` and `/loans`; `/fund-pix` remains a legacy redirect. The web health endpoint returned HTTP 200, and protected routes correctly redirect unauthenticated requests to login.

### Verification

- RED: the new isolated migration test failed as expected with `MigrationChecksumMismatchError` for the known legacy 0014 checksum. GREEN: the exact allowlisted pair is skipped, while arbitrary checksum mismatches remain rejected by the existing regression test.
- Database suite passed: 11 files / 35 tests, including the migration compatibility test and loan/Fund-Pix security tests. All-workspace typecheck, lint, English-only check, `git diff --check HEAD`, and production web build passed.
- Created a temporary empty database to compare the applied 0014 schema and functions; it was dropped after verification. The active Postgres container and existing data volume were not replaced.
- Browser E2E remains unverified because the available Playwright executable is missing. Manual browser verification is now available at `http://localhost:3000/dashboard`; the existing login session/data should remain intact.

## 2026-09-28 — Header profile, navigation states, and locale switch

### Implementation

- Added an accessible user-icon menu in the application header. It displays the authenticated user's metadata name when present, falls back to the email, and exposes Sign out inside the menu. The session API now returns only a validated optional display name from the signed user metadata.
- Added a persistent English / Brazilian Portuguese toggle beside the profile icon. English remains the default; the selected locale updates the document language and is stored under a versioned browser preference key. Navigation labels, the monthly dashboard, Food overview, transactions, income configuration, and account/category pages and forms have localized copy and Brazilian date/currency formatting where applicable.
- Added hover, keyboard-focus, and selected-route styling for every navigation item. Removed the duplicated identity strip so profile/email details are accessed from the user menu; household names appear only in the selector when a user belongs to multiple households.
- Extended the repository English check with a narrow allowlist for the localization catalog, locale provider, and tests that assert translated output. Application logic and comments remain in English.

### Verification

- Production web build and TypeScript validation passed.
- Web unit tests passed: 14 files / 49 tests, excluding the two database-backed integration files that require external database/auth configuration.
- Header preferences Playwright E2E passed: profile menu opens, locale switches and persists across reload, dashboard copy changes, and the active Dashboard link is selected.
- `git diff --check HEAD` passed. The local web container is serving the new build at `http://localhost:3000/dashboard`.

### Remaining coverage

- Detailed copy within the recurrence, installment, Vault, and loan management panels is still English in this first locale pass; their navigation and page headings are translated. Do not describe localization as exhaustive until those workflows are translated and covered with locale-specific tests.

## 2026-09-28 — Production-facing header branding cleanup

### Implementation

- Reordered the application header so the in-cash-out symbol and visible platform name stay together on the left, navigation remains central, and locale/profile controls sit at the far right. The user menu opens toward the viewport interior.
- Removed the single-household name from the header; the household selector remains available only for users with multiple households. Removed the local-only sample-account note from the sign-in screen.
- Replaced demo-marked wording with neutral sample terminology across seed data, tests, and documentation. Existing seed records remain development fixtures and are not shown as a user's household label.

### Verification

- RED: the updated Playwright header test failed because the signed-in page displayed the development household name.
- GREEN: header-preferences Playwright E2E passed (1/1), including visible platform name, no single-household label, controls to the right of navigation, profile menu, locale persistence, and active navigation state.
- Web typecheck passed; web unit tests passed (14 files / 49 tests); repository English-only check passed; production Docker build passed; local health endpoint returned HTTP 200; `git diff --check HEAD` passed.
- Repository search found no remaining references to the removed demo marker.

## 2026-09-28 — Simplify selected navigation state

- Updated the active navigation item to use only its cyan bottom underline. Removed its selected background and special text color; hover feedback for pointer interaction remains unchanged.
- Added browser assertions for transparent active background, matching active/inactive text color, and the active underline.
- TDD: the Playwright test first failed on the previous blue active background, then passed after the CSS change.
- Verification: header-preferences Playwright E2E passed (1/1), production Docker build passed, and the local web service was recreated without resetting the PostgreSQL volume.

## 2026-09-28 — Phase 3.3.1 monthly and annual forecast domain contract

- Added shared monthly/annual forecast output with separate `planned` and `pending` buckets, their remaining total, and projected income, expenses, and result.
- Kept paid ordinary flows as realized values; cancelled and nonordinary records remain excluded. Food and Pix remain actual-only indicators, while Vault, loans, and Investments remain outside ordinary projected totals.
- Added strict Zod response contracts for monthly, annual, and per-month forecasts, including consistency checks and safe integer-cent validation.
- TDD: focused tests first failed on the missing forecast outputs/contracts and unsafe aggregation; focused GREEN passed 15/15 tests. Full domain and contracts suites passed 131/131 tests across 18 files, and both package typechecks passed.
- This is domain/contracts evidence only. Planned/pending fixture behavior is synthetic; the workbook does not provide status-level data for live forecast reconciliation. API and UI checkpoints remain outstanding.

## 2026-09-28 — Phase 3.3.2 household-scoped forecast API

- Exposed annual forecast values at each competence and as a twelve-month rollup. Monthly forecast continues to use only stored transaction rows; annual filters are shared by realized and forecast flows while year-end balances remain consolidated and unfiltered.
- Updated the OpenAPI operation descriptions for monthly and annual forecast semantics and safe-cent overflow responses.
- TDD: the annual integration test first failed because annual month entries lacked the newly required forecast contract. GREEN: the API integration suite passed 26/26, web typecheck passed, and `git diff --check HEAD` passed. Coverage includes status inclusion/exclusion, configured income exclusion, filter consistency, household isolation, unchanged unfiltered Vault stock, and overflow handling.
- Forecast status-level expectations use synthetic test transactions only. The source workbook does not include status-level detail, so no live forecast reconciliation is claimed.

## 2026-09-28 — Phase 3.3 monthly and annual forecast views

- Added a shared dashboard comparison for realized, remaining forecast, and projected ordinary flows. Planned and pending income/expenses are visibly separate, with projected income, expenses, and result read from the validated API contract.
- Added the forecast comparison to monthly and annual views, including annual monthly columns for planned, pending, and projected result. Existing paid transaction drilldowns remain unchanged. Food and Pix remain actual-only; consolidated Vault, loan, and Investment balances remain outside projected result.
- Localized the new view in English and pt-BR and added narrow-screen layout behavior consistent with the existing navy/cyan visual language.
- TDD: 3 focused assertions first failed because forecast UI was missing. GREEN: focused component tests passed 10/10; full web suite 92/92 across 19 files; web typecheck, production Next.js build, English check, and `git diff --check HEAD` passed. Monthly and annual Playwright E2E passed 2/2 at desktop and 390px, including annual filters and paid drilldown.
- The web container was refreshed without restarting, resetting, migrating, or seeding the database. Source-workbook forecast parity remains unavailable because status-level `planned`/`pending` detail is absent. The Epic 3.3 checkpoint is ready for user review; Epic 3.4 remains blocked on approval.

## 2026-09-28 — Phase 3.1 reconciliation follow-up

- Re-opened the supplied workbook read-only and independently recomputed the nine comparable periods from monthly detail. Income aggregates, paid ordinary expenses, paid Food, the legacy Pix register, and paid Food Pix all match the anonymized fixture to the cent. The API derives Result as approved income minus paid ordinary expenses; the workbook's displayed Result is not comparable in periods where its expense total includes non-paid items.
- Found a source discrepancy in May: the imported monthly expense summary is BRL 124.97 above the sum of the available monthly expense details. Corrected only the anonymized aggregate fixture to the detail-derived total and recorded the discrepancy; the paid-expense aggregate was unchanged. The workbook was not edited, copied into the repository, or imported into local household data.
- Vault history remains unavailable. Named Investment contributions exist, but the workbook lacks complete dated movement/valuation history to reconstruct historical closing balances; it also does not provide an open-loan-principal total for reconciliation. No values were invented for these measures.
- The existing API reconciliation integration test passed (24/24), including the nine-month fixture; the monthly dashboard Playwright E2E passed after its stale heading assertion was updated to match the current interface (1/1). The test uses a disposable database for integration assertions; no household transaction was created or changed.
- The user approved checkpoint 3.1 on 2026-09-28. Epic 3.2 is the active checkpoint; the user approved flow-only dimension filters with consolidated, explicitly unfiltered year-end balances.

## 2026-09-28 — Phase 3.2 annual aggregate reconciliation

- Extended the disposable-database API reconciliation test to request the 2026 annual dashboard. Each of the nine anonymized fixture months is checked against its annual API month for income, expenses, result, Food, and Pix within one cent. The annual flow sums are checked against sums of only those nine fixture months.
- October through December have no fixture aggregates. Their zero API flows in this isolated test database are asserted, but this is not a full-year source reconciliation. No annual source totals or row-level financial data were added.
- Annual responsible-party, account, and category filters affect transaction-derived flows only. Year-end Vault, loans receivable, and Investments remain consolidated and unfiltered; the existing API filter test retains its balance-equality assertion. Investments is unavailable without an approved opening balance. The synthetic fixture has no dimension aggregates, so it cannot support filtered-flow source comparisons. Vault history is unavailable; named Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable.
- TDD RED: the focused test failed at the new annual reconciliation assertion placeholder after monthly comparisons completed. GREEN: the focused test passed after the annual API comparisons were implemented. The test uses a temporary database and does not modify the local household ledger or the source workbook.
- Verification passed: focused annual fixture test 1/1; complete web API integration 27/27; complete web test suite 83/83; domain suite 50/50; web typecheck; repository English check; and `git diff --check`. Dashboard and drilldown browser E2E were not run for this test/documentation task.

## 2026-09-28 — Phase 3.2 annual scan optimization

- Changed the annual month DTO to expose only competence and monthly flow indicators. The annual response keeps Vault, loan receivable, and Investments in a distinct explicit year-end balance object; the pure annual aggregator validates that object rather than deriving balances from December's flow row.
- Annual selected-year transactions are grouped by accounting competence once. Twelve flow calculations receive only their respective month's transaction rows and empty stock inputs. A separate December calculation receives the full as-of-year-end Vault and Fund/Pix histories, with no transactions; it is the sole stock calculation for the year.
- Preserved the existing filtered-flow/unfiltered-stock boundary, household scope, cents/overflow guards, and reconciliation totals. No monthly endpoint behavior changed.
- TDD RED: the new explicit-balance/flow-only domain tests failed 3/3 against the previous December-derived contract. GREEN: annual domain tests passed 3/3 and the annual API integration passed 25/25, including the flow-only response DTO and stable year-end balances across filters.
- Full workspace tests passed for web 88/88, worker 10/10, contracts 74/74, database 35/35, and domain 51/51. All-workspace typecheck, English-only check, production web build, and `git diff --check HEAD` passed. The full Playwright suite passed 11/11 after five feature specs were corrected to expect the current `/dashboard` post-login route; each then navigates explicitly to its feature view. Annual filtered drilldown, obsolete-response handling, 50-row pagination, mobile layout, and household isolation were included.
- The supplied workbook was not read or changed. No individual or identifying financial data was added. No files were staged or committed.

## 2026-09-28 — Phase 3.4.1 investment opening and movement domain

- Added one immutable, dated investment opening per household and an actual-only movement ledger with contribution, withdrawal, and signed valuation-adjustment shapes. The migration enforces same-household account links, member RLS, row audit, reversal-only updates, and a deferred end-of-day balance check serialized on the opening row. Reversals preserve the original movement and are rejected if any subsequent daily balance would become negative or exceed safe integer cents.
- Added strict investment input contracts and a pure dashboard calculation that groups movements by date before checking each closing balance. A missing opening remains unavailable. Investment movements remain outside ordinary income, expense, and result.
- TDD RED: the contract test failed on a missing module; domain tests failed on negative daily balance and opening-date behavior; database tests failed on missing investment tables. GREEN: focused investment contract 4/4, dashboard domain 12/12, and investment database 4/4. Complete suites passed: contracts 81/81, domain 58/58, database 39/39. All-workspace typecheck, English check, and `git diff HEAD --check` passed. Focused statement coverage was 100% for the investment contract and 97.22% for the monthly dashboard domain file.

## 2026-09-28 — Phase 3.4.2 investment ledger API

- Added authenticated household-scoped APIs to create the one immutable opening, list the opening/current consolidated balance and paginated movement history, record actual contributions/withdrawals/valuation adjustments, reverse a movement with a mandatory reason, and page movement audit events. All mutation routes require idempotency keys. The API preserves account links and returns their movement impact without writing ordinary transactions or changing stored account opening balances.
- The application role cannot lock an immutable opening row directly because it has no UPDATE grant. Atomic opening creation uses the unique household constraint, while the database's security-definer movement trigger serializes concurrent writes on the opening row. The API checks chronological end-of-day balances within that transaction and returns 409 for negative balance or 422 for unsafe cents. Deferred database validation remains the final guard.
- TDD RED: focused web integration failed importing the missing investment route; the overflow test later failed with `expected 409 to be 422`. GREEN: four new investment cases passed, including concurrent withdrawals and rollback, and the full web suite passed 96/96 across 19 files. The database integration suite passed 39/39 across 12 files. Focused API/helper coverage measured 84.53% statements and 100% functions. Web typecheck, English-only check, and `git diff --check HEAD` passed. Integration runs created and removed disposable test databases; the active Compose household database was not migrated or seeded.
- Follow-up audit pagination review found a reachable timestamp precision loss: node-postgres converted microsecond audit timestamps to millisecond JavaScript dates. A RED integration assertion compared the returned cursor with PostgreSQL's exact timestamp and failed (`...109Z` versus `...109636Z`). The audit route now emits a separate six-digit UTC cursor and keeps the ordinary response timestamp unchanged. The regression traverses the insert and reversal audit IDs without duplication or omission. GREEN: resource API integration 30/30, complete web 96/96, web typecheck, English check, and diff check.
- Every database test created and removed a disposable database. The active local household database was not migrated, seeded, or changed; the workbook was not imported. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable. APIs, UI, annual stock series, and chart remain in later 3.4 tasks.

## 2026-09-28 — Phase 3.4.3 dashboard investment balances

- Monthly and annual authenticated dashboards now read the household's immutable investment opening and dated completed or reversed movements through each requested period end. The existing domain calculation carries the effective consolidated balance forward; a competence before the opening remains unavailable rather than zero.
- The annual response adds twelve ordered `investmentBalanceByCompetence` stock points separately from flow-only `months`. December equals `yearEndBalances.investmentBalanceCents`; responsible-party, account, and category filters continue to affect only flows. The response contract checks safe nonnegative cents, order, continuity, and year-end consistency.
- TDD RED: annual contract tests failed 2/5 because the stock series was not accepted; the new isolated API integration failed because the annual endpoint omitted it. GREEN: focused contract tests 5/5, dashboard investment integration 1/1, complete resource API integration 31/31, web 97/97, contracts 83/83, domain 58/58, all-workspace typecheck, English-only check, and diff check passed. Focused dashboard contract coverage measured 92.5% statements and 90.62% branches. The integration fixture covers the opening boundary, month-end inclusion, reversal exclusion, next-year exclusion, unfiltered stock under a flow filter, and unchanged ordinary totals.
- The integration suite created and removed a disposable database. The active local household database was not migrated or seeded. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable.

## 2026-09-28 — Phase 3.4.4 investment ledger interface

- Added the protected Investments page and navigation entry. The one-time opening is displayed with its as-of date after setup; actual contributions, withdrawals, and signed valuation adjustments use exact-cent entry, explicit reason, and the approved account/product rules. The date picker begins strictly after the opening. The balance remains distinct from ordinary flows and account balances.
- Added cursor-paged movement and audit history, linked account impact, reversed status with the original signed amount and no effective change, and reasoned reversal confirmation. New copy is cataloged in English and pt-BR; the navy/cyan layout pairs the balance and form on desktop and stacks them above ruled history at 390px.
- TDD RED: the manager import was missing; later the next-day date and explicit audit labels were missing, and reversed rows failed a signed-value browser assertion. GREEN: investment component 9/9, complete web 106/106, web/E2E typechecks, production web build, English-only check, and diff check passed. The mocked-investment-API Playwright flow passed 1/1 at 390px with a desktop layout check. Screenshots at `tests/e2e/artifacts/investments-mobile.png` and `tests/e2e/artifacts/investments-desktop.png` were inspected; no clipping or horizontal page overflow was found.
- The browser flow intercepted investment API calls and did not change household financial data. Existing investment API integration tests use disposable databases. No active household migration or seed was run, and no workbook investment balances were inferred. Epic 3.4 stays in progress for Task 3.4.5 and later work.

## 2026-09-29 — Phase 3.4.5 annual investment stock chart implementation

- Added an independently scaled Investments month-end balance chart after the existing annual flow table and before the consolidated year-end readout. The twelve API points control the plot and exact-value semantic table. Pre-opening null months have no marks or zero substitution; a partial-year opening has a labeled boundary; available zero and repeated carried balances retain their exact meanings. The existing income/expense chart and its scale were not changed.
- The chart labels, BRL values, months, and scope note are localized in English and pt-BR. The stock display is consolidated under flow filters and does not invent asset positions, returns, prices, or workbook stock parity. Named Investment contributions exist in the source, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable.
- TDD RED: three of seven focused tests failed on the absent stock chart, table, and localization; a follow-up all-null test failed on a misleading zero scale. GREEN: focused annual tests 7/7, full web suite 109/109, web and E2E typechecks, production web build, English-only check, and diff check passed. Focused annual component coverage measured 82.05% statements and 95.55% branches. The annual Playwright case passed 1/1 at 1280/768/390/375px with filter invariance, localized values, zero console/page errors, and no page overflow. No active household migration or seed ran.
- The initial visual gate was blocked because the canonical root harness did not exist. A user-approved follow-up supplied an isolated synthetic Storybook fixture and the fixed root harness without changing product chart behavior or adding a production route. The stories cover all-unconfigured, partial-year opening, all-year configured, and the dashboard's existing request-loading display. The synthetic values are API-shaped and use no real APIs, workbook rows, names, or financial identifiers.
- Follow-up TDD RED: the fixture test failed importing the absent fixture module, `npm run visual:evidence` failed on the missing script, and the loading-story test failed importing its absent component. GREEN: focused fixture/loading tests 2/2; static Storybook build and preview; canonical evidence run 1/1 with 12 screenshots across mobile-375, tablet-768, and desktop-1280, zero console/page errors, and a PASS index at `docs/ring-running-dev-cycle-frontend/visual-evidence/3.4.5/`. The final capture used `RING_UNIT_ID=3.4.5`, `RING_EVIDENCE_DATE=2026-09-29`, and `RING_EVIDENCE_BASE_URL=http://host.docker.internal:6006` against the built Storybook preview; `console-report.json` records every console/page message (none in the final run). Mobile partial-year, tablet unconfigured, desktop configured, and mobile loading screenshots were inspected for visible content and clipping. The first development-server capture exposed a cold Vite optimization error; a built static preview eliminated that nondeterminism. A later invalid-year story was corrected to show the actual request-loading status.
- Final checks: full web suite 111/111 across 22 files, focused annual Playwright 1/1 at 1280/768/390/375px, web and E2E typechecks, harness TypeScript check, production web build, Storybook build, English-only check, and `git diff --check HEAD` passed. Database-backed tests ran only in disposable Compose project `in-cash-out-visual-345` with volume `in-cash-out-visual-345_postgres_data`; no command migrated or seeded the active household database. Task 3.4.5 remains unchecked and Epic 3.4 remains Doing pending user review of the evidence.

## 2026-09-29 — Phase 3.4.6 investment date and snapshot guards

- Enforced the approved `America/Sao_Paulo` current-date boundary in investment opening and movement contracts. Added forward-only migration `0018_investment_date_guards.sql` with PostgreSQL `BEFORE INSERT` guards; migration `0017_investments.sql` remains unchanged.
- Reworked the investment ledger GET to retrieve the visible opening, history page, and consolidated balance in one SQL statement. The current balance includes only completed movements after the opening date through Brazil-local today; legacy future-dated rows remain visible in history but do not affect the current balance.
- TDD RED: the contract accepted a future opening, PostgreSQL inserted a future opening (`rowCount: 1`), and the API returned 201 instead of the expected 400. GREEN: contracts 5/5, disposable database investment plus migration tests 11/11, and the complete web suite 112/112. The database workspace suite excluding `seed.integration.test.ts` passed 11 files / 39 tests; the seed test requires the local GoTrue service and failed to resolve `auth` because that service was not started in this isolated test run.
- A dashboard API fixture now uses only historical investment movements and verifies carry-forward across later dashboard months under the future-date rule. API integration also inserts a legacy future row with its new guard temporarily disabled in the disposable database; GET returns it in history and leaves the current balance unchanged. Full workspace typecheck passed; `docker compose ... build web` completed the optimized Next.js production build, TypeScript validation, and 36 static pages; the isolated production web container returned HTTP 200 from `/api/health`. The repository English-only check and `git diff --check` passed. A separate generic tooling-image `npm run build` could not create `apps/web/.next` due to the image's root-owned source copy; no existing build artifacts or repository configuration were changed to work around that, and the production Docker build passed. The complete database workspace suite was not run with GoTrue, so `seed.integration.test.ts` remains excluded in this checkpoint; the other database tests passed in the disposable Compose database.

## 2026-09-29 — Phase 3.4.7 annual investment stock one-pass calculation

- The annual API now calls one domain calculation for the twelve investment month-end points. The domain validates the opening and each movement once, nets completed changes by date, orders those dates once, and advances the balance through the year. Reversed movements remain ineffective; pre-opening points stay null; December remains the consolidated year-end investment stock. Flow calculation and filters are unchanged.
- TDD RED: the new annual domain test failed 1/5 with `TypeError: calculateAnnualInvestmentBalances is not a function` before production edits. GREEN: focused annual domain 9/9 and investment dashboard API integration 1/1. Full domain 63/63, contracts 84/84, and web 112/112 passed. Domain, contracts, and web typechecks, production Docker web build (36 static pages), English-only, and diff checks passed. Focused annual domain coverage was 90.69% statements, 89.87% branches, 100% functions, and 97.26% lines.
- Exact twelve-point domain parity was checked against the existing monthly calculator for opening, month-end inclusion, same-day netting, reversal, and carry-forward; no-opening and safe-cent guards were checked separately. A deterministic operation-count test showed 120 date reads for 120 movements across twelve annual outputs. Tests used disposable Compose project `in-cash-out-investment-347` and its dedicated PostgreSQL volume. No active household database, workbook rows, UI, or investment write/history path was changed. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable, so stock reconciliation remains unavailable. Task 3.4.6's independent review gap remains incomplete; the user approved Task 3.4.7 and continuation with that gap documented.

## 2026-09-29 — Phase 3.4.8 bounded investment write validation

- Added forward-only migration `0019_bound_investment_balance_validation.sql` to replace the deferred investment daily-balance function without changing its trigger, locking, RLS bypass, audit, or daily-end net-balance rule. It derives the balance before the changed date from the immutable opening and completed ledger rows, then groups and checks only affected dates. The server helper uses the same boundary for API movement creation and reversal; no cache or new accounting source was introduced.
- TDD RED: the new investment database test inserted 120 synthetic prior dates and proved a later deficit still returns SQLSTATE `23514`, then failed because the existing function did not contain the pre-date and affected-date predicates. GREEN: focused investment database 6/6 and investment API integration 32/32. The test measured 121 baseline daily groups versus 1 affected group for a late write; the 120 prior ledger rows still require an exact aggregate. This count measures daily grouping work, not total rows read or wall-clock speed.
- Full database suite excluding GoTrue-dependent `seed.integration.test.ts` passed 11 files / 40 tests. Full web 112/112, domain 63/63, contracts 84/84, all-workspace typecheck, production Docker web build with 36 static pages, English-only, and diff checks passed. Verification used disposable Compose project `in-cash-out-investment-348` with a dedicated PostgreSQL volume; no active household database was accessed. The generic migration guidance's DOWN-path check could not be run because this project's migration runner supports only forward migrations. The user approved Task 3.4.8 and authorized continuing with the known review gap documented; Task 3.4.9 is in progress.

## 2026-09-29 — Phase 3.4.9 paginated investment balance read measurement

- Measured the exact existing investment GET statement with `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` under the application role and member claim. A synthetic disposable ledger with 20, 200, then 1,000 effective movements gave balance-branch scans of 20, 200, and 1,000 rows on both first and deep pages. At limit 5, the history branch read 20/6/6 rows on first pages and 4/4/4 on deep pages; its small-ledger first page used a sequential scan, while the larger pages used index or bitmap scans. Every response returned the exact complete-ledger balance; a new movement caused the next read to return 1,001 cents.
- Retained the single-statement GET unchanged. Page rows cannot determine an exact balance from effective movements outside the page; a query-only rewrite offers no safe reduction in full-ledger balance work. Therefore there are no revised-plan counts or claimed speedup. The one-statement snapshot, current Brazil-local date cutoff, household scope, and financial rules remain intact. The test records deterministic row counts rather than gating on timing or plan choice. These synthetic results do not establish production latency.

## 2026-09-29 — Epic 3.4 review follow-up: synthetic fixture and visual evidence

- Replaced every amount in `apps/web/test/fixtures/dashboard-reconciliation.json` with newly generated synthetic integer cents and marked the fixture as `synthetic_reconciliation`. The existing aggregate formula relationships remain covered within one cent; no workbook values or identifiers were read or copied for this update. Historical log entries above describe the earlier source comparison and are not claims about the current fixture.
- Storybook visual cases now render one unique visible state marker each, and the evidence harness requires that marker to appear exactly once, visibly, with the expected text before capture. Renamed the loading-only capture to `LoadingOnly`; it continues to render only the dashboard loading display, not an error.
- Clarified source limits across characterization and Epic 3.4 documentation: named Investment contributions exist, but complete dated movement/valuation history needed to reconstruct historical closing balances is unavailable; Vault history is unavailable. Updated the 3.4.5 evidence index label to loading-only and documented that its stock images show application ledger states rather than workbook stock reconciliation.
- TDD RED: the fixture regression rejected the prior non-synthetic provenance marker, and the loading-story regression failed because the visible state marker was absent. GREEN: focused fixture/loading tests passed 4/4. A fresh static Storybook build succeeded, and the visual evidence harness passed 1/1 with all 12 state/viewport captures and zero console/page errors. Web typecheck, repository English-only check, and `git diff --check` passed.
- Verification used the tooling and Playwright containers only. It did not connect to a database, open the source workbook, or change household data. Temporary Storybook/evidence outputs were removed after verification; no files were staged or committed.
- The focused measurement passed 1/1; the full web suite passed 113/113. Web typecheck, production Docker web build (36 static pages), English-only, and diff checks passed. The test runner used only disposable Compose project `in-cash-out-investment-349`, its dedicated PostgreSQL volume, and explicit `DATABASE_URL` and `APP_DATABASE_URL` overrides. The active household database was not accessed. Task 3.4.9 is ready for user review; the previously accepted independent-review gap is still incomplete, and final Epic 3.4 review has not begun.

## 2026-09-29 — Epic 3.4 review-fix integration and evidence traceability

- Completed the review-fix mini-plan: monthly/annual dashboard reads use consistent snapshots and bounded repayment periods; investment amount entry accepts the selected locale and marks retained data as stale after refresh failure; reconciliation fixture data is synthetic-only; visual captures require unique visible state markers; and Investment/Vault history limitations are stated accurately.
- Fix-pass code, logic, and security reviewers completed. The former fixture privacy concern is resolved; logic and security reported no findings. Code review identified stale loading screenshot links after the state was renamed. Rebuilt Storybook from current source in a disposable Playwright container with its own isolated `node_modules` volume, regenerated the 12 viewport/state captures, and linked the three loading-only images by their actual names. The three older `loading-or-error` files remain untouched and are no longer referenced.
- Verification: the visual evidence harness passed 1/1 across 12 captures at 375px, 768px, and 1280px with zero console/page errors. Previously completed integrated checks passed: web tests 119/119 across 22 files, all-workspace typecheck, production Docker web build with 36 static pages, English-only check, and staged/unstaged whitespace checks. The fresh Storybook production build also completed successfully; it emitted only the documented client-directive and chunk-size warnings. No database service was used or modified for this follow-up; the active household database was not accessed. No files were staged, committed, or pushed.

## 2026-09-29 — Epic 3.4 checkpoint approval

- The user approved Epic 3.4 after reviewing its implementation, integrated verification, visual evidence, and closed review findings. Epic 3.4 is complete and Epic 3.5's dependency gate is unblocked. Phase 3 remains in progress; no Epic 3.5 implementation was started in this approval update.

## 2026-09-29 — Epic 3.5 closing plan and account-balance decisions

- Recorded the user's approval for confirmed dated opening snapshots per account; effective account posting rules for ordinary income/expenses, credit-card liabilities and payments, paired transfers, and approved Vault/Loans/Investment movements; and corrections through audited postings rather than editing the opening snapshot. Reopen authority is the existing active household `administrator` role; member, revoked-membership, and cross-household attempts must be denied.
- The user confirmed the account opening snapshot is an end-of-day balance. Only effective postings strictly after its as-of date count. The financial characterization is the source of truth for this rule.
- Expanded Epic 3.5 into eleven sequenced implementation tasks covering opening snapshots, append-only account postings, special movement integration, close preview, carryover, immutable revisions/reopen, mutation guards, and localized UI/E2E. Added task-level context and acceptance criteria; kept Phase 3 in progress. Historical account balances in the workbook remain unavailable for inference or reconciliation.
- Documentation checks: `docker compose --profile test run --build --rm --no-deps migrate npm run check:english` passed. `git diff --check` passed for tracked changes. Host Node.js is unavailable, so the English-only check ran through the existing Compose tooling image. No application code changed and runtime tests were not applicable to this documentation/planning checkpoint. No migration or seed ran against a database; the active household database was not accessed. No files were staged or committed.
- Independent plan review identified date-boundary write handling, unsupported account treatment, overly broad task sizing, and carryover series identity. The living plan now blocks closing until every account is classified and confirmed, splits transfer and mutation-guard work into bounded tasks, and requires carryover provenance/generator uniqueness without consuming a second recurrence slot or installment number. The user resolved decision 30 by choosing to reject effective account movements dated on or before the account's opening snapshot; the characterization and acceptance tests now state that rule. No application implementation has started.

## 2026-09-29 — Task 3.5.1 account opening snapshots pending review

- Added forward-only migration `0020_account_opening_snapshots.sql`: nullable balance class preserves legacy accounts as unclassified, and each account can receive one immutable confirmed opening with integer-cent amount, Brazil-local as-of date, actor, timestamp, household scope, RLS, and audit. An undated legacy `opening_balance_cents` is not a verified balance. The account list shows it as unavailable until an administrator confirms the snapshot. New account setup asks for an explicit class, amount, and date; legacy accounts have a classification and confirmation form. The accounts API exposes the confirmed snapshot separately and documents the route in OpenAPI.
- Kept the one ledger design: opening snapshots have no correction action yet. Task 3.5.2 will add the shared append-only posting ledger and audited correction path, then enforce payment-method/account pairing and reject effective account movements dated on or before the snapshot. No posting or monthly close behavior was added in this task.
- TDD RED: the new contract test failed because `balanceClass` was rejected; a later API test failed because changing a confirmed class returned 500 instead of 409. Both passed after implementation. The first disposable database run failed authentication because Compose inherited local `.env` values; it did not migrate or seed any active database. Subsequent verification used explicit credentials and URLs in isolated Compose project `in-cash-out-351b` with dedicated `in-cash-out-351b-postgres-data` volume and host port `55440`.
- GREEN: contracts 85/85, web 121/121, database integration excluding GoTrue-dependent seed 41/41, all-workspace typecheck, English-only check, and optimized production web Docker build (36 static pages) passed. The seed suite was not run because this checkpoint did not start a disposable GoTrue service. No active household database was accessed. Independent review and the user checkpoint remain pending; no files were staged, committed, or pushed.

### Independent review fixes for Task 3.5.1

- The direct database-write race was reproduced before the fix: an uncommitted snapshot INSERT allowed a concurrent account-class UPDATE to return `changed` rather than wait. The snapshot trigger now locks its parent account row before reading the class. A deterministic test observes PostgreSQL's `Lock` wait event, commits the snapshot, and verifies the waiting reclassification fails with SQLSTATE `23514`. This lock ordering matches the account update path and serializes direct database clients as well as the API.
- Removed `openingBalanceCents` from the account-create contract and API write path, the public account DTO, and OpenAPI. Existing legacy values remain in the database only and are never presented as verified balances. The account POST rejects an undated opening amount; the separate dated confirmation remains required.
- Credit-card liability snapshots reject negative cents in both API and database; zero and positive amounts pass. No sign restriction was added for asset openings. Added explicit account-opening forced-RLS inventory and runtime tests for active member read, administrator insert, revoked access, cross-household access, actor spoofing, and update denial.
- TDD RED evidence: contract accepted an undated opening; the API DTO exposed `openingBalanceCents`; the database accepted a negative card opening; and the direct concurrency test returned `changed` before the opening commit. Focused GREEN: schema 12/12, RLS 6/6, contracts resource 5/5, account API 2/2. Full GREEN: database 43/43 excluding the GoTrue-dependent seed suite, contracts 85/85, web 121/121, all-workspace typecheck, English-only check, optimized production web Docker build, and staged/unstaged diff checks. An initial parallel database-test attempt hit a PostgreSQL catalog `tuple concurrently updated` setup error while several suites created/migrated separate databases simultaneously; the prescribed sequential database suite passed. All database checks used isolated Compose project `in-cash-out-351b`, its dedicated volume and explicit `DATABASE_URL`. The active household database was not accessed; independent review remains pending after these fixes.
- Final input review found JavaScript accepted the string `0000-01-01` while PostgreSQL date semantics differ. Added a contract regression and API integration assertion for HTTP 400, observed the contract RED (`expected false, received true`), then rejected year `0000` in the date schema. Contracts 85/85, web 121/121, all-workspace typecheck, English-only, optimized production web Docker build, and staged/unstaged diff checks passed again in the isolated Compose project. The database migration and its 43/43 suite were unchanged by this input-only fix. Independent code and security reviews now pass; Task 3.5.1 awaits user approval before continuing.
- The user approved Task 3.5.1 on 2026-09-29. Task 3.5.2 may now begin, but decision 31 records the still-open effective-date rule for paid ordinary transaction account postings; no posting implementation will precede that answer.
- The user confirmed on 2026-09-29 to retain the complete previously approved monthly-closing scope rather than defer account balances and ledger. Implementation may be grouped into fewer review batches for efficiency, but no approved guarantees or behavior are removed.
- The user approved `settled_at` as the effective account-ledger date for paid ordinary transactions; competence continues to determine ordinary report period. This resolves characterization decision 31 and unblocks the grouped account-ledger batch (plan Tasks 3.5.2–3.5.4).
- The account-ledger checkpoint is being executed sequentially: Task 3.5.2 ordinary paid income/expense effects first; then Tasks 3.5.3 paired transfers and 3.5.4 special-movement integrations. The legacy `type='transfer'` Pix-outflow path remains untouched in Task 3.5.2; transfer treatment is reserved for its explicitly scoped task so the legacy Pix indicator is not changed accidentally.

## 2026-09-29 — Task 3.5.2 ordinary account postings locally verified

- Added one append-only, household-scoped `account_postings` ledger with forced member-read RLS, application-role write denial, source revision uniqueness, reversal links, actor and audit history. Paid ordinary income increases an asset account, paid ordinary expense reduces one, and a paid credit-card purchase increases the card liability. The effective date is the Brazil-local `settled_at` date; accounting competence remains independent. Planned/pending transactions and legacy Pix `type='transfer'` rows make no postings in this task.
- A confirmed dated opening and matching account class are required for paid ordinary effects. The posting date must be strictly after the opening's end-of-day snapshot date. Financial corrections and cancellations append exact compensating postings; retrying an unchanged transaction creates no duplicate. Existing paid transactions after a newly confirmed opening are reconstructed idempotently without replaying rows on or before the opening. Transaction identity/household cannot be changed to evade reversal. A deterministic concurrency test exposed a race between opening backfill and a paid edit, then passed after the trigger locked affected accounts before reading the snapshot and prior postings.
- TDD RED: the initial posting test failed because the table did not exist; the legacy reconstruction test failed with no posting; an API missing-account test returned 500 instead of 400; the paid ordinary contract initially accepted a missing account; the synthetic seed initially failed the new verified-opening requirement; and the concurrent edit initially failed to see the uncommitted opening. Each passed after its corresponding implementation.
- GREEN in disposable Compose project `in-cash-out-account-352t` with its dedicated PostgreSQL volume and explicit test-only database URLs: database integration 53/53 across 12 files (excluding the GoTrue-dependent seed suite), web 121/121 across 22 files, contracts 85/85 across 11 files, all-workspace TypeScript typecheck, English-only check, and `git diff --check HEAD`. The posting integration suite covers a repeated synthetic seed without a running GoTrue server. No active household database was accessed or migrated; no files were staged, committed, or pushed.
- Limitations: the separate GoTrue-dependent seed integration suite was not run. Previously paid ordinary rows without a linked account cannot be assigned an account safely by inference; a later close-preview task must surface and block those until resolved. Tasks 3.5.3 paired transfers and 3.5.4 patrimonial movement effects, followed by the grouped independent review and user checkpoint, remain pending. Neither monthly close nor mutation guards were implemented in this batch.

### Task 3.5.2 independent review follow-up (in progress)

- A focused API regression first failed because successful settle, confirm, and cancel responses omitted `paymentMethod`, while create/list/update returned it. Added the missing database column to each `RETURNING` projection and asserted the value on settled, confirmed, and cancelled responses.
- GREEN: focused settle/cancel and planned-confirmation integration tests passed 2/2; the full web suite passed 121/121 across 22 files in the test Compose environment. The test harness created disposable databases; no active household data was accessed.
- The user approved rejecting paid `settled_at` values after the Brazil-local current date and an administrator-only audited account/payment-method correction for incompatible unposted legacy rows before opening confirmation. The correction preserves all other financial fields and linked series IDs; a verified compatible target posts under the normal rules, and an unverified target waits for opening backfill.
- TDD RED: the contracts accepted future settlement values; PostgreSQL accepted a direct future paid insert; a member legacy correction failed with the wrong guard instead of the expected permission denial; and an administrator correction also failed before opening. The API test additionally exposed synthetic future-paid fixture dates and a future-value request that was expected to fail for its old status instead of date validation. Tests now use Brazil-local today for completed samples while keeping accounting competence independent.
- GREEN: account-posting database tests 12/12, complete database integration excluding the GoTrue-dependent seed suite 55/55 across 12 files, resource API integration 37/37, full web 122/122 across 22 files, contracts 87/87 across 11 files, all-workspace typecheck, production Docker web build (36 static pages), English-only check, and `git diff --check HEAD` passed. The API correction flow verified member 403, administrator success, before/after audit values, opening confirmation, and one correct backfilled posting. All tests used disposable database state; the active household database was not accessed.
- The separate seed integration suite still requires GoTrue and was not run. The previous missing-account legacy rows still require an explicit user-selected account and will remain a close-preview blocker; no account is inferred. Grouped independent review of Tasks 3.5.2–3.5.4 and the user checkpoint remain pending; no files were staged, committed, or pushed.

## 2026-09-29 — Task 3.5.3 paired account transfers locally verified

- Added forward-only migration `0023_account_transfers.sql` and dedicated household-scoped persistence for paired asset transfers and credit-card bill payments. Paid asset transfers post a negative source and equal positive destination; card-bill payments post a negative funding asset and negative card liability. Planned/pending transfers have no account effects. Effective posting requires distinct active verified accounts of the applicable balance classes, an effective date strictly after both opening snapshots, and an existing Brazil-local date. Both legs and their audit events commit or roll back together. Paid transfers can only be reversed with a reason; reversal appends exact compensating legs while the original record remains immutable in history. Legacy Pix `transactions.type='transfer'` is unchanged.
- Added idempotent household-scoped list/create/settle/reverse API routes, OpenAPI paths, a localized transfer/card-payment form with recent transfer history on Accounts, and contract/database/API/UI tests. A card-bill payment adds no ordinary transaction and does not affect ordinary income, expenses, or result.
- TDD RED: the transfer contract/module, database relation, and API route were initially absent. Focused database tests then caught and verified a cancelled-transfer no-op/reversal guard. GREEN: contracts 89/89; paired-transfer database integration 3/3; complete database integration 58/58 across 13 files excluding the GoTrue-dependent seed suite; web 124/124 across 23 files; all-workspace typecheck; optimized production web Docker build with 37 static pages; English-only check; and `git diff --check HEAD` passed. The migration-history test now expects all 23 migrations and passed, including concurrent migration-runner coverage. The OpenAPI path-list test was updated for the new endpoints.
- All integration suites created disposable databases. No active household database was migrated, seeded, or queried. The GoTrue-dependent seed suite was not run. Task 3.5.4 remains; grouped independent review of Tasks 3.5.2–3.5.4 and the user's checkpoint remain pending. No files were staged, committed, or pushed.

## 2026-09-29 — Task 3.5.4 patrimonial account postings locally verified

- Added forward-only migration `0024_patrimonial_account_postings.sql`. Completed Vault contributions debit their source asset and withdrawals credit their destination asset; actual loan advances debit their source and repayments credit their destination; Investment contributions debit their source and withdrawals credit their destination. Investment valuation adjustments and planned Vault movements do not post. The source mutation, account posting, and audit history share one database transaction. Each reversal or cancellation appends the exact opposite signed posting once without changing the original row.
- Posting requires an active, classified asset account with a confirmed opening strictly before the movement's effective date. The loan repayment date uses the Brazil-local `paid_at` date. Existing linked source rows after a confirmed opening are reconstructed during migration or when an opening is later confirmed; original and reversed rows retain posting history, source actors are copied when audit records have them, and repeated reconstruction does not duplicate postings. Account links are never inferred, and legacy Pix transfer rows remain outside the account ledger and ordinary totals. A direct completed Vault transition to cancelled is rejected because it would otherwise leave an unbalanced posting.
- TDD RED: three focused source tests observed missing postings; a later regression showed a completed Vault movement could become cancelled while retaining its debit; and the upgrade test found no posting for an existing post-opening movement. GREEN: focused patrimonial database tests 7/7; full database integration 65/65 across 15 files excluding the GoTrue-dependent seed suite; web 124/124 across 23 files; contracts 89/89; domain 63/63; all-workspace typecheck; English-only check; production Docker web build with 37 static pages; and `git diff --check HEAD`.
- Verification used isolated Compose project `in-cash-out-account-354`, its dedicated PostgreSQL volume, and disposable per-suite databases. The active household database was not accessed or migrated. The seed integration suite was excluded because GoTrue was not started. No files were staged, committed, or pushed. Grouped review and user checkpoint for Tasks 3.5.2–3.5.4 remain pending; Task 3.5.5 was not started.

## 2026-09-29 — Transaction workspace navigation cleanup

- Simplified primary navigation by grouping Recurring, Installments, and Food under the Transactions workspace. Added a responsive secondary navigation for those existing views; only the current destination receives the active underline. Removed Categories from primary navigation while keeping category filtering and quick add/remove management inside the transaction workspace. Existing routes and stored category data remain intact.
- TDD RED confirmed the navigation model and inline category manager were missing. GREEN: focused UI tests passed; full web suite passed 128/128 across 24 files; all-workspace typecheck, English-only check, production Docker web build, and `git diff --check HEAD` passed. No financial rules, APIs, migrations, or production infrastructure were changed. The active household database was not accessed. No files were staged, committed, or pushed.

## 2026-09-29 — Task 3.5.5 monthly-close preview locally verified; user approved 2026-09-30

- Added pure account-balance calculation from immutable end-of-day opening snapshots and signed postings through the selected competence end. Same-date postings net before overflow validation, reversal effects use their persisted sign, and negative asset balances remain permitted. The read-only household preview returns account class, opening identity/date/amount, verified balance or explicit setup blocker, and all four ordinary status buckets with item counts. Paid legacy ordinary rows without an account and planned/pending rows block readiness. The shared monthly dashboard calculation supplies ordinary paid totals and Vault, Investment, loan-receivable, and paid Food figures; the Food limit is read from the selected competence and does not roll over. The dedicated localized preview is linked from the monthly dashboard, with no new primary-navigation item.
- TDD RED: `account-balance.test.ts` failed with `Cannot find module '../src/account-balance.js'`; the contract failed with `Cannot find module '../src/monthly-close.js'`; the API integration suite failed with `Cannot find module '../../src/app/api/v1/monthly-close/preview/route.js'`; and the component suite failed with `Cannot find module '../../src/components/monthly-close-preview.js'`. A later API assertion failed because the opening object lacked its snapshot `id`. Each passed after implementation. The first integration attempt used local `.env` database credentials against the isolated sample-credential PostgreSQL container and failed authentication before test setup; rerunning with the explicit disposable database URL passed. The production build caught a contract-relative `.js` import that Turbopack could not resolve; the preview query contract now declares its own two request fields, so both NodeNext typecheck and Turbopack resolve it.
- GREEN in isolated Compose project `in-cash-out-close-355` with dedicated `in-cash-out-close-355-postgres` volume and host port `55475`: focused domain 4/4, contract 1/1, component 2/2, and API 2/2; complete domain 67/67, contracts 90/90, and web 132/132; all-workspace typecheck; English-only check; optimized production web Docker build with 39 static pages; `git diff --check HEAD`; and production web `/api/health` returning HTTP 200 in an isolated container. Focused account-balance coverage: 79.31% statements, 78.57% branches, 100% functions, 95.45% lines. The integration suite created and migrated only disposable per-test databases. The active household database was not accessed, migrated, or seeded; no files were staged, committed, or pushed.
- Limits: the current PostgreSQL class constraint prevents an unsupported class from being stored, so its preview blocker is defensive; reachable missing class/opening and later-opening cases were integration tested. No authenticated browser viewport test or live household/workbook reconciliation was performed. This task did not add close state, a migration, carryovers, status mutations, or close/reopen behavior. Task 3.5.6 remains unstarted pending user review.
- Independent review: financial-logic and security reviews passed. Code review's unnecessary pre-opening posting reads were removed by joining the confirmed opening and filtering to later dates; the changed SQL received a separate passing re-review. Focused account-balance 4/4, monthly-close contract 1/1, preview UI 2/2, all-workspace typecheck, English-only check, and `git diff --check HEAD` were rerun after that change. The preview intentionally includes soft-deleted accounts because the approved scope covers every household account and deletion preserves its ledger; this can leave an unconfirmed archived account as a readiness blocker. Before implementing persistent closing, determine how archived accounts can be repaired or whether their balances should be excluded under an explicitly approved rule. User approval of Task 3.5.5 remains pending.

## 2026-09-30 — Local PostgreSQL identity cleanup

- Removed the retired project branding from the ignored local environment file while preserving its existing household data. Copied the stopped PostgreSQL 17 volume to a new `in-cash-out-local` volume, renamed the database and bootstrap role in the copy, updated the local environment settings, and switched the Compose PostgreSQL service to the copy.
- Retained the original volume unchanged as a rollback. During the identity cleanup itself, no schema migration, seed, truncate, reset, or financial-row query/update was performed. The local PostgreSQL, GoTrue, web, and worker containers are healthy; web and auth health endpoints returned HTTP 200.
- Repository search found no remaining old-name references in project files. The old volume name remains only on the preserved rollback volume. No files were staged, committed, or pushed.
- After the user reported the transaction-list loading error, PostgreSQL logs showed missing `account_opening_snapshots` and `account_transfers` relations in the copied schema. Applied the repository's pending migrations `0018`–`0024` through the normal migration service on the copied volume; no seed was run. The original rollback volume remains unchanged and application service health checks pass.

## 2026-09-30 — Task 3.5.5 approval and Task 3.5.6 start

- The user approved the read-only monthly-close preview checkpoint (Task 3.5.5) and authorized continuing sequentially. Phase 3 remains in progress; this approval does not approve Epic 3.5 or the phase as a whole.
- Began Task 3.5.6, limited to resolving close decisions and implementing linked, audited, idempotent carryovers. The grouped independent review of Tasks 3.5.2–3.5.4 remains required before the Epic 3.5 review checkpoint closes.
- The preview's known limitation remains: soft-deleted accounts are included as required by the approved every-account rule, so an archived account with no confirmed opening can block readiness. This checkpoint does not invent a repair/exclusion rule; that question must be resolved before persistent close behavior.
- No application changes, database changes, staging, commit, push, or PR are included in this approval log entry.

## 2026-09-30 — Task 3.5.6 carryover schema slice

- Added migration `0025_monthly_close_carryover_links.sql` with household-scoped carryover links, source/child uniqueness, immutable history, actor validation, and recurrence/installment provenance constraints. The `carried_over` source retains its original occurrence identity; a child cannot consume another recurrence/installment slot.
- TDD RED: the initial four integration cases failed because `transactions_status_check` rejected `carried_over`; a later forged-actor case failed because the database accepted the wrong actor. GREEN: focused schema suite passed 6/6, and database integration passed 71/71 across 16 files excluding the GoTrue-dependent seed suite. All-workspace typecheck, English-only check, and diff checks passed.
- Tests ran only in disposable databases under isolated Compose project `in-cash-out-close-356`, dedicated volume, and host port 55436. No active household database was accessed, migrated, or seeded. No files were staged, committed, or pushed.
- Independent schema/code and security reviews passed. Financial-logic review identified two medium findings for the next API slice: the preview must handle the new source status without crashing, and the API must lock/capture the actual pre-transition source status and atomically write it with the child/link. These are being addressed before the carryover API can be accepted.
- This entry records the initial schema-only sub-slice. The later API/domain entry and Task 3.5.6 verification record supersede this intermediate status.

## 2026-09-30 — Task 3.5.6 carryover API/domain slice

- Added authenticated `POST /api/v1/monthly-close/decisions` supporting confirm, pay, cancel, and carryover decisions. The route locks the source, derives its actual original status server-side, and atomically writes the status change, destination child, and immutable carryover link/audit. Idempotent retries return the existing decision. The source's recurrence/installment identity remains unchanged; a child does not receive a second series slot or sequence number.
- Fixed preview handling so `carried_over` source rows are not indexed as one of the four approved status buckets or counted as a blocker; the child appears in its destination competence. Transaction history supports filtering for `carried_over`, while ordinary create/update contracts reject it. OpenAPI and strict contracts were updated.
- TDD RED/GREEN: preview regression failed at HTTP 500 and passed at 200; missing decision route and schema produced expected RED; missing OpenAPI path and rejected history filter also produced expected RED. GREEN: focused API tests 8/8 and contracts 40/40; these cover pending confirmation still blocking close, payment/cancellation, household isolation, server-derived certainty, retry, rollback, audit, recurrence/installment provenance, and generator uniqueness. All-workspace typecheck, English-only check, and `git diff --check HEAD` passed.
- Independent code, financial-logic, and security reviews passed with no actionable findings. Review confirmed the source is excluded from source competence totals and the child appears only in the destination competence, with no duplicate recurrence/installment slot.
- Integration tests used only disposable databases in isolated Compose project `in-cash-out-close-356`, with explicit project network, volume, and database URL. The existing local PostgreSQL volume was only identified via read-only Docker metadata; its running container was not stopped/recreated, and its database contents were not queried, migrated, or seeded. No files were staged, committed, or pushed.
- At the time of this API slice, the localized decision UI and integrated tests were still pending; this is a historical status note, not the current Task 3.5.6 state.

## 2026-09-30 — Task 3.5.6 carryover schema slice

- Added forward-only migration `0025_monthly_close_carryover_links.sql` for the `carried_over` source status and one immutable, audited, household-scoped source-to-child link. The link stores the original status, due date, amount, next competence, actor, and original recurrence or installment occurrence identity. Database validation rejects cross-household links, term mismatches, forged actor IDs, duplicate source/child links, and a second occurrence slot; carried sources and links cannot be updated or deleted.
- TDD RED: all four initial schema tests failed because `transactions_status_check` rejected `carried_over`. A later actor-identity test failed because an authenticated member could insert a link attributed to another user. GREEN: all six focused schema tests and the database suite excluding the GoTrue-dependent seed test passed, 71/71 across 16 files. Database typecheck, English-only check, and `git diff --check HEAD` passed. The migration-history expectations now include migration 0025.
- Verification used isolated Compose project `in-cash-out-close-356`, dedicated PostgreSQL volume and host port 55436, and disposable per-suite databases. The active household database was not queried, migrated, or seeded. This duplicate schema recap reflects an intermediate state and is superseded by the API/UI/integration entries and current Task 3.5.6 status above. No files were staged, committed, or pushed.

## 2026-09-30 — Task 3.5.6 local verification and review checkpoint

- The user-approved Task 3.5.5 preview checkpoint was completed and approved on 2026-09-30. Task 3.5.6 implements linked, audited, idempotent carryovers plus confirm/pay/cancel decisions and localized UI. Phase 3 and Epic 3.5 remain in progress.
- Focused carryover schema integration passed 6/6 in isolated Compose project `in-cash-out-close-356`. Focused monthly-close decision integration passed 5/5 in isolated project `in-cash-out-close-356b`; coverage includes planned carryover, status preservation, source exclusion, destination inclusion, and totals without duplication.
- Web unit/component tests passed 105/105 across 23 files, excluding integration files; contracts passed 94/94 across 13 files; domain passed 67/67 across 9 files; all-workspace typecheck passed. These stages ran in disposable Node containers without a database attached. `npm ci` installed 246 packages with zero reported vulnerabilities.
- The attempted full database integration command did not reach Vitest and produced no test counts; it exited after dependency installation. No database operations are known from that attempt. No further database suite was started. Final validation did not touch the active household database or the old `in-cash-out-close-356` project. The dedicated 356b project is disposable test infrastructure and remains separate.
- Independent code, financial-logic, security, and contrarian reviews found no remaining actionable Task 3.5.6 issue. The carryover source/destination totals and planned-state behavior were explicitly asserted. English-only and diff checks were rerun after this documentation update; see the final checkpoint output.
- Limitations: the entire database suite has no result from this run; no authenticated browser E2E close lifecycle was run. Persistent close/reopen and mutation guards remain future Tasks 3.5.7–3.5.11. No files were staged, committed, pushed, or deployed.
- Pause for user review here. Do not begin Task 3.5.7 until the user approves Task 3.5.6.

## 2026-09-30 — Task 3.5.7 local verification and review checkpoint

- The user approved continuing from Task 3.5.6 to Task 3.5.7. This approval applies to the current checkpoint only; Epic 3.5 and Phase 3 remain in progress.
- Added migration `0026_monthly_close_revisions.sql` with immutable, household-scoped monthly-close snapshots keyed by household, competence, and revision; append-only administrator reopen events; actor checks; RLS; and audit events. The API exposes close, reopen, and revision history. Reopening preserves its prior snapshot, and a subsequent close appends the next revision.
- Independent logic review found a stale-snapshot authorization race: an administrator revoked while waiting on the competence lock could still reopen with HTTP 200. TDD RED reproduced the issue. The application now acquires a session advisory lock before starting `REPEATABLE READ`, performs authorization and reads under that fresh transaction, keeps the lock through commit/rollback, and releases it in `finally`. The regression now denies the revoked administrator with HTTP 404 and creates no reopen event.
- Deterministic integration tests hold the competence lock until both duplicate close requests and both duplicate reopen requests are confirmed waiters for that exact lock. After release, each pair returns 201/409 or 200/409 respectively, with exactly one revision/event. Focused monthly-close schema and API tests passed 4/4 across two files.
- Full web suite passed 157/157 across 25 files. Database integration passed 72/72 across 17 files, excluding the GoTrue-dependent seed test. Contracts passed 96/96 across 13 files; all-workspace typecheck passed. The final lock-filter test adjustment was revalidated by the focused monthly-close API tests, 3/3.
- Security review found no remaining actionable finding; code and logic re-reviews confirmed the corrected locking behavior. Query paths were reviewed directly: close/reopen history lookups use the unique household/competence/revision index and reopen joins use unique household/revision keys; preview posting reads use the household/account/date index. The English-only check and `git diff --check HEAD` passed after this log entry.
- Tests used only disposable per-suite databases through isolated Compose project `in-cash-out-close-356b`. The active household database and old `in-cash-out-close-356` project were not accessed. No E2E lifecycle, closed-period mutation guards, deployment, staging, commit, push, or PR are included. Tasks 3.5.8–3.5.11 remain pending. Pause for user review before Task 3.5.8.

## 2026-09-30 — Task 3.5.8 local verification and review checkpoint

- Added shared, transaction-scoped competence guards for ordinary transaction create/edit/delete/confirm/settle/cancel, immutable account-opening confirmation, and Food-budget writes. Guards use the same advisory-lock keys and lock order as monthly close/reopen. Transaction edits lock and re-read the row and check both old and new competences; account openings serialize with closes and reject snapshots that would change a still-closed month.
- The write-path inventory is recorded in the Phase 3 plan. Transaction reversals and imports have no route and were not invented. Legacy account corrections use the guarded transaction PATCH; account-opening snapshots remain immutable. Recurrence/installment/worker writes and other patrimonial/account balance paths remain assigned to Tasks 3.5.9 and 3.5.10.
- Closed-competence failures return stable `competence_closed` problem codes, translated in the relevant forms through the shared language catalog. API integration assertions cover every in-scope path, affected source/destination competences, open and reopened periods, unrelated household/period isolation, stable response codes, unchanged records, no audit event for denied mutations, and an audit event for a permitted write.
- TDD RED: transaction creation and Food-budget update initially succeeded in a closed competence (201 and 200). GREEN: focused closed-period guard plus localized-error tests passed 6/6 after adding cross-competence and audit assertions. Full web tests passed 160/160 across 26 files before those final focused test additions; the final focused guard tests passed 2/2. All-workspace typecheck, English-only check, and `git diff --check` passed.
- Integration tests used the disposable `in-cash-out-close-356b` PostgreSQL project and per-suite databases. The active household database was not queried, migrated, or seeded. No schema migration, E2E lifecycle, staging, commit, push, or PR is included. Independent code, logic, and security reviews and the user's review checkpoint remain pending; Task 3.5.9 has not started.

## 2026-10-01 — Task 3.5.8 review and user approval

- Independent Luna code, financial-logic, and security reviewers reported no actionable findings for Task 3.5.8. The user approved the checkpoint on 2026-10-01. Task 3.5.9 is now authorized to begin; Epic 3.5 and Phase 3 remain in progress.

## 2026-10-01 — Task 3.5.9 implementation and local verification

- Added shared competence checks to recurrence creation, occurrence edits, series changes across eligible future occurrences, installment-plan creation/rebalance/cancel, and installment occurrence edits/rescheduling. Guards check all affected source and destination competences under the established monthly-close advisory-lock key/order. Existing completed and unrelated future series history remains untouched.
- Added migration `0027_recurrence_close_guards.sql` to guard worker generation and due promotion in the database. Generation reports a stable closed-period error without inserting into a closed competence, while duplicate retries remain idempotent even if the competence has since closed. Promotion serializes candidate competences in deterministic household/competence order, skips closed rows, and exposes promoted/skipped counts. The prior integer-return promotion entry point remains as a compatibility wrapper. Worker job results/logging surface closed-generation and promotion skip counts.
- The Phase 3 plan now includes the route/job write manifest. Tests cover closed/open cross-period rule edits, exact due-date equality, generated occurrences, preserved carryover slot/sequence, installment numbering and rescheduling, retry after a closed-period transition, worker restart, and mixed household isolation. The focused database test verifies closed rows remain planned while another household's open row is promoted.
- TDD RED evidence: recurrence occurrence edit against a closed source competence returned HTTP 200 rather than expected 409; direct recurrence generation in a closed competence created an occurrence instead of returning SQLSTATE P0002; and the worker rejected the closed error rather than resolving with observable skip counts. Each failure was captured before implementation. GREEN: full web package passed 163/163 across 26 files; database suite passed 73/73 across 17 files (excluding only the GoTrue-dependent seed integration); worker passed 11/11 across 4 files; domain passed 67/67 across 9 files; contracts package passed. The first full database run found a stale migration-history expectation (29 instead of 30) in a concurrency test, corrected for migration 0027, after which the complete included database suite passed.
- All-workspace TypeScript typecheck and English-only check passed. Focused API/database/worker results were also green before the full package runs. Coverage was not measured. `git diff --check HEAD` and final scoped diff inspection are recorded at the checkpoint.
- Runtime impact: route writes now acquire competence advisory locks and check the closed-period revision state; worker generation takes the matching transaction advisory lock, and promotion locks sorted candidate transaction rows before sorted competence advisory locks. This serializes these operations with close/reopen and may add lock wait during concurrent close activity. No UI strings were added.
- Tests/migrations ran only in disposable databases through isolated Compose project `in-cash-out-close-356b`; no migration, seed, or query targeted the active household database. No containers were stopped or removed. No files were staged, committed, pushed, or deployed. Independent code/logic/security review and the user review checkpoint are pending. Task 3.5.10 has not started; Phase 3 and Epic 3.5 remain in progress.
- Review findings were fixed before the user checkpoint. Migration `0028_recurrence_promotion_lock_order.sql` now locks the sorted candidate transaction rows before acquiring competence advisory locks and limits promotion to that locked candidate set, matching transaction-row mutation handlers and avoiding acquiring a competence lock while waiting on a row. A deterministic database regression failed under migration 0027 because the competence lock was already held while promotion waited on the row; it passes with migration 0028. Confirmed series edits now include an eligible occurrence due today in the guarded update. A web integration regression first showed the confirmed occurrence remained at 500 cents; it now verifies the updated amount and description. Re-verification passed: web 164/164 across 26 files; database 74/74 across 17 files excluding the GoTrue-dependent seed integration test; contracts 96/96 across 13 files; domain 67/67 across 9 files; worker 11/11 across 4 files; all-workspace typecheck and English-only check passed. Tests used only the dedicated `in-cash-out-close-356b` PostgreSQL container and disposable per-suite databases; the active household database was not queried or mutated. The user review checkpoint remains pending; no subsequent task has started.

## 2026-10-01 — Account transfer form styling

- The Accounts page transfer form now uses the shared resource-form field styling and a responsive four/two/one-column layout, with its save action using the primary button treatment. A component regression test asserts the form and button styling hooks; TDD RED confirmed they were absent before the change.
- Focused component test passed 1/1, web typecheck passed, English-only validation passed, and `git diff --check HEAD` passed. The production Docker build remains blocked by an existing unrelated resolver error in `packages/contracts/src/monthly-close.ts` (`./transaction.js` cannot be resolved); this UI change does not touch that module. No database was used for this UI fix.

## 2026-10-01 — Household workspace navigation

- Replaced the separate primary navigation entries for Accounts, Income, and Vault with one Household entry. The new Household page keeps Accounts, Income, and Reserve as distinct sections with in-page navigation; the existing direct routes remain available for compatibility.
- Extracted reusable section content from the existing pages so the combined view reuses the same forms, lists, and data behavior. Added English and Brazilian Portuguese labels and responsive section navigation.
- TDD RED confirmed the navigation and combined page behavior were missing; GREEN passed 11 focused tests, the full web suite (171 tests), web TypeScript validation, the repository English-only check, and `git diff --check`. The scoped web Docker build also passed and the local preview is available at `/household`.
- Only the web container was rebuilt. PostgreSQL retained the same running container and data volume; no migrations, seed operations, commits, pushes, or PRs were performed.

## 2026-10-01 — Household page layout refinement

- Replaced the long stacked Accounts, Income, and Reserve page with a compact segmented selector. The selected area is visually highlighted and inactive panels are hidden; they remain mounted so switching areas preserves unsaved form input and already-loaded data.
- TDD RED confirmed the combined page rendered all three areas without a selected state and inactive panels were not retained. GREEN passed the focused household page test, TypeScript validation, English-only check, and `git diff --check`. Browser verification confirmed selecting Income displays only its panel; the scoped web build passed.

## 2026-10-02 — Allow multiple PF income sources per participant

- Removed the database uniqueness limit that allowed only one PF income source per household participant. Participants may now create as many PF sources as they need; the existing source cards, household totals, and edit/remove actions continue to handle each record independently.
- Added migration `0029_multiple_participant_income_sources.sql`, which drops only the uniqueness index and preserves all existing income rows. The local migration runner applied pending migrations `0025`–`0029`; these are schema/function changes and did not seed or rewrite household financial data.
- TDD RED confirmed migration 0029 was absent. GREEN passed the migration safety test (1/1), all web component tests (89/89), web typecheck, the production Docker build, and `git diff --check`. No test suite wrote to the active household database. The web service is healthy after rebuild.

## 2026-10-02 — Link PF salary sources to PJ companies

- Added an off-by-default PF form toggle to link a salary source to an active PJ source, available in both create and edit flows. The selected company is shown on the PF card; the matching PJ card displays its remaining configured amount after linked monthly PF salaries are allocated.
- Added explicit same-household company-reference validation to the contracts, API, and PostgreSQL trigger. Existing sources remain unlinked until the user chooses a company; no financial data was inferred or rewritten.
- The Income configuration total now sums PF amounts and PJ remainders, counting a linked salary once. The approved example reconciles as `R$ 19.000,00 - R$ 4.450,00 + R$ 4.450,00 = R$ 19.000,00`. This configuration-only total does not change transactions or actual dashboard income formulas; negative remainders remain visible.
- Added migration `0030_pf_company_income_allocation.sql` and an explicit financial-characterization decision. The local Compose migration applied successfully; it adds only a nullable reference, FK, index, and validation trigger and does not update existing income rows. The web container was rebuilt and `/api/health` returned `{"status":"ok"}`.
- Verification passed: web component tests 91/91 across 20 files; contracts 96/96 across 13 files; focused migration-file tests 2/2; web, contracts, and database typechecks; production Docker build; repository English-only check; and `git diff --check`. Tests ran in Docker Node containers without connecting to PostgreSQL. No seeds or data-writing tests were run against the household database.

## 2026-10-02 — Keep PJ allocation details in the company card

- Kept the household total summary compact, showing only the PF total and remaining PJ total. Gross PJ amount and linked PF salary deductions remain in each company card alongside the remaining PJ amount. Company edit/remove actions stay aligned on wide layouts and adapt to a vertical layout on narrow screens.
- Regression coverage asserts the compact total summary and the company-card details. Focused income tests passed 5/5; web typecheck, English-only check, production Docker build, health check, and `git diff --check` passed. No database or real financial data was touched.

## 2026-10-02 — Income help tooltip and optional gross/deduction details

- Replaced the long income-summary note with a small accessible `?` tooltip that opens on hover and keyboard focus. Added optional gross and deduction fields for PF and PJ sources. Net remains manual by default; an explicit checkbox calculates gross minus deductions, with blank deductions treated as zero and negative results rejected. PJ cards show gross, deductions, net before PF allocations, linked PF salaries, and the remaining amount; PF cards show gross/deductions alongside configured net when provided.
- Added migration `0031_income_gross_deductions.sql` with nullable detail columns, a manual-by-default mode, and a check that enforces the automatic formula without updating source rows. The local Compose migration applied successfully; existing income rows were not updated. The web image was rebuilt and `/api/health` returned `{"status":"ok"}`. Unit and migration tests cover tooltip semantics, PF/PJ create contracts, automatic net arithmetic, summary details, and migration safety; integration coverage for API updates was added but not run against the household database. Web tests passed 122/122 across 28 files excluding database integration suites; contracts passed 98/98 across 13 files; migration-file tests passed 3/3; web/contracts/database typechecks, English-only validation, and `git diff --check` passed. No seeds were run.

## 2026-10-02 — Named payroll deductions

- Added up to 20 named deduction rows per PF/PJ income source, each with an editable title and BRL amount. Automatic net calculation subtracts the sum in integer cents; manual net mode remains independent. PF/PJ summaries show each saved deduction by title and amount. Existing aggregate-only deduction values are exposed as an editable `Existing deductions` entry without rewriting financial rows.
- Added migration `0032_income_deduction_items.sql` with a JSONB array default and array-type constraint. The local migration runner applied only migration 0032; it added a column and did not update or seed household records. Rebuilt and restarted only the web service; `/api/health` returned `{"status":"ok"}`.
- TDD RED confirmed the contract rejected named deduction entries. GREEN passed income contract tests (7/7), income form tests (8/8), migration-file tests (4/4), contract/web typechecks, English-only validation, production Docker web build, and `git diff --check`. API integration coverage was updated to assert named-item round-tripping but was not run against the local household database. No tests wrote financial data.

## 2026-10-02 — Prevent income editor crash while typing deduction titles

- Fixed a React event-lifetime bug in the custom deduction title handler. The input value is now captured synchronously before scheduling the state update, so React no longer reads a cleared `currentTarget` from a deferred updater.
- Reproduced the crash by enabling automatic net calculation, adding a deduction, and typing a title. After the fix, manually entered a test title and amount in the local editor; both remained visible and the page stayed responsive. Closed the editor without saving, so no financial data changed.
- TDD RED showed the focused component test failing because the pure title-update helper was absent. GREEN passed the income form tests (9/9), web typecheck, production Docker web build, local `/api/health` (`{"status":"ok"}`), healthy web-container status, and `git diff --check`. No database-writing or integration tests were run.

## 2026-10-02 — Modal entry flows for Family accounts and reserve

- Moved account creation and opening-balance confirmation into the shared accessible modal pattern. The Family/Accounts section now keeps account summaries visible and opens account/transfer forms only on demand; transfer history remains on the page while new transfers use a modal. A failed opening-snapshot confirmation keeps its error visible and prevents accidental duplicate account creation.
- Moved reserve movement entry into a modal while leaving the reserve balance and movement history visible. All account, transfer, and reserve amount inputs continue to use the shared BRL formatter (`R$ 1.621,00`); editable date fields default to today's Brazil date. No financial amount was defaulted.
- TDD RED showed the account and reserve forms rendered inline before implementation (2 focused assertions failed). GREEN passed the focused account/reserve/transfer/modal/BRL tests (12/12), web typecheck, production Docker build, local `/api/health` (`{"status":"ok"}`), and `git diff --check`. Manually verified each modal in the local app, including BRL formatting in account, transfer, and reserve amount fields; closed every test form without saving. No database-writing or integration tests were run and no financial data changed.
# 2026-10-02 — Simplified account type selection

- Replaced the free-text account type and separate balance-class controls with one translated account-type selector in account creation and in opening-snapshot setup for unclassified legacy accounts.
- Kept the existing internal class mapping (credit card to liability; the remaining choices to asset) so balance, transfer, and close logic remain intact. Existing accounts are not modified.
- Account lists now show the selected account type without exposing the internal balance class.
- TDD RED showed both account forms still exposed the old balance-class control. GREEN passed the focused form/account UI tests (6/6), web typecheck, English-only repository check, production Docker web build, and local `/api/health` (`{"status":"ok"}`). The live account dialog was visually/accessibly checked and closed without saving; no financial records were submitted or changed.

## 2026-10-02 — Account help and editing

- Added an accessible hover/focus `?` tooltip explaining opening snapshots, account balances, card debt, and transfers.
- Added an account-edit modal for account name and type. When a type is mapped to an existing balance behavior, editing keeps choices within that behavior; the internal class and confirmed opening snapshot are not exposed or rewritten.
- Existing account removal and activate/deactivate controls remain available.
- TDD RED failed because the edit form did not exist. GREEN passed focused account/form tests (9/9), web typecheck, English-only repository check, and `git diff --check`. Live modal verification is performed without saving; no financial data is changed.

## 2026-10-02 — Income-style Accounts layout and modal close color

- Restructured Family/Accounts to match Income's summary-and-card layout. The summary reports account counts and active/inactive counts only; it does not invent a consolidated balance. Non-empty groups show accounts and wallets, credit cards, or accounts awaiting setup.
- Removed plus glyphs from Add account and New transfer buttons. Changed modal close buttons to the existing red danger palette.
- TDD RED caught the old account/transfer plus glyphs, the old modal close class, and empty group cards. GREEN passed focused account/transfer/dialog UI tests (7/7), web typecheck, English-only check, and `git diff --check`.
- Rebuilt/restarted only the web container and checked `/api/health`. Manually verified the Family/Accounts cards, help tooltip, and account edit modal with existing local records; closed the modal without saving. No financial data was changed.

## 2026-10-02 — Account action alignment and button consistency

- Moved the Add account action onto the Accounts section heading and aligned it to the right, matching the requested Income-style section structure.
- Standardized account row action button sizing and added the missing red danger treatment for Remove. The shared modal close button retains its red danger styling.
- Regression tests assert the account action header, danger button, and modal close class. Validation: focused Accounts tests, web typecheck, English-only check, production web build, local health check, and `git diff --check`. No account forms were submitted and no financial data changed.
- The New transfer modal is opened from a secondary action beside Add an account; transfer history remains in its own panel without a duplicate create button.

## 2026-10-05 — Group account and transfer creation actions

- Moved New transfer into the Accounts heading action group beside Add an account. Transfer history remains below, and its former create button is hidden in this combined view to avoid duplication; the existing transfer modal is controlled by the toolbar action.
- Validation passed: focused Accounts and transfer component tests (8/8), web typecheck, English-only check, production web build, local health check, and `git diff --check`. Verification did not submit either form or modify financial data.

## 2026-10-05 — Hide empty account transfer history

- Removed the empty transfer-history card, empty-state text, and instructional copy. The compact recent-transfers list now appears only when there are transfer records; the toolbar remains the single create entry point. Transfer-load errors remain visible without restoring the empty card.
- TDD RED confirmed the empty history and redundant copy were rendered. GREEN passed the focused Accounts and transfer tests (8/8), web typecheck, English-only check, and `git diff --check`. The web image is rebuilt and the local app health-checked; no financial data was changed.

## 2026-10-05 — Align Reserve tab with Family section patterns

- Kept the Vault balance as the reserve summary and moved its account-balance caveat into an accessible hover/focus help tooltip. Moved Add movement into the Movement history heading, removed the plus glyph, and removed the separate reserve-entry panel; movement entry still opens in the existing modal.
- Hide the movement-history card and empty-state copy until at least one movement exists. Loading feedback and errors remain visible; existing history, pagination, audit, completion, cancel, and reversal actions remain unchanged.
- TDD RED confirmed the old inline action, visible note, and empty history panel were still rendered. GREEN passed Vault component tests (3/3), web typecheck, English-only check, production web build, local health check, and `git diff --check`. No Vault or account data was changed.

## 2026-10-05 — Align Loans and repayments tab with Family section patterns

- Kept the receivable balance summary, moved its accounting explanation into an accessible hover/focus help tooltip, and moved Add an advance to the Receivables heading. Advance entry now opens in the shared modal and retains the required source-account field and existing defaults/validation.
- Hid the empty receivables list and its empty-state copy until records exist. Existing repayments, reversals, cancellation, audit history, pagination, loading, and error behavior remain available; no financial API or calculation changed.
- TDD RED confirmed the previous summary note, inline entry form, and empty history layout violated the target presentation. GREEN passed the Loans and repayments component tests (5/5), all non-integration web tests (133/133 across 29 files), web typecheck, English-only check, and `git diff --check`. The web container build/health verification is performed without submitting a form or modifying financial data.

## 2026-10-05 — Optional loan due date, verified accounts, and modalized Investments

- Added an explicit no-due-date checkbox to the Loans record form. Unset deadlines are sent and stored as `NULL`, displayed as no deadline, and never produce a derived overdue state. The form label and action now use “Add a record” / “Save record.”
- Source and destination selectors now expose only active asset accounts with a confirmed opening balance dated before the actual advance or repayment date. API inserts repeat these eligibility checks and return a specific validation error instead of allowing the database trigger to surface an opaque 400 response.
- Added additive migration `0033_fund_pix_optional_due_date.sql`; it only drops `NOT NULL` from the deadline and updates the immutable-terms guard to compare nullable values safely. It was validated in a disposable database, then applied to the local database as a feature rollout; the runner confirmed 0033 was the only migration applied. The SQL contains no household-row updates or deletes.
- Reworked Investments to the Family-section pattern: compact balance summary with a help tooltip, a single heading action, opening-snapshot or movement forms in the shared modal, and movement history hidden until an actual movement exists. Loading and refresh errors remain visible, and existing history/audit/reversal behaviors are retained.
- TDD RED confirmed the nullable-date contract and Investments layout failures before implementation. GREEN passed Loans/Investments focused tests (17/17), all non-integration web tests (134/134 across 29 files), contracts (100/100), domain (68/68), database migration-file tests (5/5), and the disposable-database Fund/Pix integration suite (4/4). Web, contracts, domain, and database type checks, the English-only check, and staged/unstaged `git diff --check` passed. The production web image built and restarted; local `/api/health` returned `{"status":"ok"}`. The disposable integration suite created and dropped its own temporary database. No transaction forms were submitted and no financial data rows were inserted or edited.
