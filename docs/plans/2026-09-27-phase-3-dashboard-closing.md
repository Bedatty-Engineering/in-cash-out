# Phase 3 — Dashboard and Closing Implementation Plan

> **For implementers:** Use `ring-default:dispatching-workflows` to execute one sequential checkpoint at a time. Elaborate only the active checkpoint against the current code, verify it, request the user's review, and do not advance until approval. This document is the living source of truth; elaborate later checkpoints after the preceding implementation is accepted.

**Goal:** Deliver a responsive household financial dashboard with approved monthly and annual indicators, forecasts, investment tracking, and audited immutable monthly closing.

**Architecture:** Keep financial calculations in the domain package using integer cents and derive indicators from household-scoped PostgreSQL data. Expose bounded authenticated APIs and render accessible responsive views in the existing Next.js application. Persist dated account postings, closing snapshots, and investment movements with audit history. Derive account balances only from confirmed dated opening snapshots and effective postings; never turn patrimonial movements into ordinary income or expenses.

**Tech Stack:** TypeScript, Next.js/React, PostgreSQL, Docker Compose, Vitest, Playwright.

**Cycle:** mode=manual_per_task; ui=fallback-only

**Language and safety:** Source code, identifiers, comments, and project documentation remain in English. The UI supports the approved English and Brazilian Portuguese locales. Financial rules are only those approved in `docs/phase-0/financial-characterization.md`; monetary arithmetic uses integer cents.

**Approved delivery order:** Execute the following checkpoints sequentially. Each checkpoint requires tests and spreadsheet reconciliation with a maximum difference of BRL 0.01 per comparable indicator/competence before the next begins. The source workbook has been reviewed read-only and aggregate-only synthetic API tests validate formula mapping; this is not live-ledger parity. On 2026-09-28, the user corrected the source mappings for Pix, loans, income configuration, business revenue, and Investments. The corrected mapping is approved; checkpoints 3.1–3.3 were implemented, verified, and approved by the user. Do not start later checkpoints before user approval.

1. Reconcile and test monthly indicators using the corrected spreadsheet concepts and mappings. **Approved by the user on 2026-09-28.**
2. Add annual view and filters.
3. Add planned/pending versus realized forecast. **Approved by the user on 2026-09-28.**
4. Add investment movement entry and investment chart scale behavior.
5. Add rigid monthly close, immutable snapshots, and audited reopen.
6. Integrate and validate the complete dashboard and spreadsheet reconciliation.

The prior plan treated Fund/Pix advances as Pix outflows. That mapping is superseded. The dashboard's Pix indicator combines the legacy Pix register (outside ordinary totals) with paid Food expenses paid by Pix (already included once in Total Expenses). The cross-cutting Pix indicator is never added to Total Expenses or Result. Loan outstanding principal is a separate receivable balance and never represents the Pix register.

## Phase Overview

| Phase | Milestone | Epics | Status |
|-------|-----------|-------|--------|
| 1 | Monthly metric contracts and view are implemented and tested | 3.1 | Complete |
| 2 | Annual view and supported filters are available | 3.2 | Complete |
| 3 | Actual and forecast values are distinguished | 3.3 | Complete |
| 4 | Audited investment movements and appropriate investment scale are available | 3.4 | Complete |
| 5 | Rigid monthly closing, carryover, snapshots, and audited reopen are available | 3.5 | Detailed |
| 6 | Full dashboard is reconciled against the source workbook | 3.6 | Epic-level |

---

### Epic 3.1: Monthly indicators

**Goal:** Provide authenticated household-scoped monthly indicators using only approved formulas and preserve a clear distinction between flows, ordinary results, and patrimonial balances.
**Scope:** `packages/domain`, `packages/contracts`, `packages/database`, `apps/web/src/app/api/v1`, protected dashboard route/components, tests, characterization and implementation documentation.
**Dependencies:** Phase 2 data and approved semantics; source workbook required to approve the reconciliation checkpoint.
**Done when:** All approved monthly indicators, including cross-cutting Pix outflows and loan outstanding principal as a receivable balance, are computed and displayed for a selected competence; formulas have domain/API/UI tests; household isolation and non-duplication are verified; each comparable source-workbook value differs by no more than BRL 0.01. Do not mark this checkpoint approved until the corrected source mapping and review pass.
**Status:** Complete — corrected Pix and loan mapping, automated checks, monthly dashboard browser E2E, and nine-month aggregate reconciliation passed; the user approved this checkpoint on 2026-09-28. The May imported expense summary discrepancy and non-comparable stock indicators are documented.

#### Task 3.1.1: Add approved dashboard semantics and sample characterization cases

- [x] Done — approvals, English decision record, and sample fixture completed 2026-09-27

**Context:** `packages/domain/src/monthly-summary.ts` currently calculates only paid ordinary income and expense by competence, with cancelled ordinary rows excluded. Phase 2 adds persisted Food budgets, Vault movements, and Fund/Pix receivables. The approved formulas and remaining exclusions are recorded in `docs/phase-0/financial-characterization.md`.

**Implementation vision:** Extend the characterization record with approved ordinary totals, Food inclusion/non-double-counting, cross-cutting Pix outflows, period-end Vault balance, loan receivables, consolidated Investments balance with named investment movements, and forecast rules. Model Pix as transaction payment-method metadata rather than a category or loan feature. Keep the legacy Pix register outside ordinary totals and count paid Pix Food rows in ordinary Food expenses and in the cross-cutting Pix indicator. Add only sample JSON cases with explicit input rows and expected integer-cent outputs. Keep the source workbook outside the repository and do not fabricate a comparison.

**Files:**
- Modify: `docs/phase-0/financial-characterization.md`
- Create: `packages/domain/test/fixtures/dashboard-monthly.json`
- Test: `packages/domain/test/dashboard-monthly.test.ts`

**Verification:** Validate the fixture with the repository's domain tests; `docker compose --profile test run --build --rm --no-deps migrate npm run check:english`; `git diff --check`.

**Done when:** Every approved metric rule is recorded in English; fixture cases cover ordinary results, cancelled rows, Food included once, a separate cross-cutting Pix indicator, Vault movements, loan receivables and open principal, and consolidated investment carry-forward; no source-workbook values are invented.

#### Task 3.1.2: Implement monthly dashboard calculations test-first

- [x] Done — monthly calculations added test-first; overdue Fund/Pix edge corrected 2026-09-27

**Context:** `packages/domain/src/monthly-summary.ts` provides a tested base for ordinary realized indicators. Continue using domain-level pure functions and integer cents rather than calculating money in React or SQL floating-point expressions.

**Implementation vision:** First add minimal failing tests for each approved output. Calculate realized Total Income and Total Expenses from ordinary `paid` transactions by competence; include Food expenses once within Total Expenses. Calculate the separate Pix indicator as paid transaction Pix outflows plus separately mapped legacy Pix-register aggregates without adding the indicator to Total Expenses/Result. Calculate Total Result as income less expenses. Calculate period-end Vault balance from effective contributions less withdrawals through period end. Keep loan advances/repayments out of ordinary totals and calculate loan receivables separately from source/destination account effects. Calculate consolidated Investments period-end balance from an explicitly supplied opening balance and effective dated contributions, withdrawals, and approved valuation adjustments through period end; require a named investment/product on each contribution. Carry forward the latest balance when the selected month has no new movement. Keep Vault, loans, and Investments out of ordinary income/expense/result. Validate competences, statuses/dates, safe integer cents, overflow, and deterministic period boundaries; never default a missing investment opening balance to zero.

**Files:**
- Create: `packages/domain/src/dashboard-monthly.ts`
- Modify: `packages/domain/src/monthly-summary.ts` only as needed to share existing validated ordinary calculations without changing their contract unexpectedly
- Test: `packages/domain/test/dashboard-monthly.test.ts`
- Test: `packages/domain/test/fixtures/dashboard-monthly.json`

**Verification:** `docker compose --profile test run --build --rm --no-deps migrate npm test --workspace @in-cash-out/domain -- --run dashboard-monthly`; `docker compose --profile test run --build --rm --no-deps migrate npm test --workspace @in-cash-out/domain -- --run`; `docker compose --profile test run --build --rm --no-deps migrate npm run typecheck --workspace @in-cash-out/domain`; English-only check; `git diff --check`.

**Done when:** Tests are observed failing before implementation and pass after it; all approved monthly values follow the corrected formulas; paid Food Pix remains included once in ordinary expenses, the cross-cutting Pix value never changes Total Expenses or Result, loans stay separate, month boundaries/carry-forward are explicit, no Vault/loan/Investment movement contributes to ordinary result, and invalid dates, amounts, and overflow are rejected.

#### Task 3.1.3: Expose household-scoped monthly indicator data

- [x] Done — authenticated monthly API and household-scoped integration tests pass 2026-09-27

**Context:** Existing APIs use authenticated household context, database RLS, explicit response contracts, and integration tests. The dashboard does not yet have an API or persisted indicator snapshot.

**Implementation vision:** Add a read-only monthly dashboard endpoint with a required valid `YYYY-MM` competence. Aggregate underlying effective movement/transaction rows within the authorized household only; return named values with `actual`/stock semantics and a data-availability state for investment balance until an opening balance exists. Use one consistent as-of boundary (`America/Sao_Paulo` month end) and avoid aggregate account-balance calculations. Do not persist calculated metrics as a source of truth. Add query limits/indexes only when query shape and integration tests demonstrate need.

**Files:**
- Create: `apps/web/src/app/api/v1/dashboard/monthly/route.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Modify: `apps/web/test/api/resources.integration.test.ts`
- Modify: `packages/contracts/src/index.ts` and contract tests as needed

**Verification:** Run the focused dashboard API integration tests against the Compose test database; run database integration tests and web typecheck; verify unauthorized access, invalid competence, household isolation, exact-cent outputs, cancelled/reversed exclusion, and absent investment opening balance; English-only check; `git diff --check`.

**Done when:** An authenticated household member receives only that household's monthly dashboard values, malformed queries are rejected, no unconfirmed account balance is exposed, and integration expectations match the pure domain outputs.

#### Task 3.1.4: Render the responsive monthly dashboard

- [x] Done — protected landing dashboard and 390px E2E validation pass 2026-09-27

**Context:** Protected pages and English copy follow the existing route/component conventions. The project already uses responsive styling and authenticated fetch flows; no dashboard screen exists yet.

**Implementation vision:** Add a protected dashboard as the landing page with a competence selector and the corrected approved monthly values: Total Income, Total Expenses, Total Result, Vault closing balance, Food Expenses as an included subset, cross-cutting Pix outflows, loan outstanding principal, and consolidated Investments closing balance. Use columns for income-versus-expense comparison and a Food/non-Food pie chart derived from paid totals; preserve non-additive indicators. For zero expenses, show a textual empty state instead of a meaningless pie. Show Investments as unavailable until an explicit opening balance exists. Keep balances visually distinct from monthly flows, show negative results below zero, and provide accessible text equivalents. Link to Transactions with the Pix payment-method filter and to the Food, Vault, and Loans/Receivables views. Do not label loans as Pix or treat Pix-paid loans as ordinary expenses.

**Files:**
- Modify: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/components/monthly-dashboard.tsx`
- Modify: `apps/web/src/app/globals.css`
- Test: focused dashboard component/API tests and a Playwright dashboard spec

**Verification:** Focused web unit/API tests; dashboard E2E at desktop and 390px viewport; production Next.js build; English-only check; `git diff --check`. A full Compose dependency startup was attempted, but the existing local database reports a checksum mismatch for `0014_fund_pix.sql`; no migration reset or data change was performed.

**Done when:** The signed-in landing route shows all approved metrics, distinguishes Food's inclusion in expenses from the cross-cutting Pix indicator, separates loan receivables from Pix outflows, handles loading/error/empty/unconfigured investment states, preserves negative values, has no horizontal overflow at mobile width, and all visible copy is English.

**Chart refinement (2026-09-27):** The income-versus-expense visualization uses vertical columns; the Food/non-Food expense composition uses a pie/donut. Chart values are visualization-only derivations of approved monthly figures and do not alter financial formulas.

