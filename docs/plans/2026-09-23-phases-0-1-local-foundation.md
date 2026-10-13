# Phases 0 and 1 — Local Foundation Implementation Plan

> **For implementers:** Use ring-default:executing-plans (rolling-phase: elaborate the
> current phase against the real code, execute its tasks in review-checkpointed
> batches, then elaborate the next phase — repeat),
> ring-default:dispatching-workflows to run each phase as a reviewed multi-agent
> workflow (review + contrarian baked in), or ring-dev-team:running-dev-cycle for the
> full subagent-orchestrated workflow.
> This document is the living source of truth — task elaboration for later
> phases is written back into it during execution.

**Goal:** Deliver a safe characterization of the known rules and a reproducible local foundation, authenticated and isolated by financial workspace, capable of managing accounts, categories, and transactions without implementing financial rules that have not yet been validated.

**Architecture:** TypeScript monorepo with a Next.js application, Zod contracts, and pure domain rules. The local environment uses Docker Compose with PostgreSQL, Supabase Auth-compatible GoTrue, Mailpit, explicit migrations, sample seed data, and a worker with a health check; the REST API validates JWTs and executes each database transaction with user context so that RLS enforces isolation by `household_id`.

**Tech Stack:** TypeScript, Next.js, React, Zod, PostgreSQL, SQL migrations/RLS, GoTrue, Docker Compose, Vitest, Testing Library, and Playwright.

## Phase Overview

| Phase | Milestone | Epics | Status |
|-------|-----------|-------|--------|
| 0 | Known rules characterized and ambiguities recorded without financial assumptions | 0.1, 0.2 | Complete |
| 1 | Local stack starts with one command and the main authenticated flow works with RLS, auditing, and tests | 1.1, 1.2, 1.3, 1.4, 1.5 | Complete |

---

## Mandatory Stage Gate

After completing **each task**, the implementer must: (1) run the exact `Verification` command; (2) append the command, result, date, and any limitations to `docs/implementation-log.md`; (3) mark the task and update the epic's `**Status:**` in this plan. A task is not complete if the test fails or if either documentation update is missing.

## Phase 0 — Discovery and characterization

### Epic 0.1: Record decisions, boundaries, and open questions

**Goal:** Make explicit what can be implemented now and what remains blocked by a missing business rule.
**Scope:** `infrastructure-requireds.md`, `docs/phase-0/financial-characterization.md`
**Dependencies:** none
**Done when:** foundation technical decisions, confirmed rules, and the 12 financial questions are recorded; Vault, Fund/Pix, Investments, budgeting, and closing receive no invented formulas.
**Status:** Complete

#### Task 0.1.1: Create the financial characterization record

- [x] Done

**Context:** `infrastructure-requireds.md:750` lists decisions and `infrastructure-requireds.md:770` lists 12 items that require validation. The repository does not yet contain an executable characterization artifact.

**Implementation vision:** Create a document that separates confirmed facts, scope decisions for this delivery, blocking questions, and the impact of each question. Catalog every type, status, and category named in the specification, distinguishing the observed catalog from confirmed semantics. Record that only Total Income, Total Spending, and Total Result have an initial formula, without deciding whether special types contribute to those totals, and establish future reconciliation with a maximum tolerance of BRL 0.01 per indicator. Also record the absence of the `RTK.md` referenced by `AGENTS.md`.

