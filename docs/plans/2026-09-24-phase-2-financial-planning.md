# Phase 2 — Financial Planning Implementation Plan

> **For implementers:** Use `ring-default:executing-plans` to elaborate each task against the current code, run its verification, update the implementation log, and pass the review gate. Do not start a blocked task until its listed business decisions are recorded in the financial characterization document.

**Goal:** Add recurring transactions, installment plans, the first-priority Food budget, and separately tracked Vault/Fund-Pix movements while preserving household isolation, audit history, and idempotent generation.

**Scope:** Phase 2 in `infrastructure-requireds.md` (RF-04 through RF-10). No dashboard, monthly close, investment calculations, importer, deployment, Proxmox, Kubernetes, or production configuration.

**Financial safety rule:** No default, fallback, forecast, budget consumption, carryover, expense classification, or balance calculation may be inferred. Every behavior below that depends on an unanswered financial rule is explicitly gated.

**Approved implementation order (2026-09-25):** Phase 2 remains in progress and must not be marked complete until the following flows are available in the UI and covered by tests for auditability, idempotency, and preservation of paid occurrences:

1. Finish recurrence editing with an explicit choice between “this occurrence” and “this occurrence and future eligible occurrences in the series.”
2. Show series history, including planned, pending, paid, cancelled, and individually edited occurrences.
3. Implement and validate installment plans.
4. Implement Vault.
5. Implement Fund/Pix.

The ordering is a delivery priority, not approval to infer any financial behavior that remains open below.

## Phase overview

| Epic | Outcome | Status |
|---|---|---|
| 2.0 | Approve calendar, amount allocation, and history semantics | Approved for recurrence, installment, Food, Vault, and Fund/Pix behaviors recorded in the financial characterization |
| 2.1 | Generate, inspect, pause, resume, and safely edit recurring transactions | Rule/occurrence schema, RLS, audit, idempotent generation, promotion, confirmation, rule API, management UI, explicit edit scope, and full occurrence history are implemented |
| 2.2 | Generate and manage installment plans without changing settled history | Amount allocation, cancellation, and monthly due-date anchor approved |
| 2.3 | Configure and display the monthly Food budget | Persisted limit/alerts, authorized API, responsive UI, and in-app alert display are implemented |
| 2.4 | Record Vault and Fund/Pix movements without invented accounting behavior | Both feature checkpoints approved and combined validation passed |
| 2.5 | Full-stack verification and documentation | Required local verification passed; overall Phase 2 remains in progress per user direction |

## Mandatory stage gate

After each task, run its exact verification, append the command/result/date/limitations to `docs/implementation-log.md`, and update this plan and `infrastructure-requireds.md`. A task is not complete while its tests or documentation are missing.

## Epic 2.0 — Approve schedule and generation semantics

**Goal:** Turn the requirements' recurrence and installment capabilities into explicit, testable calendar rules before implementing a generator.

### Task 2.0.1 — Resolve recurrence calendar behavior

- [x] Done for weekly, monthly, and annual recurrences
- Record answers for monthly and annual dates that do not exist in a month/year, including February 29 and days 29–31.
- Define whether a recurrence's start and optional end dates are inclusive.
- Define weekly recurrence anchoring. Custom intervals, their original-start anchor, and due-month competence default are approved; individual competence overrides remain separate from due dates.
- Define what changing a rule does to future unpaid occurrences, individually edited occurrences, and paid occurrences.
- Define the generation look-ahead window and the stable idempotency key for an occurrence.

**Acceptance criteria:** weekly, monthly, annual, and custom boundary cases have written expected dates; paid or individually edited occurrences remain unchanged; monthly/yearly anchors are preserved across short periods; decisions are recorded in `docs/phase-0/financial-characterization.md`.

**Verification:** `rg -n "RESOLVED — Monthly and annual recurrence dates|inclusive|rolling 12-month window|edit date|individually edited" docs/phase-0/financial-characterization.md` — every approved calendar/edit decision is present.

### Task 2.0.2 — Resolve installment amount and schedule behavior

- [x] Done for amount allocation and cancellation history
- Define how the total purchase amount is split when cents do not divide evenly, or confirm that installment amounts are entered independently.
- The initial installment is the first generated occurrence in the plan.
- First due-date input and subsequent schedule spacing are now resolved in Task 2.2.2 below.
- Define how cancellation or adjustment of future installments affects count, total amount, and numbering; preserve settled installments.

**Acceptance criteria:** a sample three-installment example with an indivisible cent amount has an exact allocation; cancellation affects only future unpaid installments and preserves original numbering/count/history; the approved due-date schedule is recorded with its day-anchor examples.