#### Task 3.1.5: Reconcile the monthly indicator checkpoint with the source workbook

- [x] Generic aggregate API formula test complete
- [x] Corrected source mapping approved; the checked-in regression fixture now uses synthetic cents only
- [x] Application/API verification and aggregate Pix reconciliation complete; user checkpoint review remains open

**Context:** The plan requires a maximum difference of BRL 0.01 for every comparable indicator and competence before advancing. The user supplied the 2026 household workbook for read-only reconciliation. The workbook remains outside the repository. The local database still contains sample seed records rather than the workbook's ledger data. The API integration test uses an isolated temporary database populated with synthetic transaction rows derived only from approved monthly aggregates; it validates API calculation and status filtering, not live household ledger parity.

**Implementation vision:** The original workbook comparison is documented as a historical read-only analysis in the implementation log. Keep the workbook outside the repository; the current checked-in API test fixture uses generated synthetic cents solely to verify formula relationships and the one-cent tolerance. Preserve the approved mapping in documentation, but do not retain source monthly amounts in fixtures. Do not copy names, descriptions, counterparties, accounts, identifiers, or individual rows. Historical income and the legacy Pix register may be represented by synthetic paid inputs solely for formula testing; do not infer production statuses. Mark stock indicators or flows that cannot be reconciled from available detail as unavailable/non-comparable. Do not import workbook rows or claim live API/data parity from synthetic fixtures.

**Source review findings (2026-09-27, corrected 2026-09-28):** Monthly detail sheets are the traceable basis because the annual summary contains imported-range formula caches. Paid-only expense and Food baselines must be calculated from detailed status rows. Income includes Food Allowance, which counts as household income when received and recorded; it is not netted against Food spending. The legacy Pix register (`D37:D69`, total `D70`) is distinct from the Loans/Repayments register (`G:K`), the Investments detail (`M:Q`), and the Food payment-method/status table (`S:W`). The approved Pix metric combines the legacy register and paid Food Pix, while only the latter is already included in ordinary Expenses. Do not infer that a legacy Pix outflow is a loan or outstanding receivable. Company monthly revenue is business-only; only dividends actually received count as household income. Each investment contribution records its named investment while the dashboard balance stays consolidated. Three historical expense summaries include non-paid amounts, and the final three periods are future/planned in the source; derive realized totals from detail rather than copying displayed totals.

**Reconciliation limitation:** The local application database contains sample seed data, not the source ledger. Source-derived monthly aggregates alone cannot establish that the live API/database matches the workbook. Vault history is unavailable. Named Investment contributions exist, but a complete dated movement/valuation history needed to reconstruct historical closing balances is unavailable. The Loans/Repayments register is distinct from Pix, but open principal is absent from the seven-metric summary. The current formula test uses newly generated synthetic cents; it does not assert live household-data parity.

**Files:**
- Create: `apps/web/test/fixtures/dashboard-reconciliation.json` with generated synthetic cents only; no source or identifying data
- Modify: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/implementation-log.md`

**Verification:** The repeatable API integration test reports failures by competence, indicator, and absolute difference in cents, and checks synthetic formula relationships within 1 cent. The test database is isolated and dropped after the run. It must identify non-comparable indicators and must not present unavailable source movement detail as reconciled. Verify that synthetic Pix-register cents + paid Food Pix cents match the combined formula, Food Pix remains included once in ordinary expenses, and loan principal stays separate. Run domain/API/UI tests, the English-only check, and `git diff --check`.

**Done when:** Every directly comparable monthly indicator is within BRL 0.01, source-to-app mappings are approved, non-comparable source stocks and missing metrics are explicitly resolved or accepted as exclusions, documentation records the evidence, and the user approves checkpoint 3.1. Do not begin Epic 3.2 before this gate.

### Epic 3.2: Annual view and filters

**Goal:** Provide an annual view with monthly trend, year-end balances, and the approved responsible-party, account, and category filters.
**Scope:** Dashboard API and UI, aggregation queries, contracts, tests.
**Dependencies:** Epic 3.1 accepted; filter behavior for stock indicators must be specified before implementation.
**Done when:** Annual totals and period-end balances are visually distinguished; supported filters produce complete matching paid drill-down records and do not alter consolidated stocks; every source-comparable aggregate matches within BRL 0.01, with unavailable months, dimension-filtered source values, and source stock balances explicitly excluded and documented.
**Status:** Complete — implementation and local verification passed, and the user approved this checkpoint on 2026-09-28. Responsible-party, account, and category filters affect flows only; Vault, loan principal, and Investments remain consolidated family-level balances and are marked unfiltered. Monthly flow totals sum across the selected year; year-end stocks are separate. Paid drilldowns preserve selected flow filters and paginate all matching rows. The historical read-only source reconciliation covered nine periods; the current checked-in regression fixture is synthetic and formula-only. Dimension-filtered source values and source stocks are documented as non-comparable.

#### Task 3.2.1: Calculate and expose household-scoped annual indicators

- [x] Done — domain and API checks passed 2026-09-28

**Context:** Monthly calculations and API are implemented in `packages/domain/src/dashboard-monthly.ts` and `apps/web/src/app/api/v1/dashboard/monthly/route.ts`. Monthly results include flow metrics and separate unfiltered stock metrics. The API already applies household authorization and the transaction model stores `responsible_party`, `account_id`, and `category_id`.

**Implementation vision:** Add an annual dashboard contract and domain aggregator with twelve explicit flow-only month results and a separate year-end balance object. Annual income, expenses, result, Food, and Pix are sums of selected monthly flows; result is annual income minus annual expenses. Vault and receivable closing balances use dated movement histories through year-end. Investments remain `unconfigured`/null until an approved opening is stored. Add optional responsible-party, account, and category UUID query filters and apply them only to ordinary transaction-derived flows. Keep balances unfiltered and expose an explicit contract marker/metadata so clients cannot misrepresent that fact. Validate year, unique filters, household ownership of filter IDs, and maximum cent precision; malformed or cross-household filter IDs receive the normal invalid/not-found response without leaking records.

**Files:**
- Create: `packages/domain/src/dashboard-annual.ts`
- Create: `packages/domain/test/dashboard-annual.test.ts`
- Modify: `packages/contracts/src/dashboard.ts`
- Create: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`

**Verification:** RED observed for missing annual domain module and missing annual route. GREEN: annual domain tests (2/2), API integration suite (25/25), domain/contracts/web typechecks, English-only check, and `git diff --check HEAD` passed 2026-09-28.

**Done when:** An authorized user can request a single year and receive all twelve monthly flow values, annual flow totals, and separately identified consolidated year-end stocks. A filter never changes Vault, loan receivable, or Investments values; no financial movements are double-counted; household scope and filter validation are tested.

#### Task 3.2.2: Add annual visualization, filters, and matching transaction drilldowns

- [x] Done — implemented and review findings closed 2026-09-28

**Context:** `apps/web/src/app/(protected)/dashboard/page.tsx` currently loads one competence and `apps/web/src/components/monthly-dashboard.tsx` renders monthly values and charts. Transactions already support one-competence/responsible/account/category/payment-method API filters, while `apps/web/src/app/(protected)/transactions/page.tsx` does not yet initialize all those filters from URL parameters.

**Implementation vision:** Keep monthly view and add an explicit monthly/annual range selector. Annual view includes year selection, responsible party, account, and category controls; render a twelve-month income/expense chart and an accessible month-by-month table with exact result and a link to that month's transactions carrying the active filters. Apply selected filters to flow cards/charts only. Label the stock section as consolidated and unaffected by filters whenever a flow filter is selected. Show Pix as a separate cross-cutting flow and never add it again to expenses. Provide loading, error, no-data, keyboard, and narrow-mobile states. Filter options come from existing authenticated account/category endpoints; responsible-party labels use existing English/pt-BR localization. Transactions page reads URL filters on initial navigation and applies them so drilldown rows match the annual month and selected dimensions.

**Files:**
- Modify: `apps/web/src/app/(protected)/dashboard/page.tsx`
- Modify: `apps/web/src/components/monthly-dashboard.tsx` or create `apps/web/src/components/annual-dashboard.tsx` if separation improves testability
- Modify: `apps/web/src/app/(protected)/transactions/page.tsx`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/lib/language.ts`
- Test: dashboard component tests and transaction-page filter tests
- Test: `tests/e2e/financial-flow.spec.ts` or create a focused annual dashboard E2E spec

**Verification:** Focused web tests; Playwright at desktop and 390px mobile for monthly/annual switching, each filter, filtered month drilldown, and explicit unfiltered stock labels; production build; English-only check; `git diff --check`.

**Done when:** Users can navigate monthly and annual views, select supported flow filters, inspect accessible twelve-month trends, and open transaction rows matching the selected month and filters. Filter changes never relabel or alter consolidated stock balances, and the view has no horizontal overflow at 390px.

#### Task 3.2.3: Reconcile annual aggregation and document filter semantics

- [x] Done

**Context:** `apps/web/test/fixtures/dashboard-reconciliation.json` contains only newly generated synthetic monthly cents for nine 2026 formula-test periods. It has no dimensions for responsible party/account/category and must remain synthetic-only. Vault history is unavailable. Although named Investment contributions exist, complete dated movement/valuation history to reconstruct historical closing balances is unavailable, so stock indicators remain non-comparable.

**Implementation vision:** Add an API/domain regression using the synthetic monthly fixture to assert formula relationships for each included 2026 period and summed annual income/expenses/result/Pix to the cent. Do not claim source comparison, full-year reconciliation for absent periods, or filtered-total comparison where dimension aggregates are unavailable. Assert balances are unchanged by flow filters and are documented as non-comparable to source balances. Retain all source privacy restrictions.

**Files:**
- Modify: `apps/web/test/api/resources.integration.test.ts`
- Modify: `apps/web/test/fixtures/dashboard-reconciliation.json` only if a needed aggregate-only expectation is absent
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/implementation-log.md`

**Verification:** Run focused annual API reconciliation, complete web/domain unit suites, dashboard and drilldown E2E, repository English check, and `git diff --check`.

**Verification result (2026-09-28):** The focused fixture test passed 1/1 after an observed RED placeholder failure; complete API integration passed 27/27, web tests 83/83, domain tests 50/50, web typecheck, English check, and `git diff --check` passed. Dashboard/drilldown E2E were not rerun for this test-and-documentation task; the existing annual drilldown E2E belongs to Task 3.2.2 verification. The aggregate fixture covers nine 2026 months, not full-year or dimension-filtered source parity.

**Done when:** Every source-comparable month and annual sum differs by at most BRL 0.01; unavailable months, stock indicators, and dimension-filtered source comparisons are explicitly excluded; docs state that filters affect flows only and year-end stocks stay consolidated.

#### Task 3.2.4: Make filtered controls and drilldowns complete and race-safe

- [x] Done — review findings corrected and verified 2026-09-28

**Context:** Review of Task 3.2.2 found concurrent dashboard requests can resolve out of order, invalid year input can leave old totals visible, option endpoints are capped at 100, and transaction pages silently stop at the API's default 50-row limit. The annual aggregate counts paid rows while its current drilldown URL includes all statuses.

**Implementation vision:** Guard dashboard response state with an abort/request identity so only the latest household/mode/year/filter query can update data, loading, or error. For invalid/cleared years, render a translated validation state and no prior totals. Load every account/category option by page in parallel by resource and only when household changes; do not refetch options for year/filter changes. Transactions links add `status=paid` because annual realized figures count paid rows only. Initialize status and other supported dimensions from URL. Add explicit previous/next paging for transaction rows; fetch one look-ahead row beyond the 50 visible rows to determine whether another page exists. Reset paging when competence or any filter changes. Render the active page range and distinguish the exact-paid drilldown from the annual aggregate. Keep household auth and current transaction filter contract unchanged. Rename the annual chart heading to match its actual income/expense bars; the result remains shown in exact monthly values below.