**Files:**
- Create: `docs/phase-0/financial-characterization.md`
- Create: `docs/implementation-log.md`
- Modify: `infrastructure-requireds.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `rg -n "RTK.md|Total Spending|Vault|Fund/Pix|Investments|Open questions" docs/phase-0/financial-characterization.md infrastructure-requireds.md` — every boundary and question appears explicitly.

**Done when:** no ambiguous financial behavior is presented as decided, known categories/statuses/formulas are cataloged, the BRL 0.01 criterion is recorded, and each pending question has a documented implementation consequence.

### Epic 0.2: Establish reference examples for unambiguous rules

**Goal:** Prove through characterization tests the calculations and invariants that the document already defines unambiguously.
**Scope:** `packages/domain`, characterization fixtures, and Phase 0 documentation
**Dependencies:** Epic 0.1
**Done when:** sample fixtures and tests cover positive cents, statuses, accounting period, Total Income, Total Spending, and Total Result; ambiguous indicators remain absent.
**Status:** Complete

#### Task 0.2.1: Specify sample reference fixtures

- [x] Done

**Context:** `infrastructure-requireds.md:295` defines the three initial formulas and `infrastructure-requireds.md:287` requires integer cents and an accounting period in `America/Sao_Paulo`.

**Implementation vision:** Create small JSON cases containing only ordinary `paid` and `cancelled` income/expenses, including a negative result. Characterize only the realized behavior confirmed by the document: `paid` contributes and `cancelled` does not. Record as an open question whether and how `planned` and `pending` compose the forecast; do not create an automated expectation for that sum before validation.

**Files:**
- Create: `packages/domain/test/fixtures/monthly-summary.json`
- Modify: `docs/implementation-log.md`
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim node -e "JSON.parse(require('fs').readFileSync('packages/domain/test/fixtures/monthly-summary.json'))"` — the fixture is valid and contains only sample data.

**Done when:** the examples have manually calculable inflows and outflows, positive and negative results, and establish no formulas for Vault, Fund/Pix, or Investments.

#### Task 0.2.2: Implement characterization with TDD

- [x] Done

**Context:** The Task 0.2.1 fixture defines the initial domain contract and must fail before the summary function is implemented.

**Implementation vision:** Bootstrap the minimum npm workspace in this task. First write Vitest tests for `calculateRealizedMonthlySummary`, observe failure because the module does not exist, implement the minimum pure function, and refactor while keeping tests green. Reject non-integer or non-positive values and accounting periods outside `YYYY-MM` in contract validation, without adding forecast calculations or special-category rules.

**Files:**
- Create: `package.json`
- Create: `package-lock.json`
- Create: `tsconfig.base.json`
- Create: `packages/domain/package.json`
- Create: `packages/domain/src/monthly-summary.ts`
- Create: `packages/domain/test/monthly-summary.test.ts`
- Create: `packages/contracts/package.json`
- Create: `packages/contracts/src/transaction.ts`
- Create: `packages/contracts/test/transaction.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/domain -- --run && npm test --workspace @in-cash-out/contracts -- --run'` — all characterization examples and invariants pass without requiring Node to be installed on the host.

**Done when:** the RED/GREEN history is recorded in the implementation log, the tests pass, and the Phase 0 documentation points to the tests as evidence.

---

## Phase 1 — System foundation

### Epic 1.1: Create the monorepo and local checks

**Goal:** Provide an installable and verifiable TypeScript foundation without duplicated business code across the application, contracts, and domain.
**Scope:** repository root, `apps/*` and `packages/*` workspaces, TypeScript configuration, lint, format, and Vitest
**Dependencies:** Phase 0
**Done when:** reproducible installation, typecheck, lint, and unit tests run through root commands.
**Status:** Complete

#### Task 1.1.1: Configure workspaces and tools

- [x] Done

**Context:** The repository contains only `infrastructure-requireds.md`; the proposed structure is in `infrastructure-requireds.md:420`.

**Implementation vision:** Extend the minimum Phase 0 bootstrap with workspaces and root scripts for `dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, and `test:e2e`. Pin compatible versions in the lockfile, use strict TypeScript, and provide minimal shared configuration. Do not add libraries planned for future phases.

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `tsconfig.base.json`
- Create: `.gitignore`
- Create: `.dockerignore`
- Modify: `packages/contracts/package.json`
- Create: `packages/database/package.json`
- Create: `apps/web/package.json`
- Create: `apps/worker/package.json`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm run typecheck && npm test -- --run'` — clean installation and green checks.