**Verification:** `rg -n "Installment schedule decisions|equal cent|remainder|future unpaid|original numbering" docs/phase-0/financial-characterization.md` — approved allocation/cancellation decisions are present.

### Task 2.0.3 — Record remaining implementation gates

- [x] Done — unresolved behavior and impact are documented
- Keep Vault/Fund-Pix account/transition details explicit.

**Acceptance criteria:** each unapproved detail is documented with its implementation impact; no blocked behavior receives an inferred default.

**Verification:** `rg -n "generated recurrence transaction receive|accounting competence|account transfer pairing" docs/phase-0/financial-characterization.md`.

## Epic 2.1 — Recurring transactions

**Dependency:** Approved date behavior in Epic 2.0.

### Task 2.1.1 — Characterize recurrence date generation with TDD

- [x] Done — pure dates, custom intervals, competence default, and rolling-window boundary
- Add sample fixtures and pure tests for weekly, monthly, annual, and custom N-unit frequencies.
- Cover start/end boundaries, leap years, short months, original-start anchoring, default competence, deterministic bounds, and semi-open rolling 12-month window.
- Implement only the approved calendar behavior.

**Acceptance criteria:** every approved schedule passes; custom intervals are calculated from the original start date; default competence matches the generated due-date month; rolling windows include their start and exclude their 12-month endpoint; individually editable competence is not coupled to due date; no transaction classification or indicator formula is inferred.

**Verification:** `docker compose --env-file .env.example --profile test build e2e`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run recurrence`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain`; `git diff --check`.

### Task 2.1.2 — Persist recurrence rules and occurrence links

- [x] Done — checksummed tables, same-household references, unique rule/date key, audit triggers, and membership RLS
- Add recurrence rule and occurrence-link tables with household-composite foreign keys.
- Keep every generated occurrence row and its transaction link; never cascade-delete occurrence history.

**Acceptance criteria:** occurrence rule/date is unique; cross-household references are rejected; RLS isolates rules and occurrences; inserts are audited; application roles cannot delete rule or occurrence rows.

**Verification:** `docker compose --env-file .env.example --profile test build e2e`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/database`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e node scripts/check-english.mjs`; `git diff --check`.

### Task 2.1.3 — Implement idempotent recurrence transaction generation

- [x] Done — least-privilege worker functions, planned generation, promotion, and manual confirmation
- Lock each active rule while generating its bounded semi-open 12-month window and rely on the unique rule/date key for durable idempotency.
- Create transactions as `planned` with due-date-month competence. Promote untouched generated occurrences to `pending` on the first day of their competence; allow manual confirmation earlier. Preserve paid/individually edited rows and never delete history.

**Acceptance criteria:** concurrent/rerun generation creates at most one transaction/link per rule and occurrence date; generated transactions start as `planned`; the worker promotes only untouched planned occurrences when their competence begins; manual confirmation and settlement are available; cancelled/paid/individually edited occurrences are not rewritten; competence starts at due-date month.

**Verification:** database recurrence generation integration: 2 tests; web API integration: 9 tests; worker unit: 3 tests; complete database integration: 8 files, 24 tests; complete web unit/API integration: 10 files, 42 tests; E2E: 2 tests; English-only lint and all-workspace typecheck. See `docs/implementation-log.md` for exact commands and local database configuration.

### Task 2.1.4 — Add recurrence management UI and API

- [ ] In progress — review remediation underway 2026-09-25
- Create, list, pause, resume, and edit a rule; make the approved “one occurrence” versus “this and future” choice explicit.
- Link generated occurrences back to their rule and retain transaction audit history.
- Keep all interface copy and code/comments in English.

**Progress:** The authenticated household API supports create/list/edit/pause/resume. The recurrence rules list returns only future planned/pending `editableOccurrences`; it does not eagerly retrieve history. Opening the native “Occurrence history” disclosure fetches a stable keyset page of 20 for that household-scoped rule using an index aligned with `(household_id, rule_id, occurrence_date, id)`. Audit events use a separate lazy endpoint with a maximum page size of 20 and their own stable keyset cursor. Each entity branch is limited before a bounded global merge, avoiding an unbounded cross-entity audit sort and full snapshots in occurrence responses. Nontransactional index migrations detect, remove, rebuild, and verify invalid concurrent indexes before recording success. All chronological rows remain available, including planned, pending, paid, cancelled, individually edited, and soft-deleted transactions. Expanded audit details render action, date, actor, changed-field summaries, and a concise human-readable previous schedule without exposing raw JSON; incomplete snapshots are explicitly labeled unavailable. A single-occurrence edit preserves its due date, permits a separate competence change, can be applied only once, and is audited; series edits reconcile from the selected eligible occurrence while preserving paid and individually edited rows. Incompatible future rows are soft-cancelled with actor, timestamp, reason, and prior-rule snapshot. History and audit reads are scoped to the authorized household and remain separate from the edit selector.