**Files:**
- Modify: `apps/web/src/app/(protected)/dashboard/page.tsx`
- Modify: `apps/web/src/components/annual-dashboard.tsx`
- Modify: `apps/web/src/app/(protected)/transactions/page.tsx`
- Modify: `apps/web/test/components/dashboard-reference-options.test.ts`
- Modify: `apps/web/test/components/transaction-page-filters.test.ts`
- Test: dashboard loading-state component tests
- Modify: `apps/web/test/components/annual-dashboard.test.tsx`
- Modify: `tests/e2e/financial-flow.spec.ts`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/globals.css`

**Verification:** RED-first focused tests for stale request identity, invalid years, page-complete reference lists, paid-only drilldown URL, and 50-row pagination; web typecheck; annual/monthly E2E at desktop and 390px viewport; English-only check; `git diff --check`.

**Verification result (2026-09-28):** Focused UI tests passed 12/12; annual component tests passed 3/3 after a RED/GREEN chart-label correction; annual/monthly/pagination/obsolete-response/household transaction E2E passed 5/5, including 390px viewport checks; web and E2E typechecks, production web build, English-only check, and `git diff --check HEAD` passed. E2E helper URLs now use an explicit base URL for manually created browser contexts, and the household-sharing test explicitly navigates to Transactions after sign-in.

**Done when:** Older requests cannot replace selected household/query data; invalid year never displays stale values; filter controls can reach all stored reference records; annual drilldown includes only paid source rows and the transaction page exposes every matching row through explicit pagination without a misleading truncated result.

#### Task 3.2.5: Reduce annual historical scans without changing metric contracts

- [x] Done — annual flow and closing-stock calculation paths separated and verified 2026-09-28

**Context:** `apps/web/src/app/api/v1/dashboard/annual/route.ts` currently passes identical year transactions and pre-year-end movement histories to twelve monthly calculations. Only flow totals need all twelve transaction competences; annual chart consumes monthly flows and only December stocks are used for the year-end balance section.

**Implementation vision:** Change the annual month contract to flow-only values plus competence. Group selected-year transactions by competence once and call the established monthly domain calculator with only that month's transaction rows and empty stock inputs for each of twelve months. Call the monthly calculator once more for December with no transactions and the full as-of-Dec-31 stock movements/advances/repayments, then attach those results only to `yearEndBalances`. The annual pure function sums the 12 flow-only values and accepts the explicit year-end balance object. Keep all cents/overflow/date checks at the domain layer. This changes no monthly endpoint and preserves the explicit `consolidated_unfiltered` balance scope.

**Files:**
- Modify: `packages/domain/src/dashboard-annual.ts`
- Modify: `packages/domain/test/dashboard-annual.test.ts`
- Modify: `packages/contracts/src/dashboard.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `apps/web/src/components/annual-dashboard.tsx` only if its new flow-only month type requires it

**Verification:** RED-first pure tests for flow-only month contract, December-only stocks, annual cent sums, and unsafe totals; focused annual API test covering unfiltered/filtered flows and December stock invariance; complete web/domain tests, contracts/web typechecks, annual E2E, production build, English-only check, and `git diff --check`.

**Done when:** Annual transaction flows are grouped and scanned once by competence; stock history is evaluated once for the selected year end; no annual month misrepresents intermediate stock values; outputs and all existing reconciliation/API expectations remain identical.

**Verification (2026-09-28):** TDD RED: the revised annual domain tests failed 3/3 because the calculator still derived balances from December's month DTO and ignored explicit balances. GREEN: domain annual tests passed 3/3; annual API integration passed 25/25, including flow-only month keys, matching filtered/unfiltered flow behavior, and identical unfiltered year-end balances. All-workspace tests passed for web 88/88, worker 10/10, contracts 74/74, database 35/35, and domain 51/51. All-workspace typecheck, English-only check, and production web build passed. Full E2E passed 11/11 after aligning five feature sign-in helpers with the current `/dashboard` post-login route; each navigates explicitly to its feature. Annual filtered drilldown, obsolete-response handling, 50-row pagination, mobile layout, and household isolation passed. `git diff --check HEAD` passed. No source workbook data was read or changed in this task.

### Epic 3.3: Forecast versus actual

**Goal:** Show realized totals, remaining forecast, and projected result while distinguishing `planned` from `pending` certainty.
**Scope:** Domain, dashboard query/contract, UI and tests.
**Dependencies:** Epic 3.2 accepted; forecast includes only ordinary `planned` and `pending` transactions, excludes cancelled, and never adds configured income directly.
**Done when:** Realized equals ordinary paid; remaining forecast separates planned and pending; projected equals paid plus planned plus pending; projected result is projected income less projected expenses; Food is included once in ordinary expenses and Pix remains a separate actual cross-cutting indicator; Vault, loans, and Investments are excluded from ordinary result; reconciles with source data where comparable.
**Status:** Complete — user approved this checkpoint on 2026-09-28 after implementation and verification.

#### Task 3.3.1: Calculate and contract monthly and annual forecasts

- [x] Done — monthly/annual forecast calculations and response contracts verified 2026-09-28

**Context:** `packages/domain/src/dashboard-monthly.ts` currently calculates paid realized flows only. `packages/domain/src/dashboard-annual.ts` aggregates those flows, and `packages/contracts/src/dashboard.ts` defines monthly and annual response schemas. The approved forecast decision is recorded in `docs/phase-0/financial-characterization.md` under Phase 3.

**Implementation vision:** Add an integer-cent forecast summary shared by monthly and annual calculations using this response shape:

```ts
{
  planned: { totalIncomeCents, totalExpenseCents },
  pending: { totalIncomeCents, totalExpenseCents },
  remaining: { totalIncomeCents, totalExpenseCents },
  projected: { totalIncomeCents, totalExpenseCents, resultCents }
}
```

For each competence, sum only ordinary income/expense transactions with stored `planned` or `pending` status into separate buckets; cancelled, transfer, contribution, withdrawal, and any unsupported/nonordinary row are excluded. Existing `paid` realized totals remain unchanged. Remaining forecast is the sum of planned and pending; projected income/expenses equal paid realized plus remaining forecast; projected result is projected income minus projected expenses. Do not add configured income-source values directly. `overdue` is a derived display label for persisted pending transactions, not a separate stored forecast class; dashboard queries pass their stored `pending` status, so pending forecasts include those outstanding rows. Keep Food as an actual-only paid subset and Pix as an actual-only cross-cutting indicator; neither is double-counted or used to alter Vault, loan, or Investment balances. Validate every bucket and sum as safe integer cents and preserve 422 overflow handling at the API boundary. Annual month records expose each competence's summary; the year summary sums planned/pending/remaining buckets and derives projected totals from annual paid flows plus annual remaining forecast.

**Files:**
- Modify: `packages/domain/src/dashboard-monthly.ts`
- Modify: `packages/domain/src/dashboard-annual.ts`
- Test: `packages/domain/test/dashboard-monthly.test.ts`
- Test: `packages/domain/test/dashboard-annual.test.ts`
- Modify: `packages/contracts/src/dashboard.ts`
- Create: `packages/contracts/test/dashboard.test.ts`

**Verification:** Observe RED for planned/pending/cancelled and ordinary-type cases; run focused monthly/annual domain and dashboard contract tests, all domain and contracts tests, and their typechecks.

**Done when:** Domain output separates planned from pending, excludes cancelled and nonordinary transactions, preserves paid-only realized metrics, computes projected totals/result exactly in cents, rejects unsafe sums, and annual totals equal sums of the twelve monthly summaries.

**Verification (2026-09-28):** TDD RED produced 9 expected failures across 15 focused tests because forecast results/contracts were missing and overflow was not rejected. GREEN: focused monthly, annual, and contract tests passed 15/15; full domain and contracts suites passed 131/131 across 18 files; domain and contracts typechecks passed. No API or UI work was included in this checkpoint.

#### Task 3.3.2: Expose household-scoped monthly and annual forecast summaries

- [x] Done — monthly and annual forecast APIs verified 2026-09-28

**Context:** `apps/web/src/app/api/v1/dashboard/monthly/route.ts` and `annual/route.ts` already query ordinary household transactions, including stored status, and apply the existing annual responsible-party/account/category filters to flow rows only. Both routes use the domain calculators and validate response DTOs with Zod.

**Implementation vision:** Feed the existing authorized transaction rows into the forecast calculators without loading configured income sources, creating generated transactions, or adding movements. Preserve RLS, household membership checks, annual flow filters, and consolidated unfiltered year-end balances. Map only stored `planned`/`pending` ordinary rows into forecast; cancelled rows stay excluded. Ensure filtered annual forecasts use the same filter dimensions as realized flows, while balances are byte-for-byte unchanged. Add API integration cases with synthetic paid, planned, pending, cancelled, nonordinary, and cross-household rows. Compare existing paid outputs and nine-month fixture reconciliation to the prior expected values within one cent; do not add status-level or row-level source workbook data to the fixture.

**Files:**
- Modify: `apps/web/src/app/api/v1/dashboard/monthly/route.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Modify: `apps/web/test/api/resources.integration.test.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts` if the dashboard schema is explicitly represented there

**Verification:** RED-first focused API integration for status inclusion/exclusion, annual dimension-filter parity, household isolation, and unchanged consolidated balances; run web integration tests and relevant contract/domain suites.

**Done when:** Authorized monthly and annual responses expose forecast summaries from database rows only, preserve realized and year-end values, apply supported filters to all transaction-derived flows, and do not leak or double-count household data.

**Verification (2026-09-28):** TDD RED: the annual API forecast integration initially returned 422 because annual month entries lacked the required forecast object. GREEN: focused/full dashboard API integration passed 26/26; web typecheck and `git diff --check HEAD` passed. Tests cover paid/planned/pending/cancelled and nonordinary rows, configured-income exclusion, annual status rollups, shared filters, household isolation, consolidated unfiltered Vault balance, and safe-cent overflow. The existing nine-month reconciliation fixture remains status-agnostic; no live forecast parity is claimed.

#### Task 3.3.3: Render forecast versus actual in monthly and annual dashboard views

- [x] Done — monthly and annual localized forecast views verified 2026-09-28

**Context:** `apps/web/src/components/monthly-dashboard.tsx` shows paid totals and explicitly says planned/pending are not shown. `annual-dashboard.tsx` shows annual paid flow totals and a twelve-month paid-flow table. Both are selected by `apps/web/src/app/(protected)/dashboard/page.tsx`; localization is in `apps/web/src/lib/language.ts`.

**Implementation vision:** Retain existing actual indicators and add a clearly separated forecast section in both dashboard ranges. Show planned and pending income/expenses as distinct certainty buckets, remaining forecast, and projected income/expenses/result. Add monthly forecast columns to the annual month table and annual rollups. Label all values as household ordinary flows; Food's displayed budget consumption stays actual paid-only, Pix remains actual-only and outside ordinary sums, and patrimonial balances remain outside projected result. No forecast is synthesized from configured income. Provide a clear empty forecast state, accessible headings/labels, localized English and pt-BR copy, and responsive layout at 390px. Keep paid monthly transaction drilldown links and flow-filter behavior unchanged.

**Files:**
- Modify: `apps/web/src/components/monthly-dashboard.tsx`
- Modify: `apps/web/src/components/annual-dashboard.tsx`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/globals.css` only for required responsive styles
- Test: `apps/web/test/components/monthly-dashboard.test.tsx`
- Test: `apps/web/test/components/annual-dashboard.test.tsx`
- Modify: `tests/e2e/financial-flow.spec.ts`
- Modify: `docs/phase-0/financial-characterization.md` and `docs/implementation-log.md`

**Verification:** RED-first component tests for visible status distinctions and projected formulas; full workspace tests/typechecks; annual and monthly Playwright at desktop and 390px; production web build; English-only check; `git diff --check HEAD`.

**Done when:** Both dashboard ranges distinguish paid realized, planned, and pending; remaining and projected values match the approved formulas; cancelled rows and configured-income values never enter calculations; the annual view reconciles monthly summaries; all corresponding interface copy is localized; and full local verification passes.