**Done when:** every workspace participates in root checks and there are no dependencies on Proxmox, Kubernetes, or production services.

### Epic 1.2: Deliver PostgreSQL, authentication, and local auxiliary services

**Goal:** Start the persistent and observable local stack with a single command.
**Scope:** `compose.yaml`, Dockerfiles, `.env.example`, health/migration scripts, and worker
**Dependencies:** Epic 1.1
**Done when:** Compose is valid, all images build, health checks are defined, and the explicit migration/seed jobs are connected; a fully healthy startup is validated after the runners are implemented in Epic 1.3.
**Status:** Complete

#### Task 1.2.1: Define local configuration without real secrets

- [x] Done

**Context:** `infrastructure-requireds.md:442` requires Compose, `.env.example`, persistence, health checks, and Mailpit.

**Implementation vision:** Define clearly non-production local values, development JWT keys, and separate internal/external URLs. Configure and validate GoTrue's default JWT group as `authenticated` and issuer as `${API_EXTERNAL_URL}/auth/v1`, matching the web verifier. Validate configuration at startup. Do not version `.env`, real tokens, or personal data.

**Files:**
- Create: `.env.example`
- Create: `packages/contracts/src/env.ts`
- Test: `packages/contracts/test/env.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm-slim sh -c 'npm ci && npm test --workspace @in-cash-out/contracts -- --run env' && docker compose --env-file .env.example config --quiet` — missing values, invalid types, and valid configuration are covered, and Compose resolves without empty fields.

**Done when:** the stack can be configured by copying a single file and all credentials are marked as local and unsafe for production.

#### Task 1.2.2: Create Compose, images, and health checks

- [x] Done

**Context:** The target services are `web`, `postgres`, `auth`, `mailpit`, `worker`, `migrate`, `seed`, and `e2e`; storage is excluded because receipts are optional and were not confirmed for the MVP.

**Implementation vision:** Use official images with pinned versions, a named volume only for PostgreSQL, and default internal networks. `postgres`, `auth`, `web`, and `worker` will have health checks. `web` depends on successful completion of the one-shot `migrate` and `seed` jobs, so `docker compose up --build --wait` remains a single command, while migrations and seed remain explicit services with their own logs and exit codes. `e2e` will use the `test` profile. Avoid `latest` and do not include any production resources.

**Files:**
- Create: `compose.yaml`
- Create: `apps/web/Dockerfile`
- Create: `apps/worker/Dockerfile`
- Create: `apps/worker/src/index.ts`
- Create: `apps/worker/src/health-server.ts`
- Test: `apps/worker/test/health-server.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example config --quiet && docker compose --env-file .env.example build && docker compose --env-file .env.example run --rm --no-deps worker npm test -- --run health-server` — configuration, images, and the worker health check are valid; `--no-deps` avoids starting migrations/seed that are not yet implemented, and integrated startup is explicitly deferred to Task 1.3.4.

**Done when:** restarting the stack preserves data, no email reaches the internet, and volume removal is not part of normal scripts.

### Epic 1.3: Create the schema, migrations, RLS, auditing, and seed

**Goal:** Persist the financial core with integrity, household isolation, and a basic change trail.
**Scope:** `packages/database/migrations`, runner, seed, and PostgreSQL integration tests
**Dependencies:** Epic 1.2
**Done when:** the schema migrates from scratch, seed is idempotent, RLS blocks cross-household access, and changes to accounts/categories/transactions generate audit records.
**Status:** Complete

#### Task 1.3.1: Implement the migration runner and history

- [x] Done

**Context:** `infrastructure-requireds.md:459` requires explicit execution and database history.

**Implementation vision:** A TypeScript runner applies ordered SQL files inside an advisory lock and records their names and checksums. Re-execution does not change the database; a mismatched checksum fails explicitly. The integration test starts with an empty database.