**Review remediation (2026-09-25):** Replaced unbounded offset pagination and repeated total counts with a stable `(occurrence_date, id)` cursor and limit-plus-one page detection; added the household/entity audit lookup index; reject malformed, partial, or unknown cursor/query input; and display an unavailable message rather than inventing schedule values for incomplete snapshots. Follow-up remediation moves audit rows into a separate cursor-paginated endpoint and uses a nontransactional concurrent-index migration. The findings remain pending a fresh independent review.

**Acceptance criteria:** an authenticated household member can manage permitted rules and explicitly choose the edit scope; one-occurrence edits do not alter the rule or siblings; series edits preserve paid and individually edited history; paginated status and audit history is visible on demand; soft-deleted transactions remain represented; a second household cannot read or mutate these records; mobile layout has no mandatory horizontal scroll.

**Verification:** `docker compose --env-file .env --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/web -- --run resources.integration recurrence-history` — API and snapshot tests; database schema integration validates the audit index migration; all-workspace typecheck; full E2E suite including recurrence pagination and incomplete snapshot display; English-only check; `git diff --check`. See `docs/implementation-log.md` for final results.

## Epic 2.2 — Installment plans

**Dependency:** Epic 2.0 complete.

### Task 2.2.1 — Characterize installment allocation and cancellation with TDD

- [x] Done — pure allocation and future-unpaid candidate selection only
- Add sample allocation fixtures and pure tests for numbering and exact cent allocation.
- Add tests for canceling future unpaid installments and preserving paid rows and original plan total/count.
- Keep due-date generation disabled until the schedule in Task 2.2.2 is approved and implemented in Task 2.2.3.

**Acceptance criteria:** allocated amounts sum exactly to the plan total; any remainder is in the final installment; every installment amount is positive (reject a plan if the cent total is less than the installment count); candidate selection returns only future unpaid installment numbers, leaving persistence to preserve rows, numbering, count, and paid rows.

**Verification:** `docker compose --env-file .env.example --profile test build e2e`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment`; `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain`; `git diff --check`.

### Task 2.2.2 — Resolve installment due-date schedule

- [x] Done
- Record the first due-date input and subsequent monthly day-of-month anchor/clamping rule.
- Add a short-month example before implementing installment due-date generation.

**Acceptance criteria:** a written three-installment schedule covers a first due date on days 29–31 and states the expected date for each installment.

**Verification:** `rg -n "installment due-date|first due date|short-month installment" docs/phase-0/financial-characterization.md`.

### Task 2.2.3 — Generate installment due dates with TDD

- [x] Done — pure monthly due-date generation only
- Add a pure monthly due-date generator anchored to the user-supplied first due date.
- Cover January 29–31 and leap/common February, ensuring no cumulative anchor drift.

**Acceptance criteria:** generated dates preserve the first due date's day anchor and clamp only when a month lacks that day; the sequence returns to its original anchor in subsequent months.

**Verification:** `docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run installment && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`.

### Task 2.2.4 — Persist plans and generated installments

- [x] Done — migration/RLS, audit, isolation, idempotent generation and adjustment tests passed.
- Add a checksummed migration, RLS, composite household constraints, audit trail, and unique `(plan_id, installment_number)` enforcement.
- Implement idempotent generation and safe adjustment of future installments.

**Acceptance criteria:** concurrent creation/edit retries do not duplicate installments; tenant isolation is proven; settled installments remain unchanged unless a separately approved audited flow exists.

**Verification:** `docker compose run --build --rm --no-deps migrate npm test --workspaces --if-present` (all 194 unit/integration tests passed, including 29 database integration tests and 15 web resource API tests); `docker compose run --build --rm --no-deps migrate npm run typecheck --workspace @in-cash-out/web`; `git diff --check`.

### Task 2.2.5 — Add installment plan UI and API

- [x] Done — local implementation and feature-batch review pending.
- Create and view a plan and its `current installment/total` labels.
- Support the approved early-pay, cancel, and future-adjustment actions with confirmation and audit visibility.
- Load all pages of the series audit history; the API's bounded page size must not truncate what the user can inspect.

**Acceptance criteria:** displayed count and amounts match the stored schedule; household isolation, audit, and settled-row preservation are tested through the API and UI.

**Verification:** `docker compose --profile test run --build --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/e2e`; `docker compose --profile test run --build --rm --no-deps e2e npm run test --workspace @in-cash-out/e2e -- --config playwright.config.ts installments.spec.ts` (1 passed); `docker compose run --build --rm --no-deps migrate npm run check:english`; `git diff --check`.

**Checkpoint:** Implementation and focused verification are complete. Review follow-up added audit-history pagination and clarified the editable plan-total label. The recurrence and installment work remains subject to explicit user review at the feature checkpoints.

## Epic 2.3 — Food budget

**Dependency:** approved consumption-status, carryover, threshold, and in-app delivery rules.

### Task 2.3.1 — Approve Food budget semantics

- [x] Done
- Define which transaction statuses consume budget and whether consumption uses expense due date or accounting period.
- Define whether the configured monthly limit can be exceeded and how edits/cancellations affect consumed totals.
- Define carryover behavior, including negative available balance, and approved alert thresholds.

**Acceptance criteria:** only paid Food transactions in the accounting competence count; carryover is zero; overspend is permitted; edits/reopening/cancellation recalculate the month with audit; 80% and 100% thresholds deduplicate once per competence.

**Verification:** `rg -n "Food budget decisions|consumed status|carryover|alert threshold" docs/phase-0/financial-characterization.md`.

### Task 2.3.2 — Implement pure Food budget calculation with TDD

- [x] Done
- Derive consumed, available, percentage, and currently reached thresholds from paid Food expenses for one accounting competence.
- Keep the calculation pure and characterize all approved examples.

**Acceptance criteria:** only paid Food expenses in the selected competence count; available may be negative; thresholds use exact cent comparisons; no carryover or common-indicator side effect is computed.

**Verification:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm test --workspace @in-cash-out/domain -- --run food-budget && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run typecheck --workspace @in-cash-out/domain && git diff --check`.