**Verification (2026-09-28):** TDD RED: 3 of 10 focused component assertions failed because forecast sections were absent. GREEN: focused component tests passed 10/10; full web suite passed 92/92 across 19 files; web typecheck and production Next.js build passed; repository English check and `git diff --check HEAD` passed. Monthly and annual Playwright tests passed 2/2 at desktop and 390px, including annual flow filters and paid transaction drilldown. The local web image/container was refreshed without restarting, resetting, migrating, or seeding the database. The browser tests use synthetic local records; the source workbook has no planned/pending status detail, so only the existing actual-value comparisons are reconciled to source aggregates.

### Epic 3.4: Investment movement workflow and chart scale

**Goal:** Allow a household to establish its consolidated investment opening balance and audit actual contributions, withdrawals, and valuation adjustments, then show period-end investment balance on a suitable chart scale.
**Scope:** Database migrations/RLS/audit, domain, API, OpenAPI, protected UI, E2E.
**Dependencies:** Epics 3.1–3.3 accepted; approved movement and account rules in the financial characterization.
**Done when:** One immutable family opening snapshot supports a consolidated investment balance; actual contributions, withdrawals, and signed valuation adjustments are validated and auditable; contributions require a named product and source account, withdrawals require a destination account, and adjustments have no account effect; consolidated balance never becomes negative; movements stay outside ordinary income/expenses/result; monthly and annual balances use an independent stock chart scale; household isolation, idempotency, and audit tests pass. Closed-period protection is added with Epic 3.5, which introduces closing state.
**Status:** Complete — user approved the Epic 3.4 checkpoint on 2026-09-29 after implementation, integrated verification, and closure of all actionable review findings. Epic 3.5 is now unblocked; Phase 3 remains in progress.

#### Task 3.4.1: Persist the opening snapshot and audited investment movements

- [x] Done

**Context:** `packages/database/migrations/0002_core_schema.sql:22` defines household-scoped accounts and `:78` defines audit events; `packages/database/migrations/0013_vault_movements.sql:1` shows the project's RLS, composite account foreign keys, and row-audit trigger pattern. There is no investment table or mutation API yet. `packages/domain/src/dashboard-monthly.ts:40-58` already accepts an optional opening snapshot and investment movement rows, but `:190-212` does not yet enforce the newly approved nonnegative-balance invariant.

**Implementation vision:** Add a household-unique opening snapshot with nonnegative integer cents and an effective `as_of_date`; audit its actor/time/initial state but do not make it editable or deletable. Corrections use a signed valuation adjustment with a required reason and audit history. Add an actual-only movement ledger for contribution, withdrawal, and valuation adjustment. Store movement date, amount, mandatory reason, and original movement identity; the existing authenticated audit trigger records actor and previous/next state. Contribution and withdrawal amounts are positive cents; a valuation adjustment is non-zero signed cents. A contribution additionally requires a non-empty investment/product name and a source account; a withdrawal requires a destination account; a valuation adjustment has no account. Use household-composite foreign keys and RLS; never write a transaction or infer account aggregate balances. Require a snapshot before creating movements and require movement date strictly after snapshot date. Group same-date movements and apply their net delta as one end-of-day balance; reject histories where any date's resulting consolidated balance is negative. Reversals remove the original effect from its date, then recompute and validate every subsequent day. Extend the pure domain calculator with these exact rules and safe-cent overflow tests.

**Files:**
- Create: `packages/database/migrations/0017_investments.sql`
- Test: `packages/database/test/investment.integration.test.ts`
- Create: `packages/contracts/src/investment.ts`
- Modify: `packages/contracts/package.json` (the package uses subpath exports and has no `src/index.ts`)
- Test: `packages/contracts/test/investment.test.ts`
- Test: `packages/database/test/migrate.integration.test.ts` (ordered migration list)
- Modify: `packages/domain/src/dashboard-monthly.ts`
- Test: `packages/domain/test/dashboard-monthly.test.ts`

**Verification:** Observe migration/domain/contract tests failing before production changes; run isolated migration/schema/RLS/audit tests, investment contract tests, focused dashboard domain tests, and database/contracts/domain typechecks through the Docker Compose test image.

**Done when:** Exactly one opening can exist per household and cannot be edited/deleted; malformed or cross-household account links are rejected; contributions, withdrawals, and adjustments follow the approved account/name/sign rules; movements before or on the snapshot date are rejected; same-day movements are validated as a net end-of-day balance; reversed movements do not affect balance and cannot leave any affected end-of-day balance negative; unsafe-cent aggregation is rejected; audit actor, previous/next state, reason, and idempotent movement identity remain available.

**Verification (2026-09-28):** TDD RED: investment contract import failed because the module did not exist; three dashboard domain cases failed on missing daily-balance and opening-date guards; four isolated database cases failed because investment tables did not exist. GREEN: focused contract 4/4, dashboard domain 12/12, and investment database 4/4. Complete suites passed for contracts 81/81, domain 58/58, and database 39/39. All-workspace typecheck and repository English check passed. SQL migration ran only in disposable test databases; the running local household database was not migrated or seeded. Contract file coverage measured 100% statements and dashboard monthly domain file coverage measured 97.22% statements. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable, so no workbook stock parity is claimed.

#### Task 3.4.2: Expose idempotent household-scoped investment ledger APIs

- [x] Done

**Context:** Investment APIs do not exist. `apps/web/src/app/api/v1/vault/route.ts:27-64` and its movement action/audit routes demonstrate authenticated household access, pagination, safe-cent handling, idempotency, and reversal responses. `withUserDatabaseContext` in `apps/web/src/server/database.ts:27` wraps API operations in a database transaction.

**Implementation vision:** Add `GET /api/v1/investments?householdId&limit&cursor...` for the opening snapshot, current consolidated balance (null until configured), and paged movement history; `POST /investments/opening` for the one-time snapshot; `POST /investments/movements` for actual contribution/withdrawal/valuation adjustment; `POST /investments/movements/{id}/reverse` for audited correction with a required reason; and paginated `GET /investments/movements/{id}/audit`. All writes require idempotency keys. Validate account ownership through household-scoped composite relationships. Serialize balance-affecting writes by locking the household's opening row inside the existing transaction, then recompute end-of-day net balances from the earliest affected date through the latest movement before insert/reversal to prevent concurrent writes from creating a negative balance. Return 409 for duplicate opening, absent snapshot, or negative balance; return 422 for unsafe cents. Preserve original rows; never delete them or emit ordinary financial transactions. Update OpenAPI and API integration tests for RLS, household isolation, pagination, duplicate keys, reversals, account validation, same-day net balance validation, and zero ordinary-result side effects.

**Files:**
- Create: `apps/web/src/app/api/v1/investments/route.ts`
- Create: `apps/web/src/app/api/v1/investments/opening/route.ts`
- Create: `apps/web/src/app/api/v1/investments/movements/route.ts`
- Create: `apps/web/src/app/api/v1/investments/movements/[id]/reverse/route.ts`
- Create: `apps/web/src/app/api/v1/investments/movements/[id]/audit/route.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`

**Verification:** RED-first API integration cases for each mutation and guard; run focused investment API integration tests, full affected API and database suites, and web typecheck through Docker.

**Done when:** Authenticated members can configure one opening and manage only their household's ledger; all successful writes/reversals are idempotent and audited; foreign accounts and unauthorized households cannot be used; retries do not duplicate movements; no ledger mutation alters ordinary transaction totals; and balance checks remain safe under a transactionally serialized write path.

**Verification (2026-09-28):** TDD RED: the focused API integration suite failed to import the absent investments route; a later unsafe-balance test failed with 409 instead of the required 422. GREEN: all four new investment API integration cases passed, including concurrent withdrawals, and the complete web suite passed 96/96 across 19 files. The database integration suite passed 39/39 across 12 files; web typecheck, the English-only check, and `git diff --check HEAD` passed. Focused V8 coverage across the six API/helper files measured 84.53% statements and 100% functions. Each API integration run migrated only a disposable database. The opening is created atomically through its household uniqueness constraint; the migration's security-definer movement guard locks the opening row to serialize balance writes while the application role retains no opening UPDATE permission. The API also checks every daily closing balance before committing and distinguishes negative balance (409) from unsafe cents (422). The active local database was not migrated or seeded.

**Audit cursor regression (2026-09-28):** A follow-up RED showed the API emitted a millisecond cursor for a microsecond PostgreSQL audit timestamp (`...109Z` versus `...109636Z`). The audit query now formats a separate full-precision UTC cursor; the response items retain their normal timestamp field. The regression checks the exact database cursor and walks the insert/reversal audit pages by ID without duplicates or omissions. GREEN: focused resource API integration 30/30, complete web suite 96/96, web typecheck, English-only check, and diff check.

#### Task 3.4.3: Feed monthly and annual dashboard investment balances

- [x] Done

**Context:** `apps/web/src/app/api/v1/dashboard/monthly/route.ts:51-138` currently passes `investmentMovements: []` and omits `investmentOpening`, making the monthly response unconfigured. The annual route `apps/web/src/app/api/v1/dashboard/annual/route.ts:52-194` calculates December stock separately from flow-only month records, and `packages/contracts/src/dashboard.ts` deliberately keeps stock values out of the monthly flow table.

**Implementation vision:** Read the household opening snapshot and completed/reversed movements once through the requested month/year end. Feed them to the existing domain calculator for monthly closing balance and each annual competence. Preserve annual month flow-only semantics by returning a separate `investmentBalanceByCompetence` series with twelve competence/balance points; balances before the snapshot date are null. Derive year-end balance from December's series point. Apply responsible-party/account/category filters only to flows; the investment series and other stock balances always remain consolidated and unchanged by filters. Validate all returned cents and dates through the response contract and return 422 for overflow. Named Investment contributions appear in the source, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable, so these stock histories cannot be compared with the source.

**Files:**
- Modify: `packages/contracts/src/dashboard.ts`
- Test: `packages/contracts/test/dashboard.test.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/monthly/route.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`

**Verification:** RED-first monthly/annual dashboard API tests for configured/unconfigured snapshots, as-of boundaries, reversal exclusion, competence series, unchanged filters, and unsafe cents; run dashboard integration plus contract/domain suites and web typecheck.

**Done when:** Monthly and annual APIs show actual investment balances derived from the immutable snapshot plus effective movements; the annual stock history is separate from flow months; filters never affect investments; null means genuinely unconfigured/not yet active rather than zero; existing ordinary/forecast/Pix/Food metrics remain unchanged.

**Verification (2026-09-28):** TDD RED: two annual contract assertions failed because the new stock series was rejected, and the isolated dashboard API integration failed because the series was absent. GREEN: focused contract tests 5/5 and the new investment dashboard integration 1/1 passed. Complete suites passed for resource API 31/31, web 97/97, contracts 83/83, and domain 58/58; all-workspace typecheck, English-only check, and diff check passed. Focused dashboard contract coverage measured 92.5% statements and 90.62% branches. The dated opening remains null in prior competences, reversed movements are excluded, and a future-year movement does not enter the selected annual series. The annual stock series is consolidated under flow filters, and December matches the year-end balance. Integration tests used disposable databases; no workbook stock parity is claimed.

#### Task 3.4.4: Add the investment ledger interface

- [x] Done

**Context:** The application navigation is declared in `apps/web/src/components/app-shell.tsx:22`; protected feature pages such as `apps/web/src/app/(protected)/vault/page.tsx` use the current household context and their own manager component. English/pt-BR labels are centralized in `apps/web/src/lib/language.ts`.

**Implementation vision:** Add a protected Investments page and navigation entry. Show the immutable opening snapshot or an empty setup form; after setup, show the consolidated current balance and history. Provide actual-only contribution, withdrawal, and valuation-adjustment forms with exact-cent parsing, required reason, Brazil-local date, source/destination account requirements, and name input only for contributions. Clarify in the UI that valuation adjustments do not move money between accounts and that the account link is not an aggregate account balance. Show account impact for contribution/withdrawal, status, date, name when present, reverse action with reason, paginated audit, loading/error/empty states, and loading feedback. Localize all new visible text in English and pt-BR; do not add planned investment records or ordinary transactions.

**Design gate:** `docs/pre-dev/investments/wireframes.yaml`, `docs/pre-dev/investments/design-tokens.md`, and `docs/pre-dev/investments/ux-criteria.md`.