**Files:**
- Create: `packages/database/src/migrate.ts`
- Create: `packages/database/test/migrate.integration.test.ts`
- Create: `packages/database/migrations/0001_extensions_and_auth.sql`
- Modify: `packages/database/package.json`
- Modify: `package-lock.json`
- Modify: `compose.yaml`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm -e TEST_FILE=migrate e2e npm run test:integration --workspace @in-cash-out/database -- --run migrate` — the first run applies migrations and the second is a no-op; a checksum change is rejected.

**Done when:** the database maintains a history table and concurrent execution does not apply the same migration twice.

#### Task 1.3.2: Model identity, accounts, categories, and transactions

- [x] Done

**Context:** `infrastructure-requireds.md:493` defines entities and `infrastructure-requireds.md:509` defines constraints.

**Implementation vision:** Create `households`, `household_members`, `accounts`, `categories`, `transactions`, `audit_events`, and `idempotency_keys` with UUIDs and UTC timestamps. `household_members` will have `role` (`administrator`/`member`) and `status` (`active`/`revoked`). Editable entities will have soft deletion, positive integer cents, enums/checks for types/statuses/assignee, and an accounting period set to the first day of the month. Composite relationships or triggers prevent cross-household references. `overdue` is derived at query time and is never persisted as a manual action. `idempotency_keys` is unique by `(household_id, actor_id, operation, key)` and stores the payload's SHA-256 hash, HTTP status, and JSON response; repetition with the same hash returns the recorded response, while a different hash returns 409.

**Files:**
- Create: `packages/database/migrations/0002_core_schema.sql`
- Create: `packages/database/test/schema.integration.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run schema` — value constraints, mandatory settlement for `paid`, soft deletion, idempotency, and cross-household references are verified.

**Done when:** the schema represents only Phase 1 and every confirmed invariant has an explicit constraint or test.

#### Task 1.3.3: Apply RLS and auditing

- [x] Done

**Context:** `infrastructure-requireds.md:560` requires membership-based RLS and `infrastructure-requireds.md:265` requires before/after state for relevant changes.

**Implementation vision:** Create separate roles: `app_migrator` owns the tables; `app_authenticated` is `NOINHERIT NOBYPASSRLS` and receives only necessary grants. Enable and force RLS (`ENABLE` + `FORCE`) on every business table. The canonical claim is a UUID in `request.jwt.claim.sub`; the application sets it with `select set_config('request.jwt.claim.sub', $1, true)` inside the transaction. Policies allow reads for `active` memberships; members can CRUD transactions, while only an `administrator` can mutate accounts/categories and manage membership. Triggers call a `SECURITY DEFINER` function owned by `app_migrator`, with `search_path` fixed to `pg_catalog, public`, to record actor, action, entity, and before/after JSON. `app_authenticated` receives no INSERT/UPDATE/DELETE permission on `audit_events` and no direct `EXECUTE` permission on the trigger function.

**Files:**
- Create: `packages/database/migrations/0003_rls_and_audit.sql`
- Create: `packages/database/test/rls.integration.test.ts`
- Create: `packages/database/test/audit.integration.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run 'rls|audit'` — two users and two households prove isolation, member versus administrator behavior, FORCE RLS, and audit-log protection.

**Done when:** cross-household attempts return zero rows or an authorized error without leaking data, and create/update/soft-delete operations generate events.

#### Task 1.3.4: Create sample and idempotent seed data

- [x] Done

**Context:** `infrastructure-requireds.md:457` prohibits real financial data and requires spreadsheet scenarios only when import work begins.

**Implementation vision:** Provision two sample users in the same household and a third in another household through the GoTrue admin API using the local `service_role` JWT; never insert directly into Auth's internal tables. Assign the GoTrue `authenticated` role both when creating a seed user and when reconciling an existing local user. Then use the returned IDs for deterministic upserts of memberships, accounts, categories, and synthetic transactions. Persist the email mapping and query before creation to guarantee repeatability. Passwords and email addresses must clearly indicate that they are local-only.

**Files:**
- Create: `packages/database/src/seed.ts`
- Create: `packages/database/test/seed.integration.test.ts`
- Create: `packages/database/migrations/0004_gotrue_role_compatibility.sql`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example up --build --wait && docker compose --env-file .env.example run --rm seed && docker compose --env-file .env.example run --rm seed && docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/database -- --run seed` — the stack becomes healthy and both executions preserve counts and valid logins.

