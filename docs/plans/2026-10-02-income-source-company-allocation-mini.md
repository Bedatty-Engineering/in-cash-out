# PF-to-PJ Salary Allocation Implementation Plan

> **For implementers:** Use ring-default:dispatching-workflows (rolling-phase: elaborate
> the current phase against the real code, run it as a reviewed multi-agent
> workflow, then elaborate the next phase — repeat), or ring-dev-team:running-dev-cycle
> for the full subagent-orchestrated workflow.
> This document is the living source of truth — task elaboration for later
> phases is written back into it during execution.

**Goal:** Let a participant optionally link a PF income source to a registered PJ source and avoid counting that salary twice in configured income totals.

**Architecture:** Persist an optional same-household company-source reference on PF income sources. Keep the PJ configured amount as its source value, derive its visible remainder by subtracting linked monthly PF amounts, and calculate the family configured total from PF amounts plus PJ remainders. The link is explicit and optional on both create and edit; existing records stay unlinked until the user chooses otherwise.

**Tech Stack:** Next.js, React, TypeScript, Zod, PostgreSQL, Vitest, Docker Compose.

## Phase Overview

| Phase | Milestone | Epics | Status |
|-------|-----------|-------|--------|
| 1 | Optional PF-to-PJ linkage, correctly allocated configured totals, and local schema update | 1.1 | Complete |

---

### Epic 1.1: Persist and present PF-to-PJ salary allocation

**Goal:** A user can optionally choose a registered company while creating or editing a PF source; the PJ card and configured household total subtract linked monthly salaries exactly once.
**Scope:** Income-source database schema, API contracts and handlers, Income page forms and summaries, tests, implementation log.
**Dependencies:** none
**Done when:** Optional company links persist and clear correctly; unrelated-household, inactive, and non-company targets are rejected; the example `R$ 19.000,00 − R$ 4.450,00` displays a PJ remainder of `R$ 14.550,00` while the configured total remains `R$ 19.000,00`; existing income rows remain unchanged.
**Status:** Complete

#### Task 1.1.1: Add and validate the optional company-source relationship

- [x] Done

**Context:** PF and PJ configuration share `household_income_sources`; the API currently returns and mutates source kind and monthly amounts without a paying-company relationship. `participant_user_id` remains constrained to the authenticated participant.

**Implementation vision:** Add a nullable company-source ID to PF records, constrained to the same household and validated as an active PJ source. Include it in create/update contracts and DTOs; allow PATCH to explicitly clear the relationship. Create an additive migration with no row updates.

**Files:**
- Create: `packages/database/migrations/0030_pf_company_income_allocation.sql`
- Modify: `packages/contracts/src/income-source.ts`
- Modify: `apps/web/src/app/api/v1/income-sources/route.ts`
- Modify: `apps/web/src/app/api/v1/income-sources/[id]/route.ts`
- Test: `packages/contracts/test/income-source.test.ts`
- Test: `packages/database/test/income-source-migration.test.ts`

**Verification:** Run the focused contracts and migration-file tests in a Docker Node container with `--network none`; both pass without connecting to PostgreSQL.

**Done when:** Create and edit payloads accept a nullable same-household active company ID only for PF sources; omission preserves an existing link on PATCH, explicit null clears it, and the migration adds the reference without rewriting source records.

#### Task 1.1.2: Add explicit link controls and allocation-aware totals

- [x] Done

**Context:** `IncomeSourceForm` is used for both create and edit inside `IncomeOverview`; configured PF, PJ, and household totals are currently simple sums.

**Implementation vision:** Add an off-by-default checkbox to PF forms. When enabled, show a required selector containing active PJ sources; when disabled, submit an explicit null for edits. Display the selected PJ name on linked PF cards. Calculate each PJ remainder as its configured monthly amount minus linked PF monthly amounts; derive the configured household total as all PF monthly amounts plus all PJ remainders. Do not subtract 13th salary or alter transaction/dashboard realized-income formulas. Preserve signed arithmetic rather than hiding a negative remainder.

**Files:**
- Modify: `apps/web/src/components/income-source-form.tsx`
- Modify: `apps/web/src/components/income-overview.tsx`
- Modify: `apps/web/src/components/income-display.ts`
- Modify: `apps/web/src/lib/language.ts`
- Test: `apps/web/test/components/income-source-form.test.tsx`

**Verification:** Run focused income component tests in a Docker Node container with `--network none`; assert optional linkage, the linked-company label, and the `19,000 − 4,450 = 14,550` example.

**Done when:** Both new and existing PF records can be linked or unlinked; company amounts and configured totals reflect the allocation; an unlinked source remains unchanged.

#### Task 1.1.3: Apply the local migration and verify the updated app

- [x] Done

**Context:** The local application contains real household data. Tests must not seed or mutate that data; only the additive migration may run against the local database.

**Implementation vision:** Run unit/component/contract/migration-file tests without a database, typecheck, and production web build first. Then run only the Compose migration service (never seed or integration/E2E suites), verify migration success, rebuild only the web service, and check `/api/health`.

**Files:**
- Modify: `docs/implementation-log.md`
- Verification only: local Compose migration and web service

**Verification:** Component, contracts, and migration-file tests pass; web typecheck and production build pass; Compose migration reports `0030_pf_company_income_allocation.sql` applied; web health endpoint returns `{"status":"ok"}`; `git diff --check` passes.

**Done when:** The local app exposes the new field, existing source rows are preserved, and no seed/test operation has written financial data.