**Files:**
- Create: `apps/web/src/app/(protected)/investments/page.tsx`
- Create: `apps/web/src/components/investment-manager.tsx`
- Modify: `apps/web/src/components/app-shell.tsx`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/globals.css` only as needed
- Test: investment-manager component tests
- Modify: `tests/e2e/financial-flow.spec.ts` or create `tests/e2e/investments.spec.ts`

**Verification:** RED-first component tests for one-time opening, each movement type/account/name rule, reversal and audit display, locale, and errors; web typecheck and full web suite; investment E2E for create/list/reverse and 390px layout.

**Verification result (2026-09-28):** TDD RED: the initial component suite failed importing the missing manager; two later focused tests failed on missing next-day date and explicit audit-action helpers, and a browser assertion failed because reversed rows lost the original signed movement value. GREEN: focused investment components 9/9, full web suite 106/106 across 20 files, web and E2E typechecks, production web build, repository English check, and `git diff --check HEAD` passed. A mocked-investment-API Playwright flow passed 1/1 for one-time opening, create/list, audit, reversal, conditional movement fields, strict post-opening date, and 390px/desktop overflow checks. The browser flow intercepted investment reads and writes so it did not modify the active household ledger; the prior Task 3.4.2 API integration tests cover the real persistence contract in disposable databases. Desktop and 390px screenshots were inspected at `tests/e2e/artifacts/investments-desktop.png` and `tests/e2e/artifacts/investments-mobile.png`; balance/form order, history wrapping, and actions had no clipping or page overflow. Epic 3.4 remains Doing.

**Done when:** Users can complete the entire approved investment workflow in the protected interface; the opening cannot be silently edited; every movement is described and auditable; forms reflect account/name rules; balances are not presented as ordinary income/expense or aggregate account totals; English and pt-BR UI tests pass.

#### Task 3.4.5: Visualize the investment balance on an independent stock scale and reconcile the checkpoint

- [x] Done — implementation, evidence, and user approval complete 2026-09-29

**Context:** Monthly dashboard already shows an Investments balance indicator. Annual charts in `apps/web/src/components/annual-dashboard.tsx:50-75` visualize income and expenses on a shared flow scale; investments are patrimonial stocks and must not distort that comparison. The source has named Investment contributions, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable.

**Implementation vision:** Keep the annual income/expense chart unchanged and add a separate accessible investments balance chart from `investmentBalanceByCompetence`. Use its own vertical scale and label the series as period-end household balance; show gaps/“not configured” before the snapshot rather than zero. Retain exact monthly values in an accessible table/list or chart text equivalent. A later valuation adjustment or missing month uses the domain-derived carried-forward balance; do not synthesize prices, investment-specific positions, or returns. Verify the dashboard balance agrees with the investment ledger and that annual filters leave the stock series unchanged. For standardized visual evidence, add an isolated Storybook story with synthetic API-shaped props and no network access, plus the canonical root visual-evidence harness; this fixture must not add or alter a production app route. Re-run all task tests, Playwright at desktop/tablet/mobile widths, full workspace tests/typechecks/build, English-only checks, and diff validation. Document source limitations and measured results.

**Design gate:** `docs/pre-dev/investments/annual-stock-chart.yaml` and `docs/pre-dev/investments/ux-criteria.md` criteria 13–19, reviewed before implementation. The stock chart keeps the existing navy/cyan visual system, uses a distinct balance scale and opening boundary, and preserves a twelve-month exact-value table.

**Files:**
- Modify: `apps/web/src/components/annual-dashboard.tsx`
- Modify: `apps/web/src/components/monthly-dashboard.tsx` only if the configured state needs clarification
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/globals.css` only as needed
- Add: isolated Storybook visual fixture/story for the annual investment chart; synthetic values only, no production route and no real API
- Add: canonical root `playwright.evidence.config.ts` and `tests/visual-evidence/evidence.spec.ts`
- Add: `docs/ring-running-dev-cycle-frontend/visual-evidence/3.4.5/` rendered screenshots, `console-report.json`, and `evidence.md`
- Test: annual dashboard component tests
- Modify: `tests/e2e/financial-flow.spec.ts` or `tests/e2e/investments.spec.ts`
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/implementation-log.md`

**Verification:** RED-first chart contract tests for separate stock scale, null-before-opening behavior, carry-forward, and filter invariance; full workspace suites and typechecks, production web build, E2E at desktop and 390px, English-only check, and `git diff --check HEAD`.

**Implementation and verification (2026-09-29; user approved):** TDD RED: three of seven focused annual dashboard tests failed because the independent stock chart, exact-value table, and localized heading were absent; a follow-up test failed when an all-null stock series displayed a false zero scale. GREEN: focused annual tests 7/7 and annual Playwright 1/1 with synthetic stock points, filter invariance, locale formatting, zero console/page errors, and no horizontal overflow at 1280, 768, 390, or 375px. The chart reads only the twelve API points; December agrees with the existing year-end readout through the validated API contract. The source workbook lacks the movements required for historic stock parity, so none is claimed. A separate follow-up added isolated synthetic Storybook states and the canonical root evidence harness. Its final static Storybook capture passed for all four applicable states at 375/768/1280px (12 screenshots), with zero console/page errors in `docs/ring-running-dev-cycle-frontend/visual-evidence/3.4.5/console-report.json` and a PASS index in `evidence.md`. Full web tests passed 111/111 across 22 files using a separate disposable Compose project; focused annual Playwright passed 1/1, Storybook and production web builds, web/E2E/harness typechecks, English check, and `git diff --check HEAD` passed. The active household database was not targeted. The user reviewed and approved the rendered evidence on 2026-09-29. Epic 3.4 remains Doing pending epic review.

**Done when:** Investment closing balances can be understood over time without sharing the flow chart scale; missing opening is not displayed as zero; all chart points reconcile exactly to monthly API/ledger balances; no historical stock parity is claimed without source movement detail; all local checks pass; standardized evidence covers each required state at mobile-375, tablet-768, and desktop-1280 with zero console errors; and documentation marks Epic 3.4 ready for user review.

#### Task 3.4.6: Enforce actual investment dates and consistent ledger reads

- [x] Done — implementation passed verification, user approved proceeding, and follow-up review findings were closed on 2026-09-29

**Context:** The API review found that future-dated actual investment records can be included in the current balance, and a `READ COMMITTED` request can read the balance and paginated history from different database snapshots. The user approved rejecting future dates for investment openings and movements.

**Implementation vision:** First add contract/API and disposable-database integration tests proving that future opening `as_of_date` and movement `movement_date` values are rejected relative to the current `America/Sao_Paulo` calendar date, while today's date remains valid. Enforce the same rule in PostgreSQL with a forward-only migration so alternate clients cannot bypass it; do not edit the already-applied `0017_investments.sql`. Ensure the current-balance response is calculated as of the current Brazil-local date. Read opening, current balance, and returned history from one consistent database snapshot (one statement or an explicitly repeatable-read transaction) so concurrent writes cannot return mismatched balance and history. Preserve the approved actual-only ledger, idempotency, audit, and household isolation behavior.

**Files:**
- Modify: `packages/contracts/src/investment.ts` and focused contract tests as needed
- Create: next ordered forward-only investment guard migration; update ordered migration integration tests
- Modify: `apps/web/src/app/api/v1/investments/movements/route.ts` and reversal route as needed
- Test: `packages/database/test/investment.integration.test.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/implementation-log.md`

**Verification:** Capture TDD RED for contract/API future-date checks and database enforcement; run focused contract, migration, investment database, and API integration tests in disposable Compose databases, then full affected workspace suites/typechecks and production web build. Verify same-day local-date boundary, reject tomorrow, accept today, ensure same-snapshot balance/history under concurrent mutation, run English-only and diff checks. Never target or migrate the active household database.

**Verification results (2026-09-29):** TDD RED was observed before production edits: the contract accepted a future opening, the disposable PostgreSQL test inserted a future opening (`rowCount: 1`), and the API returned 201 instead of the expected 400. GREEN: investment contracts 5/5; investment and ordered-migration database integration 11/11; full web suite 112/112; database integration excluding the GoTrue-dependent `seed.integration.test.ts` 11 files / 39 tests; remaining contracts 84/84, domain 58/58, and worker 10/10. All-workspace typecheck passed. `docker compose ... build web` completed the optimized Next.js production build, TypeScript validation, and 36 static pages; the isolated production web container returned HTTP 200 from `/api/health`. English-only and `git diff --check` passed. The generic tooling-image `npm run build` could not create `apps/web/.next` because its source copy was root-owned; no pre-existing artifact/configuration was changed, and the production Docker build passed. An API fixture was updated to use historical movements under the newly approved future-date rule. The current balance is tested against a legacy future movement and excludes it while retaining it in history. The API obtains opening, as-of-today balance, and history in one SQL statement, giving those fields one PostgreSQL statement snapshot. Tests used disposable Compose project `in-cash-out-investment-346` with a dedicated named PostgreSQL volume. The local household database was not accessed. Full database workspace tests require GoTrue for `seed.integration.test.ts`; that service was not started in this checkpoint.

**Done when:** No supported or direct database write can create a future-dated investment opening or movement; current balance excludes no effective permitted record and is explicitly as-of today in Brazil; opening, balance, and history in one GET correspond to one database snapshot; existing audit/idempotency/RLS and investment balance invariants pass; evidence and docs are updated. Pause for user review before continuing to Task 3.4.7.

#### Task 3.4.7: Calculate the annual investment stock series in one pass

- [x] Done — implemented, tested, and approved by the user; independent review was completed and findings were closed on 2026-09-29

**Context:** The annual API currently applies the monthly stock calculator for each of twelve competences, reprocessing and sorting the same movement history repeatedly. The annual chart contract already exposes twelve ordered points. The source has named Investment contributions, but no complete dated movement/valuation history to reconstruct historical closing balances; Vault history is unavailable.

**Implementation vision:** Add a domain-level annual stock calculation that validates/normalizes the opening and ordered effective movement ledger once, then emits all twelve month-end values in one forward pass. Preserve null months before the opening, opening-date exclusion, same-day net balance validation, reversed-movement exclusion, carried-forward values, safe integer cents, and exact month-end outputs. Keep year-end stock separate from ordinary flows and unchanged by flow filters. Do not add a cache, database source of truth, or infer workbook movements.

**Files:**
- Modify: `packages/domain/src/dashboard-annual.ts`
- Test: `packages/domain/test/dashboard-annual.test.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/implementation-log.md`

**Verification:** Capture TDD RED for the one-pass annual series behavior; validate all twelve outputs exactly against the existing monthly contract across opening, movement, reversal, carried-forward, and no-opening cases. Run focused domain and annual API integration tests, affected workspace suites/typechecks and production web build using disposable databases. Record an operation-count or scaling assertion demonstrating a single ordered pass; run English-only and diff checks. Pause for user review before Task 3.4.8.

**Verification results (2026-09-29):** TDD RED: the focused annual domain test failed 1/5 because `calculateAnnualInvestmentBalances` was absent (`TypeError: calculateAnnualInvestmentBalances is not a function`). GREEN: focused annual domain 9/9 and focused investment dashboard API integration 1/1. Full domain 63/63, contracts 84/84, and web 112/112 passed; domain, contracts, and web typechecks passed. The annual domain test checks exact twelve-point parity with the existing monthly calculator, opening and month-end boundaries, same-day netting, reversal exclusion, carry-forward, no opening, invalid dates/amounts, negative daily close, and overflow. A deterministic operation-count assertion read 120 movement dates exactly 120 times for twelve outputs. Focused annual domain coverage was 90.69% statements, 89.87% branches, 100% functions, and 97.26% lines. The production Docker web build completed, including TypeScript validation and 36 static pages. English-only and `git diff --check` passed. Tests used disposable Compose project `in-cash-out-investment-347` and its dedicated PostgreSQL volume; the active household database was not accessed. Named source Investment contributions exist, but complete dated movement/valuation history to reconstruct historical closing balances is unavailable; Vault history is unavailable, so historical stock parity remains unavailable. The user approved this checkpoint on 2026-09-29 and authorized continuing with the known independent-review gap; Task 3.4.8 may now start.

**Done when:** The API produces the same twelve investment closing balances using one validated ordered history pass; flow filters and other dashboard values remain unchanged; correctness tests, performance assertion, build, and documentation pass. Pause for user review before Task 3.4.8.

#### Task 3.4.8: Bound investment movement and reversal validation

- [x] Done — implemented, tested, and approved by the user; independent review was completed and findings were closed on 2026-09-29.

**Context:** The existing investment movement write and reversal paths validate daily closing balances across broad historical ranges. This task optimizes only the affected-date validation while preserving the approved same-day net-balance, reversal, concurrency, and audit invariants. The history GET aggregation is a separate measurement task.

**Implementation vision:** Determine the earliest date affected by a new movement or reversal and validate daily closings from that date forward, using the immutable opening and ledger history as the source of truth for the prior balance. Preserve transaction/row locking so concurrent writes cannot invalidate the calculation. Do not add a denormalized cache or new source of truth. Retain safe-cent arithmetic, reversal behavior, RLS, audit, and opening immutability. If reducing prior-history reads safely is impossible without introducing an unapproved snapshot/cache design, document that limitation instead of weakening validation.

**Files:**
- Modify: `apps/web/src/server/investment-ledger.ts` and focused tests
- Modify: `packages/database/migrations/0017_investments.sql` only if required; prefer a new forward-only migration if the old migration is already applied
- Test: `packages/database/test/investment.integration.test.ts`
- Modify: `apps/web/src/app/api/v1/investments/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Modify: `docs/implementation-log.md`