### Task 2.3.3 — Persist Food budgets and in-app alerts

- [x] Done — database persistence and alert generation
- Add competence-scoped budget limits and unique `(household, competence, threshold)` alert records with RLS and audit.
- Recalculate when paid Food expenses are paid, reopened, edited, or cancelled; never delete an alert after it has been created.

**Acceptance criteria:** duplicate writes cannot create repeated 80%/100% alerts for a competence; historical alerts remain queryable after consumption decreases; a second household cannot read or modify the budget.

**Verification:** `docker compose --env-file .env.example --profile test build e2e && docker compose --env-file .env.example --profile test run --rm --no-deps e2e npm run test:integration --workspace @in-cash-out/database -- --run food-budget`.

### Task 2.3.4 — Add Food budget and alert UI

- [x] Done — household-scoped configuration/read API and responsive budget/alert page
- Configure the monthly limit, display consumed/available percentage, and list in-app 80%/100% alerts.
- Show stored alerts even when the current consumption is below the original threshold.

**Acceptance criteria:** authenticated household members can configure and view the budget/alerts; alert display remains after recalculation; mobile layout has no mandatory horizontal scroll.

**Verification:** Food API integration assertions; E2E admin/member access and mobile layout; all E2E tests pass. See `docs/implementation-log.md` for exact commands and results.

## Epic 2.4 — Vault and Fund/Pix

**Dependency:** principal classification, balance, partial repayment, and next-Vault forecast behavior are approved. Implement only those behaviors; do not add unconfirmed account/state transitions or non-principal amounts.

### Task 2.4.1 — Approve Vault and Fund/Pix record semantics

- [x] Done for principal behavior and ordinary-indicator treatment
- Vault balance is contributions minus withdrawals; no next-contribution forecast is computed.
- Fund/Pix advances create counterparty receivables; partial principal repayments reduce receivable balance.
- Both movement types affect linked account balances but are excluded from ordinary Total Income, Total Expenses, and Total Result. Record non-principal amounts separately only after explicit approval.

**Acceptance criteria:** Vault and Fund/Pix principal examples specify balances and ordinary-indicator exclusion; both affect involved account balances; automatic next-contribution forecasts and non-principal calculations remain absent.

**Verification:** `rg -n "RESOLVED — Fund/Pix principal classification|Next Vault forecast|Vault balance|partial repayments|ordinary income" docs/phase-0/financial-characterization.md`.

### Task 2.4.2 — Implement Vault records, API, and UI

- [x] Done — implementation, focused tests, and review checkpoint approved by the user on 2026-09-27.
- Record planned and completed contributions/withdrawals, requiring the source or destination account for completed movements.
- Display contributions minus withdrawals as the Vault balance; exclude planned, cancelled, and reversed rows.
- Add authenticated, household-scoped, idempotent create/complete/cancel/reverse/audit APIs and a responsive ledger UI.
- Keep account movement effects visible per record; do not calculate the aggregate account balance until its full formula is approved.