**Done when:** the application starts with a demonstrable scenario containing no real data and repeating the job creates no duplicates.

### Epic 1.4: Expose authentication and secure REST CRUD

**Goal:** Allow login and validated account, category, and transaction operations through `/api/v1`.
**Scope:** `apps/web` route handlers, authentication middleware, transactional database access, and shared contracts
**Dependencies:** Epic 1.3
**Done when:** authenticated endpoints provide create/list/update/soft-delete, pagination, and basic filters; an invalid JWT receives 401, access outside the household returns no data, and mutations generate audit records.
**Status:** Complete

#### Task 1.4.1: Implement authentication and RLS context

- [x] Done

**Context:** GoTrue issues the JWT; the API must validate signature, issuer, audience, and expiration before opening a transaction with claims for RLS.

**Implementation vision:** Create a single authentication boundary and a database helper that uses `BEGIN`, `select set_config('request.jwt.claim.sub', $1, true)`, switches to the `app_authenticated` role, and finishes with `COMMIT/ROLLBACK`. Validate the HS256 signature, `iss`, `aud`, `exp`, and the UUID in `sub` before opening the transaction. Never trust a submitted `household_id` without validating membership through RLS. Map missing or invalid tokens to a 401 response without internal details.

**Files:**
- Create: `apps/web/src/server/auth.ts`
- Create: `apps/web/src/server/database.ts`
- Create: `apps/web/src/server/problem.ts`
- Test: `apps/web/test/server/auth.test.ts`
- Test: `apps/web/test/server/database.integration.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e npm test --workspace @in-cash-out/web -- --run auth && docker compose --env-file .env.example run --rm e2e npm test --workspace @in-cash-out/web -- --run database.integration` — invalid JWTs fail and different claims see different households. Use `npm test` for filtered integration files; the workspace `test:integration` script already supplies a `--run` flag.

**Done when:** every financial handler reuses the same boundary and no business query uses a connection without RLS context.

#### Task 1.4.2: Implement account and category contracts and endpoints

- [x] Done

**Context:** Accounts and categories are prerequisites for transactions; the minimum fields are in the conceptual model.

**Implementation vision:** Define explicit Zod schemas and serializers that do not return internal columns. Endpoints use bounded pagination, stable ordering, and soft deletion. A category parent must belong to the same household; type compatibility is not enforced until its rule is clarified. Account opening balance is stored as safe integer cents without inferring balance effects. Account and category type values remain non-empty text because their catalogs are not established. Only an `administrator` can create, change, or delete accounts/categories; a `member` can read them and receives 403 for mutations.