**Verification:** Capture RED for write/reversal cases that prove only affected-date closings need validation but any later negative end-of-day balance is still rejected. Measure current and revised validation work using synthetic large histories. Run focused investment database and API integration tests plus affected full suites, typechecks, production build, English-only, and diff checks in a disposable database. Pause for user review before Task 3.4.9.

**Verification results (2026-09-29):** TDD RED: a new disposable-database test inserted 120 earlier daily movements, confirmed a later deficit still raises SQLSTATE `23514`, then failed because `validate_investment_daily_balances()` lacked an affected-date predicate (`expected ... to match /movement_date\s*<\s*NEW\.movement_date/i`). GREEN: focused investment database 6/6 and investment API integration 32/32. Full database suite excluding the GoTrue-dependent `seed.integration.test.ts` passed 11 files / 40 tests; full web 112/112, domain 63/63, and contracts 84/84 passed. All-workspace typecheck, production Docker web build (36 static pages), English-only, and diff checks passed. Migration `0019` and the server helper sum completed pre-date ledger rows into the immutable opening, then group and validate daily closings only from the changed date forward; create and reversal routes pass that date. In the synthetic ledger, a late write's validation has 121 baseline daily groups and 1 affected daily group per pass. The 120 earlier raw ledger rows must still be summed to derive the exact prior balance; no reduction of that source read is claimed. Tests used only disposable Compose project `in-cash-out-investment-348` and its dedicated PostgreSQL volume; the active household database was not accessed. The generic migration guidance's DOWN-path check could not be run because this project's migration runner supports only forward migrations. The user approved this checkpoint on 2026-09-29 and authorized continuing with the review gap documented; independent review remains incomplete. Pause here for user review before Task 3.4.9.

**Done when:** Writes and reversals still atomically validate all affected end-of-day balances while avoiding redundant validation of dates before the earliest affected date; all balances and audit/RLS behavior remain exact. Pause for user review before Task 3.4.9.

#### Task 3.4.9: Measure investment balance aggregation on paginated history reads

- [x] Done — measured in a disposable database, reviewed, follow-up finding resolved, and Epic 3.4 checkpoint approved on 2026-09-29

**Context:** The current investment GET calculates the consolidated balance from the full effective ledger while also returning a bounded history page. This is needed to return an exact current balance but may duplicate work across requests. No balance snapshot/cache or alternate source of truth has been approved.

**Implementation vision:** Use synthetic history sizes and query plans/counts to measure the full-ledger work per page. Determine whether the current one-statement snapshot can avoid redundant work using only already-fetched rows or a safe query rewrite. Do not add a persisted cache, snapshot, new table, or stale read without explicit approval. If exact balance requires scanning the full source ledger on each request, document the measured cost and retain the financially correct query. Keep balance/history snapshot consistency and future-date exclusion intact.

**Files:**
- Modify: `apps/web/src/app/api/v1/investments/route.ts` only if a safe query-only optimization is demonstrated
- Test: `apps/web/test/api/resources.integration.test.ts`
- Add or modify: disposable performance/query-plan test harness only if needed
- Modify: `docs/implementation-log.md`

**Verification:** Capture baseline and revised query/row-scan counts across multiple synthetic ledger sizes and pages. Assert current balance and snapshot consistency remain identical; run focused and full affected tests, typechecks, production build, English-only, and diff checks. Do not run against the active household database. Pause for user review before final Epic 3.4 review.

**Measurement results (2026-09-29):** The unchanged one-statement GET was measured with PostgreSQL `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` under the application role and member claim against synthetic effective ledgers of 20, 200, and 1,000 movements. For first and deep pages at limit 5, the balance branch read exactly 20, 200, and 1,000 movement rows respectively on each page. The separate history branch read 20/6/6 rows on first pages and 4/4/4 on deep pages; PostgreSQL chose a sequential scan for the small 20-row first page and indexed or bitmap scans at larger sizes. The first page returned five items and the deep page four; balance matched the complete ledger on every page. After a new movement, a fresh GET returned the updated balance of 1,001 cents. A revised-plan comparison is not applicable because no safe query-only reduction was found: a bounded history page cannot supply the contributions outside that page, and an exact current balance must read the effective source ledger. The current one-statement snapshot and Brazil-local future-date exclusion remain intact; no cache, snapshot, summary table, stale balance, accounting-rule change, or production-query change was made. This is row-work evidence, not a latency or production-scale benchmark. The focused measurement and complete web suite passed 113/113 in disposable Compose project `in-cash-out-investment-349`, using its dedicated PostgreSQL volume and explicit test database URLs. Independent review remains incomplete by the user-approved continuation. Pause for user review before final Epic 3.4 review.

**Done when:** Either a safe query-only change reduces repeated full-history work while preserving exact balance semantics, or measurements document why full-ledger aggregation must remain without a new approved source of truth. Pause for user review.

### Epic 3.5: Rigid monthly closing and immutable snapshots

**Goal:** Close a competence only after every `planned`/`pending` item is resolved, preserve immutable revisions, carry approved balances without ordinary transactions, block all silent mutation, and permit only audited administrator reopening with a reason.
**Scope:** Database close/revision/carryover schema and constraints, mutation API gates, audit, pre-close UI, snapshots, carryover, tests/E2E.
**Dependencies:** Epics 3.1–3.4 accepted and complete decision test cases for carryover, revisions, reopen, and all affected mutation paths.
**Done when:** Close is atomic; unresolved occurrences prevent close; carryover retains origin linkage and removes the source from ordinary realization; account/Vault/Investment/loan receivable balances carry forward without income/expense; Food resets by competence; all affected historical mutations are blocked while closed; each audited reopen preserves old snapshot and next close creates a new immutable revision; all lifecycle/idempotency/household-isolation tests pass.
**Status:** Doing — Task 3.5.1 is approved and complete. Tasks 3.5.2–3.5.4 comprise one account-ledger review checkpoint and were implemented sequentially; all three are locally verified, with the grouped ledger review still required before the Epic checkpoint closes. Task 3.5.5 is implemented, independently reviewed, and approved by the user on 2026-09-30. Task 3.5.6 is now active. The user approved `settled_at` as the effective date for paid ordinary account postings on 2026-09-29. Account-balance effects, opening snapshots, their end-of-day boundary, and rejection of account-affecting events dated on or before the snapshot are approved. Existing membership role `administrator` is the approved reopen authority; revoked memberships and cross-household access must still be denied.

#### Task 3.5.1: Add dated account opening snapshots and balance-class contracts

- [x] Done — implemented, locally verified, independently reviewed, and approved by the user on 2026-09-29

**Context:** `accounts.opening_balance_cents` is currently mutable and has no effective date. There is no account posting ledger. The approved rule requires a confirmed opening amount/date for every account and prohibits treating the legacy amount as a verified zero.

**Implementation:** Add an explicit account balance class (`asset` or `credit_card_liability`) and an immutable confirmed opening snapshot with actor and timestamp. The opening is the end-of-day balance on its as-of date; only later effective postings are included. Keep legacy accounts unverified until explicitly confirmed. Validate integer cents, safe range, no future as-of date in `America/Sao_Paulo`, and household ownership. Update account API contracts, localized account setup/list UI, and migration guidance. Task 3.5.2 introduces the single append-only posting ledger and its audit-safe correction path; do not build a separate adjustment mechanism here. Account/payment-method pairing is enforced when posting effects in Task 3.5.2.

**Acceptance:** Existing accounts with only the legacy amount expose balance as unavailable, and account creation/API responses neither accept nor expose an undated legacy amount; user can confirm a dated snapshot once; direct edits cannot rewrite it or change its confirmed class, including concurrent direct database writes. Negative credit-card-liability openings are rejected while zero and positive amounts are accepted; asset sign is not restricted without an approved rule. Invalid dates, including year `0000`, future dates, and unsupported class values fail in contract/API tests; database constraints cover stored values. Forced RLS and runtime member, revoked, and cross-household access tests pass; English and pt-BR UI tests pass. Correction remains unavailable until Task 3.5.2 supplies the audited posting ledger.

#### Task 3.5.2: Add an append-only account posting ledger and ordinary transaction effects

- [x] Implemented and locally verified; grouped account-ledger review pending

**Context:** Ordinary transaction settlement currently changes transaction state but has no persisted balance effect. Effects must be recorded exactly once and roll back atomically with the corresponding financial mutation.

**Decision:** Use `settled_at` for paid ordinary account posting date, as recorded in characterization decision 31. The accounting competence remains the period for ordinary dashboard/report totals.

**Additional decisions (2026-09-29):** Reject `settled_at` dates later than the current `America/Sao_Paulo` calendar date for all paid transactions, at contracts/API and PostgreSQL boundaries. Before an opening snapshot exists, allow only an active household administrator to correct the account and/or payment method of an unposted paid legacy ordinary transaction; the correction must target an active classified account with matching semantics and be audited. Preserve all other transaction fields and occurrence/plan links. If the target account is unverified, defer its posting until opening backfill; otherwise use the normal verified-account posting rules.

**Implementation:** Add household-scoped immutable postings with source entity, competence/effective date, signed cents, actor, idempotency/source uniqueness, reversal link, and audit history. Reject any effective event that would post to an account on or before its confirmed opening snapshot date; enforce this in contracts, API, and database. Apply effective postings only for dates strictly after the snapshot. Post only on effective settlement: paid income credits an asset; paid expense debits an asset; paid credit-card purchase increases the positive liability owed. Planned and pending create no postings. Require the corresponding account for balance-affecting paid transactions. Enforce account class and payment semantics in contracts, API, and database constraints.

**Acceptance:** Domain/API/database tests cover each sign, payment method, idempotent retry, atomic failure, missing/wrong account, strictly-after-snapshot effects, rejection on and before the snapshot date, future paid-settlement rejection, audited administrator-only legacy account/payment-method correction before opening, reversals, and household isolation. Posting rows cannot be updated/deleted through application roles; only explicit compensating entries are allowed.

**Local verification:** The append-only `account_postings` migration, settlement trigger, legacy post-opening backfill, schema/API validation, and synthetic seed fixtures are implemented. The initial local run passed database integration 53/53, web 121/121, and contracts 85/85. Follow-up RED tests reproduced acceptance of future paid dates, the legacy correction deadlock, and missing mutation-response payment method; the API response issue is fixed, future dates are now rejected, and legacy account/payment corrections are administrator-only, audited, limited to metadata, and preserved through post-opening backfill. Final follow-up GREEN: database integration 55/55 across 12 files (excluding the GoTrue-dependent seed suite), web 122/122 across 22 files, contracts 87/87, all-workspace typecheck, production web Docker build, English-only, and `git diff --check HEAD`. A deterministic concurrency regression verifies that an edit racing opening confirmation reverses the backfilled posting, and repeated backfill does not duplicate it. The synthetic seed path is covered in the posting integration suite. Existing paid ordinary rows without a linked account still cannot be assigned by inference; the close preview must block those until resolved. Tasks 3.5.3–3.5.4 and the grouped independent review remain pending.