**Acceptance criteria:** completed account requirements are enforced; planned records have no balance effect; reversal removes the Vault amount while preserving reason and audit; no movement affects ordinary income/expense/result; browser and API tests cover permissions, status transitions, audit, and mobile layout.

**Verification:** focused Vault database/API/component/E2E tests, all-workspace checks, English-only check, and `git diff --check`. Evidence is recorded in `docs/implementation-log.md`.

### Task 2.4.3 — Implement Fund/Pix records, API, and UI

- [x] Done — feature checkpoint reviewed and approved by the user on 2026-09-27.
- Add counterparty principal receivables, actual advances, received repayments, calculated overdue state, partial-repayment transitions, and audited repayment reversal.
- Require source/destination account for actual transfers, apply account and receivable effects atomically, and prohibit overpayment.
- Do not count principal advances or repayments as ordinary expense/income. Keep non-principal amounts separate and unimplemented.

**Acceptance criteria:** open → partially_repaid → repaid follows principal cents; overdue is derived only while principal remains open past due; repayments cannot exceed outstanding principal; cancellation requires repayment reversal first; every action is household-isolated, idempotent, auditable, and tested through the interface.

**Delivered:** migration `0014_fund_pix.sql`; immutable advance terms; same-household source/destination account constraints; per-movement account impacts (zeroed on cancellation/reversal); household RLS and audit; concurrent-overpayment protection; idempotent advance, repayment, reversal, cancellation, list, and audit APIs; responsive `/fund-pix` page with actual advance/repayment forms and full audit pagination. Repayment settlement is entered as a calendar date in the household timezone. No planned repayments, aggregate account balance, common income/expense effect, or non-principal amount is added.

**Verification:** Fund/Pix domain 5 tests; contract 4 tests; component 4 tests; focused Fund/Pix API and OpenAPI 4 tests; database integration 33 tests; focused browser flow 1 test; English-only check, all-workspace lint/typecheck, and web production build. Exact commands/results are recorded in `docs/implementation-log.md`.

### Task 2.4.4 — Validate Vault and Fund/Pix together

- [x] Done — same-household API and browser validation passed on 2026-09-27.
- Verify linked-account movements are atomic and remain excluded from ordinary indicators.
- Confirm history, reversals, cancellation, and concurrent/idempotent retries preserve records and balance calculations.

**Acceptance criteria:** the approved rules map to passing database, API, domain, and E2E tests; there are no missing account requirements or physical deletions.

**Integrated evidence:** one household and one financial account were used for a completed Vault contribution, a Fund/Pix advance, and a partial repayment. The Vault ledger retained its separate 2,000-cent balance; Fund/Pix retained a 4,000-cent receivable; per-movement account effects were -2,000, -5,000, and +1,000 cents. No ordinary transaction row or opening-account-balance change was produced. Full Vault and Fund/Pix database/API suites and both browser flows passed together; concurrent repayment, idempotency, reversal, cancellation, and audit remain covered.

## Epic 2.5 — Phase verification and handoff

### Task 2.5.1 — Run complete Phase 2 verification and document status

- [x] Required verification done — the user directed that Phase 2 remain in progress; do not mark the overall phase complete.
- Run English-only checks, lint, typecheck, all unit/integration tests, Compose E2E, smoke, and dependency audit.
- Review all pending decisions and confirm no Proxmox, Kubernetes, or production assets were added.
- Update the implementation log, requirements, financial characterization, and this plan.

**Acceptance criteria:** every implemented rule maps to an approved decision and a passing test; no unresolved financial rule has a computed default; all phase documents agree on delivered and blocked scope. These checks passed on 2026-09-27. The overall Phase 2 status remains in progress in accordance with the user's explicit direction.

**Verification:** `docker compose --env-file .env.example --profile test run --rm e2e sh -c 'npm run lint && npm run typecheck && npm test -- --run' && docker compose --env-file .env.example --profile test run --rm e2e && git diff --check`.

## Explicitly deferred beyond Phase 2

Dashboard and annual indicators, Investments, monthly closing/snapshots, spreadsheet import, alerts/weekly summaries, backup retention, Proxmox, Kubernetes, hosting, and production hardening. Phase 3 planning is now recorded in `docs/plans/2026-09-27-phase-3-dashboard-closing.md`; implementation checkpoints require spreadsheet reconciliation and the source workbook has not yet been supplied. Phase 4, deployment, and production work remain deferred.