**Files:**
- Create: `packages/contracts/src/account.ts`
- Create: `packages/contracts/src/category.ts`
- Create: `apps/web/src/app/api/v1/accounts/route.ts`
- Create: `apps/web/src/app/api/v1/accounts/[id]/route.ts`
- Create: `apps/web/src/app/api/v1/categories/route.ts`
- Create: `apps/web/src/app/api/v1/categories/[id]/route.ts`
- Test: `apps/web/test/api/accounts.integration.test.ts`
- Test: `apps/web/test/api/categories.integration.test.ts`
- Create: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e npm run test:integration --workspace @in-cash-out/web -- --run 'accounts|categories|openapi'` — covers success, 400, 401, member 403, 404 for another household's resource, soft deletion, and a valid OpenAPI contract.

**Done when:** CRUD works with isolation and Problem Details errors without exposing SQL.

#### Task 1.4.3: Implement transaction contracts and endpoints

- [x] Done

**Context:** RF-02, RF-03, and Phase 1 limit the core to income/expense; transfer, contribution, and withdrawal remain in the enum for future evolution but are rejected by the API at this stage to avoid incomplete semantics.

**Implementation vision:** Create, list, filter, update, settle, cancel, and soft-delete ordinary income/expense transactions. The amount is always positive cents; `paid` requires `settled_at`; `overdue` is calculated on read for a `pending` item past due in `America/Sao_Paulo`. Transfers, contributions, and withdrawals remain in the observed catalog but cannot be created or updated until their financial semantics are confirmed. Filters: accounting period, responsible party, account, category, status, and type. Repeatable mutations accept `Idempotency-Key`. Do not enforce unconfirmed status-transition rules; whether cancellation can be reopened or settled remains an open question.

**Files:**
- Modify: `packages/contracts/src/transaction.ts`
- Create: `apps/web/src/app/api/v1/transactions/route.ts`
- Create: `apps/web/src/app/api/v1/transactions/[id]/route.ts`
- Create: `apps/web/src/app/api/v1/transactions/[id]/settle/route.ts`
- Create: `apps/web/src/app/api/v1/transactions/[id]/cancel/route.ts`
- Create: `apps/web/src/server/idempotency.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e npm test --workspace @in-cash-out/contracts -- --run transaction && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration` — covers create/update/settle/cancel, filters, derived status, concurrent identical replay, payload conflict 409, validations, isolation, and every transaction path in OpenAPI.

**Done when:** the main flow is transactional and audited and does not implement ambiguous financial types.

### Epic 1.5: Deliver the minimum interface, E2E, and operational documentation

**Goal:** Allow a developer to start the stack, sign in as a sample user, and operate the main flow through the browser.
**Scope:** Next.js pages, basic responsive styles, Playwright, README, and implementation record
**Dependencies:** Epic 1.4
**Done when:** login, transaction listing, and transaction creation work on desktop and mobile viewports; health checks and all tests pass; documentation reproduces the procedure from scratch.
**Status:** Complete

#### Task 1.5.1: Implement login and an accessible authenticated shell

- [x] Done

**Context:** RF-01 requires individual authentication; invitations, recovery, and magic links depend on decisions/providers beyond the minimum local flow and must remain documented pending items.

**Implementation vision:** The form sends credentials only to the server-side `/api/auth/login` route handler, which calls GoTrue `/token?grant_type=password` and stores access/refresh tokens in HttpOnly, SameSite=Lax cookies that are Secure outside development. `/api/auth/refresh` rotates both through GoTrue, and `/api/auth/logout` revokes the session and always removes the cookies. `proxy.ts` protects pages and attempts a refresh before redirecting. GoTrue tokens must include the configured issuer and `authenticated` role required by the verifier. `/api/auth/session` returns the verified identity and only the current user's active households. The shell displays identity and household. Use semantic HTML, visible focus, labels, and states that do not depend only on color; do not create a dashboard or complete PWA at this stage.

**Files:**
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/login/page.tsx`
- Create: `apps/web/src/app/api/auth/login/route.ts`
- Create: `apps/web/src/app/api/auth/refresh/route.ts`
- Create: `apps/web/src/app/api/auth/logout/route.ts`
- Create: `apps/web/src/app/api/auth/session/route.ts`
- Create: `apps/web/src/proxy.ts`
- Create: `apps/web/src/app/globals.css`
- Create: `apps/web/src/components/auth-form.tsx`
- Create: `apps/web/src/components/app-shell.tsx`
- Test: `apps/web/test/components/auth-form.test.tsx`
- Test: `apps/web/test/api/session.test.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run session && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth.test && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run auth-form && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration && docker compose --env-file .env.example build web` — login, refresh, logout, protected pages, household session identity, and production build pass.

**Done when:** a seeded user can sign in and out without a token in localStorage, and authenticated routes redirect visitors.