#### Task 3.5.3: Add paired transfers and credit-card payment effects

- [x] Implemented and locally verified; grouped account-ledger review pending

**Context:** A transfer currently has only one optional account link. The approved behavior requires explicit source and destination accounts, and credit-card bill payment must reduce both the funding asset and card liability without duplicating the purchase expense.

**Implementation:** Add paired source/destination transfer persistence and UI/API validation. Enforce asset→asset and asset→credit-card-liability payment semantics as applicable; both postings are atomic, dated, and idempotent. A credit-card payment only settles liability and cash; it never creates a second ordinary expense. Reject a transfer if its effective date is on or before the opening snapshot date of either account.

**Acceptance:** Tests cover required source/destination, account-class compatibility, rejection on/before either snapshot boundary, strictly-after-snapshot effects, atomic failure, idempotent retry, exact opposite reversal postings, card bill non-duplication in ordinary totals, household isolation, and UI/API localization.

**Local verification:** Migration `0023_account_transfers.sql` adds household-scoped transfer records and atomically appends both account postings for paid asset transfers or card-bill payments. Planned/pending records make no account postings and can be settled later with an explicit pair; paid transfers can only be corrected through reasoned compensating postings. The account setup UI contains a localized transfer/card-payment form and recent history. TDD RED observed missing transfer contract/table/API before implementation; focused tests verify account classes, both snapshot boundaries, no partial posting on failure, exact reversal pairs, no duplicate ordinary expense, idempotent API retry, planned settlement, and household isolation. GREEN: contracts 89/89; database integration 58/58 across 13 files excluding the GoTrue-dependent seed suite; web 124/124 across 23 files; all-workspace typecheck; production web Docker build (37 static pages); English-only check; and `git diff --check HEAD` passed. All database tests used disposable test databases; the active household database was not migrated, seeded, or queried. Grouped review of Tasks 3.5.2–3.5.4 and the user checkpoint remain pending.

#### Task 3.5.4: Post approved Vault, Loans, and Investment account effects once

- [x] Implemented and locally verified; grouped account-ledger review pending

**Context:** Vault, Loans, and Investment routes currently expose movement impacts but do not post them to a shared account ledger. Their approved movement semantics define which linked account changes.

**Implementation:** Integrate actual Vault contributions/withdrawals, loan advances/repayments, and Investment contributions/withdrawals with the posting ledger in the same database transaction as the source movement. Reversals append exact opposite postings once. Investment valuation adjustments have no account posting. Historical legacy Pix-register rows remain outside this account ledger. Do not count any of these patrimonial flows as ordinary income, expense, or result.

**Acceptance:** For each movement type, tests verify the account and patrimonial sides update atomically exactly once, repeated requests do not duplicate postings, reversal restores the account balance without altering history, valuation adjustments have no account impact, any movement dated on/before the linked account snapshot is rejected, and legacy Pix rows do not replay account effects.

**Local verification:** Migration `0024_patrimonial_account_postings.sql` posts actual Vault, loan advance/repayment, and Investment cash movements atomically to verified active asset accounts using the source movement date or Brazil-local repayment date. Planned Vault movements and Investment valuation adjustments create no account posting. Reversals append an exact opposite posting and retain the source and audit history; completed Vault movements cannot silently become cancelled. Post-opening existing source rows are reconstructed on migration or later opening confirmation, with source actors retained where audit records provide them. Repeated reconstruction is idempotent; rows on/before an account opening and legacy Pix `transactions.type='transfer'` remain outside the account ledger. No ordinary income, expense, or result flow is created. TDD RED observed all three missing source postings, an unguarded completed Vault cancellation, and absent upgrade backfill. GREEN: focused patrimonial database tests 7/7; complete database integration 65/65 across 15 files excluding the GoTrue-dependent seed suite; complete web suite 124/124 across 23 files; contracts 89/89; domain 63/63; all-workspace typecheck; production web Docker build (37 static pages); English-only check; and `git diff --check HEAD`. Tests used dedicated Compose project `in-cash-out-account-354` and disposable databases. The active household database was not migrated, seeded, or queried. Task 3.5.5 remains unstarted pending grouped review and user approval.

#### Task 3.5.5: Calculate verified balances and build the close preview

- [x] Implemented, independently reviewed, and approved by the user on 2026-09-30

**Context:** Approved closing is rigid. Every planned/pending ordinary item must be paid, cancelled, or carried over before closing; the close must show balances and unresolved actions before confirmation. The approved opening rule covers every account. Confirmed snapshots live in `packages/database/migrations/0020_account_opening_snapshots.sql`; signed and immutable postings are defined in `packages/database/migrations/0021_account_postings.sql` and extended by migrations `0022`–`0024`. The existing dashboard flow/stock path is `apps/web/src/app/api/v1/dashboard/monthly/route.ts` plus `packages/domain/src/dashboard-monthly.ts`. Food consumption and limits are already household-scoped in `apps/web/src/app/api/v1/food-budget/route.ts` and `packages/domain/src/food-budget.ts`.

**Implementation vision:** Add a pure fixed-cent domain calculation for each household account using its end-of-day opening snapshot plus every signed, immutable posting strictly after the snapshot date and through the selected competence's final calendar day. Include reversing postings by their persisted signed effect; group dates for deterministic end-of-day results and reject unsafe-cent overflow. Do not invent a nonnegative asset-balance rule. Add a read-only, authenticated household-scoped monthly-close preview API that reports the exact ordinary paid totals, separate `paid`, `cancelled`, `planned`, and `pending` counts/items, each account's verified balance/class/opening reference, missing or unsupported account setup blockers, and paid legacy ordinary transactions without an account as explicit unresolved blockers (never infer an account). Use existing approved dashboard/Food calculations for period-end Vault, Investment, loan receivable, Food limit and paid consumption; do not duplicate or alter their formulas. Mark patrimonial stocks separately from ordinary flows and state that Food does not roll over. Render the preview in a dedicated monthly-close view reached contextually from the monthly dashboard; do not add another persistent primary-navigation item. This task is preview-only: do not resolve statuses, create carryovers, close the month, persist a snapshot, or add a close-state migration; those belong to later tasks. Localize all new visible copy in English and pt-BR.

