# Named Payroll Deductions — Mini Plan

> **For implementers:** Execute this one-phase plan sequentially in the current
> worktree. Keep all code, comments, and documentation in English.

**Goal:** Let a user define multiple named payroll deductions for PF and PJ income sources and use their sum in optional automatic net calculations.
**Scope:** Income form, income-source contracts and API, persistence migration, summaries, tests, and implementation documentation.

## Epic 1.1: Named deduction items

**Goal:** PF and PJ sources can persist a list of deduction titles and cent values; automatic net equals gross less the sum of those values.
**Scope:** `apps/web`, `packages/contracts`, `packages/database`, and feature documentation.
**Dependencies:** none
**Done when:** Users can add/remove named deductions, saved items reload, summary and API preserve item names and values, and automatic net validation uses their exact cent sum. Legacy aggregate deductions remain readable and are preserved as an editable legacy item.
**Status:** Done

#### Task 1.1.1: Extend the income-source data contract and persistence

- [x] Done

**Context:** Income sources currently store one aggregate monthly deduction amount and an automatic/manual calculation mode. The local household database contains real user data and must not be seeded or modified by tests.

**Implementation vision:** Add an optional array of `{ title, amountCents }` deduction items. When supplied, validate non-empty bounded titles, safe nonnegative cent amounts, and require its sum to equal the existing aggregate deduction amount. Persist the array in an additive JSONB column with a safe empty-array default. API reads, creates, and updates must round-trip it. Existing aggregate-only rows must be returned to the UI as one editable item titled “Existing deductions” without changing their amount.

**Files:**
- Modify: `packages/contracts/src/income-source.ts`
- Modify: `apps/web/src/app/api/v1/income-sources/route.ts`
- Modify: `apps/web/src/app/api/v1/income-sources/[id]/route.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Create: `packages/database/migrations/0032_income_deduction_items.sql`
- Test: contract, API, and migration test files

**Verification:** Run income contract and migration-file tests plus web component tests; run typecheck and production build. Do not run tests that write to the real local household database.

**Done when:** Contracts reject blank/oversized titles, invalid cents, and mismatched sums; API round-trips named entries; migration adds storage without rewriting existing financial rows.

#### Task 1.1.2: Add named deduction controls and summaries

- [x] Done

**Context:** The income editor has an automatic-net checkbox that reveals gross and a single aggregate deduction input. Summary cards show only the aggregate deductions amount.

**Implementation vision:** Replace the single deduction input with repeatable title-and-money rows, an add action, and per-row removal. Keep the existing navy/cyan design, responsive layout, keyboard support, and English/Portuguese translations. The automatic net output uses gross minus the exact integer-cent sum; manual net remains untouched. Show named items in PF/PJ summaries, preserving the single legacy aggregate as an editable placeholder until the user names it.

**Files:**
- Modify: `apps/web/src/components/income-source-form.tsx`
- Modify: `apps/web/src/components/income-overview.tsx`
- Modify: `apps/web/src/components/income-display.ts`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/globals.css`
- Test: income form and overview component tests

**Verification:** Component tests cover blank state, add/remove, localization, loaded values, aggregate calculation, and preservation of manual net; run web typecheck and build.

**Done when:** Users can create, edit, and remove named deductions on PF/PJ sources; saved values appear in summaries and automatic calculations; all checks pass without touching real financial records.