#### Task 1.5.2: Implement the minimum accounts, categories, and transactions UI

- [x] Done

**Context:** The Phase 1 outcome requires recording the main financial flow, not delivering the dashboard from later phases.

**Implementation vision:** Create simple list/form pages for accounts, categories, and transactions. Display cents as BRL using the `en-BR` locale, accounting periods in English, textual statuses, and contract validations. Support mobile viewports without mandatory horizontal scrolling; keep the design deliberately functional and small.

**Branding decision:** The web application is named `in-cash-out`. Use the supplied dark navy, vivid blue, cyan, and cool white reference palette across login and authenticated pages. Keep all interface copy in English and do not add unconfirmed financial indicators or rules.

**Files:**
- Create: `apps/web/src/app/accounts/page.tsx`
- Create: `apps/web/src/app/categories/page.tsx`
- Create: `apps/web/src/app/transactions/page.tsx`
- Create: `apps/web/src/components/account-form.tsx`
- Create: `apps/web/src/components/category-form.tsx`
- Create: `apps/web/src/components/transaction-form.tsx`
- Test: `apps/web/test/components/transaction-form.test.tsx`
- Modify: `docs/implementation-log.md`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/app/login/page.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/components/app-shell.tsx`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example build web e2e && docker compose --env-file .env.example run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run && docker compose --env-file .env.example run --rm --no-deps e2e node scripts/check-english.mjs && git diff --check` — all web tests, application build, English-only check, and whitespace validation pass. Confirm `GET /login` serves the `in-cash-out` title and wordmark from the rebuilt local container.

**Done when:** the seeded scenario can receive a new transaction through the interface and display it without loading data from another household; login and authenticated pages use the approved palette and `in-cash-out` name without adding financial behavior.

#### Task 1.5.3: Create E2E, stack smoke tests, and final documentation

- [x] Done

**Context:** The environment must be reproducible by a new developer, and the `test` profile must validate the real stack.

**Implementation vision:** Playwright performs login, transaction creation, settlement, and isolation verification. A smoke test queries health endpoints. The README documents prerequisites, copying `.env.example`, migration, seed, startup, tests, and destructive reset only as a warned manual command. Update the requirements document with the actual state, decisions, and pending items.

**Files:**
- Create: `tests/e2e/package.json`
- Create: `tests/e2e/playwright.config.ts`
- Create: `tests/e2e/financial-flow.spec.ts`
- Create: `tests/smoke/compose.sh`
- Create: `README.md`
- Modify: `docs/implementation-log.md`
- Modify: `infrastructure-requireds.md`
- Modify: `docs/plans/2026-09-23-phases-0-1-local-foundation.md`

**Verification:** `docker compose --env-file .env.example run --rm e2e sh -c 'npm run lint && npm run typecheck && npm test -- --run' && docker compose --env-file .env.example --profile test run --rm e2e` — all checks pass; following the README from a clean clone requires no external resource beyond downloading public images/dependencies.

**Done when:** RED/GREEN evidence and final commands are present in the log, every step is marked Done, and no Proxmox, Kubernetes, or production configuration has been created.

---

## Out of Scope

- Proxmox, Kubernetes, k3s, GitOps, hosting, or production hardening.
- Migration of the real spreadsheet and Google Sheets.
- Recurrences, installments, budgeting, Vault, Fund/Pix, Investments, dashboard, closing, alerts, and production backups.
- Financial formulas or classifications not confirmed through the open questions.
- Invitations, password recovery, magic links, and receipts; these remain recorded for a later decision.

## Execution Assumptions

- Sequential plan in English, with Phase 0 followed by Phase 1 as required by the request.
- Autonomous execution in batches in the current tree because the request asks to create the plan and then implement it, without requesting a branch/worktree or approval pauses.
- Lerian Map will not be changed because no card creation was requested.
- The `RTK.md` referenced by the instructions is not present in the repository; this absence will be documented and no rule will be presumed in its place.