**Files:**
- Create: `packages/domain/src/account-balance.ts`
- Test: `packages/domain/test/account-balance.test.ts`
- Create: `packages/contracts/src/monthly-close.ts` and export it using the package's existing contract conventions
- Create: `apps/web/src/app/api/v1/monthly-close/preview/route.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Create: `apps/web/src/app/(protected)/monthly-close/page.tsx` and a focused preview component under `apps/web/src/components/`
- Modify: `apps/web/src/app/(protected)/dashboard/page.tsx` or its monthly dashboard component for contextual entry
- Modify: `apps/web/src/lib/language.ts` and `apps/web/src/app/globals.css`
- Test: `apps/web/test/api/resources.integration.test.ts` and focused monthly-close UI/component tests
- Modify: `docs/phase-0/financial-characterization.md` only if documenting an already-approved rule clarifies the boundary; do not add financial rules
- Modify: `docs/implementation-log.md` and this plan with evidence and limitations

**Verification:** First capture RED for missing domain calculation/preview contract and API behavior. Run focused account-balance domain tests and monthly-close API integration tests with disposable Compose databases; assert opening-date exclusion, same-day netting, exact competence-end inclusion, carry-forward, overflow rejection, missing and unsupported account blockers, all status buckets, unlinked paid legacy blockers, and household isolation. Run the complete domain and web suites, all-workspace typecheck, production web Docker build, English-only check, and `git diff --check HEAD`. Do not migrate, seed, or query the active household database.

**Local verification (2026-09-29; user review pending):** The preview uses the existing monthly dashboard calculation within the same authenticated repeatable-read database snapshot for ordinary paid totals and Vault, Investment, loan-receivable, and paid Food values. Its only new financial calculation is the pure account balance from each immutable opening plus signed postings through competence end. Every household account appears in the result, including soft-deleted, unclassified, unconfirmed, and later-opening accounts; planned/pending ordinary rows and unlinked paid legacy rows are explicit blockers. The page is read-only and linked from the monthly dashboard without a primary-navigation entry. TDD RED recorded missing domain, contract, API, and UI modules; a later API assertion failed because the opening snapshot identity was absent. GREEN: focused account-balance 4/4, preview contract 1/1, preview UI 2/2, preview API 2/2; full domain 67/67, contracts 90/90, web 132/132; all-workspace typecheck, English-only, `git diff --check HEAD`, production web Docker build (39 static pages), and isolated production `/api/health` HTTP 200. After independent review, account-posting reads were tightened to fetch only postings after a confirmed account opening; the focused domain 4/4, contract 1/1, and UI 2/2 tests, all-workspace typecheck, English-only, and diff check were rerun and passed. Code, financial-logic, and security reviews passed; the code reviewer initially noted unnecessary pre-opening posting reads (fixed and re-reviewed) and asked how soft-deleted accounts should participate. They remain included because the approved task requires every household account and soft deletion preserves the ledger; an archived account without a confirmed opening can therefore block readiness. Before implementing a persistent close, decide how an archived account can be repaired or whether the approved scope should exclude it without dropping its balance. Account-balance focused coverage measured 79.31% statements, 78.57% branches, 100% functions, and 95.45% lines. The unsupported-class branch is defensive because the current database constraint rejects unsupported classes; the integration fixture covers reachable missing-class, missing-opening, and opening-after-period blockers. Integration verification used disposable databases in isolated Compose project `in-cash-out-close-355` with dedicated volume and port; the active household database was not migrated, seeded, or queried. No migration, close state, status transition, carryover, stage, commit, or push was made. Responsive CSS and both locale renderings have component coverage; no authenticated viewport browser test was run in this checkpoint. Task 3.5.6 remains unstarted pending user approval.

**Status correction:** The user approved Task 3.5.5 on 2026-09-30. Its earlier local-verification note saying user review was pending is historical; only Task 3.5.6 now awaits review.

**Done when:** Account balances exactly equal their confirmed opening plus eligible postings through competence end without unsafe-cent arithmetic; no account or legacy paid row is silently omitted; preview totals/status buckets and patrimonial carryover agree with approved existing calculations; unauthorized households cannot read preview data; the responsive localized interface identifies every blocker and preserves the difference between ordinary flows, stock balances, and non-accumulating Food budget; all local verification passes. Pause for user review before Task 3.5.6.

#### Task 3.5.6: Resolve close decisions and create linked carryovers

- [x] Implemented, locally verified, and approved by the user (2026-09-30)

**Context:** User-approved carryover keeps the original due date, amount, category, counterparty, and planned/pending certainty, links the new occurrence to its source, marks the source `carried_over`, and prevents duplicate realized totals. Recurrence/installment origin identity and generator uniqueness must remain intact.

**Implementation:** Add an audited carryover record/child transaction with a unique source occurrence link, destination competence, original due date, amount, category, counterparty, planned/pending state, and recurrence/installment origin references. Keep the source occurrence and its original series/sequence identity in history as `carried_over`; do not allocate a second recurrence slot or installment number. The recurrence/installment generator must recognize the existing source slot and never regenerate it. Create child and source transition atomically and idempotently. Exclude the source from totals, and include the child only in its destination competence according to status.

**Acceptance:** Integration tests cover every status/decision, retry, transaction rollback, source linkage/audit, recurrence and installment provenance, stable series numbering, generator uniqueness after carryover, source exclusion and destination inclusion, and no duplicate totals. The UI prevents closing until every required decision is complete.

**Verification and approval (2026-09-30):** The localized decision flow supports confirming, paying, cancelling, and carrying over unresolved items; carryover preserves due date and planned/pending certainty, links source and destination immutably, and is idempotent. Focused database-backed schema tests passed 6/6 in isolated project `in-cash-out-close-356`; focused monthly-close API tests passed 5/5 in isolated project `in-cash-out-close-356b`, including planned carryover, source exclusion, destination inclusion, and totals without duplication. Web unit/component tests passed 105/105 across 23 files (integration files excluded); contracts passed 94/94 across 13 files; domain passed 67/67 across 9 files; all-workspace typecheck passed. The full database suite did not produce a result at the time; Task 3.5.7 subsequently ran the database suite excluding the GoTrue-dependent seed test. The user approved continuing with Task 3.5.7 on 2026-09-30. This does not approve Epic 3.5 or Phase 3.

#### Task 3.5.7: Persist immutable close revisions and audited administrator reopen

- [ ] Implemented and locally verified; awaiting user review checkpoint (2026-09-30)

**Context:** A closed competence blocks all mutations that affect it. Reopen requires a reason and active administrator membership; old snapshots remain immutable and each later close creates a new revision.

**Implementation:** Add close revision and immutable snapshot schema with household/competence/revision uniqueness, calculation inputs or stable references, metric values, stock balances, actor/time, and audit. Close all decisions and snapshot creation atomically. Add reopen with a non-empty reason, explicit active `administrator` membership verification, audit event, and preserved previous revision. Reclosing after reopen appends a revision; it never overwrites the old one.

**Acceptance:** Database/API tests verify one atomic revision, immutable snapshots, revision sequence after reopen, reason enforcement, active administrator allowed, member/revoked administrator/cross-household denied, and concurrent duplicate close/reopen behavior.

**Local verification (2026-09-30):** Migration `0026_monthly_close_revisions.sql` persists append-only household/competence/revision snapshots containing the complete validated monthly-close preview and append-only reopen events. Competence state derives from its latest revision and whether that revision has a reopen event; no mutable snapshot is overwritten. A session advisory lock is acquired before the `REPEATABLE READ` transaction, held through commit/rollback, and released in `finally`; authorization, blocker checks, and snapshot reads therefore use a fresh serialized snapshot. Reopen requires a nonblank reason and active administrator membership in both the API and database trigger/RLS. History is household-scoped and newest-first.

TDD RED recorded the missing revision relation and API route. A deterministic security regression then failed as expected: an administrator revoked while waiting on the competence lock still received HTTP 200. After moving lock acquisition ahead of snapshot creation, the regression returned HTTP 404 because revoked memberships are hidden by household RLS. Deterministic lock-held API tests verify that queued duplicate closes resolve to HTTP 201/409 with one revision, duplicate reopens resolve to HTTP 200/409 with one event, and a revoked administrator cannot reopen. GREEN: monthly-close schema/API tests passed 4/4 across 2 files; full web tests passed 157/157 across 25 files; database integration passed 72/72 across 17 files excluding the GoTrue-dependent seed test; contracts passed 96/96 across 13 files; all-workspace typecheck passed. Independent code, financial-logic, and security reviews found no remaining actionable findings; query/index paths were reviewed for performance. Integration databases were created only under disposable Compose project `in-cash-out-close-356b`; the active household database and older `in-cash-out-close-356` project were not accessed. English-only and diff checks are recorded in the implementation log. No monthly-close lifecycle E2E, mutation guards, deployment, staging, commit, or push are included; mutation guards and full UI/E2E remain Tasks 3.5.8 and 3.5.11. Pause here for user review before Task 3.5.8.

#### Task 3.5.8: Guard ordinary transactions, account and Food-budget mutations

- [x] Implemented, locally verified, independently reviewed, and approved by the user (2026-10-01)

**Implementation:** Add a shared competence guard for ordinary transaction create/edit/delete/settle/cancel/reverse, account-opening confirmation/correction and Food budget changes. Include imports if/when such a write path exists; do not create an import feature. Ensure each write checks the affected competence inside the same database transaction as its mutation.

**Acceptance:** A route/database test manifest covers every ordinary/account/Food write path in open, closed, and reopened periods. Affected closed periods return a stable localized problem response; unrelated open competences remain writable; household isolation and audit checks pass.

**Write-path manifest:** Ordinary transaction writes are `POST /api/v1/transactions`, `PATCH`/`DELETE /api/v1/transactions/{id}`, and `POST` to the `confirm`, `settle`, and `cancel` actions. `PATCH` guards both its stored and requested competence, including legacy account corrections. Account opening confirmation is `POST /api/v1/accounts/{id}/opening`; opening snapshots are immutable and have no correction route. Food limit writes use `PUT /api/v1/food-budget`. No ordinary transaction reversal endpoint or import write path exists; neither is invented here. Recurrence/installment writes and worker generation belong to Task 3.5.9; Vault, loan, Investment, account-transfer and other remaining balance-affecting writes belong to Task 3.5.10.

**Implementation and local verification (2026-09-30):** A shared transaction-scoped advisory-lock guard checks the latest close revision and audited reopen event for every affected competence. Transaction mutations lock and re-read the current row before checking; competence-changing edits check both source and destination. Account openings serialize against household close locks and are rejected when their as-of date would affect a still-closed snapshot. Food-budget updates check their competence within the same transaction. Closed-period errors return the stable `competence_closed` problem code and are translated through the shared EN/pt-BR catalog in transaction, Food, and account-opening forms. The close/reopen session-lock order is shared to make writes deterministic against a concurrent close or reopen.

TDD RED for transaction creation and Food-budget updates returned HTTP 201/200 instead of 409 before the guard. GREEN covers create/edit/delete/confirm/settle/cancel against a closed competence; edit attempts both out of and into a closed competence; same-household open competence writes; other-household writes; successful writes after audited reopen; Food budget writes; account opening before, after, and following reopen; stable API error codes; unchanged state and no mutation audit on denials; and an audit row for a permitted transaction create. No schema migration was needed. The full web suite passed 160/160 across 26 files, including the final edit-direction/audit assertions; focused guard/API-error tests passed 6/6. All-workspace typecheck, English-only check, and `git diff --check` passed. Tests used only disposable databases under Compose project `in-cash-out-close-356b`; the active household database was not queried, migrated, or seeded. Independent Luna code, financial-logic, and security reviews reported no actionable findings. The user approved this checkpoint on 2026-10-01. No staging, commit, push, or PR was performed.

#### Task 3.5.9: Guard recurrence, installment and worker mutations

- [ ] Implementation and local verification complete; review checkpoint pending

**Implementation:** Guard recurrence rule/occurrence edits and generation/promotion, plus installment plan/rebalance/occurrence changes, according to every affected competence. Worker behavior against closed periods must be deterministic, observable, idempotent, and must not silently mutate a closed month. Preserve unrelated future work and approved series history.

**Acceptance:** Tests cover rule changes crossing closed and open periods, due-date equalities, generated occurrences, carryover slots, installment numbering, retry, worker restart, and household scope. A route/job manifest maps all such writes to their guard.

**Write-path manifest:** Recurrence rule writes are `POST /api/v1/recurrences` and `PATCH /api/v1/recurrences/{id}`; occurrence edits use the same `PATCH` with `editScope: occurrence` or `series`. `GET /api/v1/recurrences/{id}/occurrences` and `GET /api/v1/recurrences/{id}/occurrences/{occurrenceId}/audit` are read-only. Installment writes are `POST /api/v1/installment-plans`, `PATCH /api/v1/installment-plans/{id}` (total rebalance), `POST /api/v1/installment-plans/{id}/cancel`, and `PATCH /api/v1/installment-plans/{id}/installments/{occurrenceId}` (amount, due date, and/or competence). Plan and occurrence `GET`/audit routes are read-only. The recurrence worker runs `create_recurrence_occurrence` for generated dates and `promote_due_recurrence_occurrences_detailed` for due planned occurrences; the legacy `promote_due_recurrence_occurrences` wrapper retains its integer return contract. Carryover is handled by the already approved monthly-close decisions route and preserves the source recurrence/installment slot without allocating another sequence number. There is no installment background job or occurrence deletion route.

**Verification and review-finding fixes (2026-10-01):** TDD RED/GREEN and full test results are recorded in the implementation log. Review identified a promotion/API lock-order deadlock risk and a confirmed same-day series edit that left today's occurrence unchanged. Migration `0028_recurrence_promotion_lock_order.sql` locks a deterministic candidate row set before competence advisory locks and promotes only those locked candidates; a database concurrency regression verifies that the worker does not own the competence lock while waiting on an occurrence transaction row. A web integration regression verifies a confirmed same-day series edit updates the current occurrence. Web passed 164/164 across 26 files; database integration passed 74/74 across 17 files excluding only the GoTrue-dependent seed test; contracts 96/96, domain 67/67, and worker 11/11; all-workspace typecheck and English-only check passed. The independent review and user checkpoint remain pending. Epic 3.5 and Phase 3 remain in progress.

#### Task 3.5.10: Guard Vault, Loans, Investments and remaining balance-affecting mutations

- [ ] Not started

**Implementation:** Guard effective/reversed Vault, loan, and Investment movements, account classification/opening, and any additional inventoried write path that can affect a closed competence. Require audited reopen for retroactive effects and enforce protections for alternate database clients. Do not include nonexistent import automation or unrelated deployment work.

**Acceptance:** A route/database/job manifest covers every remaining write path. Tests verify each is blocked in a closed competence, allowed after audited reopen, leaves unrelated periods writable, and preserves audit/idempotency/household isolation.

#### Task 3.5.11: Complete closing lifecycle UI and end-to-end verification

- [ ] Not started

**Context:** The approved feature must be usable in the web app and covered end to end before Epic 3.5 is complete.

**Implementation:** Complete localized monthly close preview, decision/resolution flow, confirmation, immutable revision history, administrator-only reopen reason flow, and clear read-only closed-period states. Preserve the existing visual system, keyboard support, focus visibility, responsive layouts, and reduced-motion behavior. Add Playwright coverage using a disposable isolated Compose database only; do not migrate or seed the active local household database.

**Acceptance:** E2E covers close blocked by unresolved items, all decisions, successful close, blocked post-close mutation, denied member reopen, administrator reopen with reason, later revision, carryover history, and account/stock snapshots. Run relevant domain/contracts/database/API/component/E2E tests, typechecks, English-only check, and `git diff --check`; record the results and limitations in the implementation log. Pause for user review; do not mark Epic 3.5 complete until all tests and review findings are resolved.

### Epic 3.6: Integrated dashboard and final reconciliation

**Goal:** Verify the complete monthly/annual dashboard, forecast, investments, filters, carryover, close revisions, and drilldowns together against approved source data.
**Scope:** Full-stack test fixtures, integration/E2E suites, accessibility and responsive checks, reconciliation report, documentation.
**Dependencies:** Epics 3.1–3.5 accepted.
**Done when:** Full suites pass, every comparable spreadsheet value is within BRL 0.01 per indicator/competence, audit and RLS are intact, English-only checks pass, and all six checkpoints are user-approved. Only then may Phase 3 be marked complete.

## Phase gates

| Unit | Base | Review | Validation | Coverage | Expensive | Manual test |
|------|------|--------|------------|----------|-----------|-------------|
| 4 | 0cf1322 | | | | | |
| Epic 3.4 | 0cf1322 | issues_found: 2 High in API slice; remaining slices deferred | approved for Task 3.4.5 only | | | |

- Sequential execution only; no later checkpoint begins before tests, reconciliation evidence, documentation, and explicit user review for the current checkpoint.
- The source spreadsheet is a hard dependency for checkpoints with comparable source flows (3.1–3.3 and final integration 3.6) because the user requires reconciliation after those batches. It has been reviewed read-only but remains outside the repository. Account-ledger and closing correctness are validated against approved rules and synthetic/disposable test data; unavailable historical source balances must not be inferred.
- Do not implement dashboard behavior from spreadsheet appearance alone if it contradicts the approved decision record; report the discrepancy and ask before changing formulas.
- Keep Phase 2 marked in progress as previously directed. Starting Phase 3 does not authorize closing Phase 2 or implementing Phase 4/5 deployment work.
- Proxmox, Kubernetes, hosting, import automation, and production hardening remain out of scope.
