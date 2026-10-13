# Epic 3.4 Review Findings — Mini Plan

> **For implementers:** Execute the independent streams in parallel on the current branch and worktree. Run the integration checkpoint only after all streams are complete. Use test-driven development for behavior fixes. Do not commit, push, open a PR, or change branches.

**Goal:** Resolve the actionable Epic 3.4 review findings while preserving approved financial semantics and removing real workbook aggregates from the repository fixture.

**Scope:** Dashboard API reads, the investment manager, annual visual evidence fixtures and harness, and Epic 3.4 documentation.

## Streams

| Epic | Delivers | Depends on | Files |
|------|----------|------------|-------|
| 1.1 | Consistent monthly and annual dashboard snapshots; bounded historical repayment reads and measured page-scan assertion | none | Dashboard API routes and API integration tests |
| 1.2 | pt-BR decimal input and explicit stale-ledger state after refresh failure | none | Investment manager and component tests |
| 1.3 | Synthetic-only reconciliation fixture, state-specific visual capture checks, accurate story naming, and corrected stock-history documentation | none | Storybook/evidence files, fixture tests, and Epic 3.4 docs |
| 1.4 | Cross-stream verification and final documentation status | 1.1, 1.2, 1.3 | verification only |

### Epic 1.1: Dashboard read consistency and bounded repayment history

**Goal:** Each dashboard response reads one coherent database snapshot, and period-specific reads avoid loading repayment rows after the requested period.
**Scope:** Monthly and annual dashboard API routes and their integration coverage.
**Dependencies:** none
**Done when:** A regression test demonstrates snapshot consistency across concurrent writes; queries exclude post-period repayments while preserving earlier repayments needed for period-end receivable balances; the investment history measurement asserts a page-size bound; affected integration tests pass.
**Status:** Done

#### Task 1.1.1: Make dashboard reads snapshot-consistent and period-bounded

- [x] Done

**Context:** Epic 3.4 review found separate monthly/annual queries use independent READ COMMITTED snapshots, repayment reads include later periods, and the history measurement does not assert its scan bound.

**Implementation vision:** Add a deterministic database integration regression for a concurrent commit between route queries, then use a transaction-level repeatable snapshot or a single-statement query. Bound repayment `paid_at` at the requested competence/year end without excluding repayments before that end which affect the ending receivable balance. Extend the existing measurement test to assert the historical page scan does not exceed the requested page plus its look-ahead row. Preserve Brazil-local competence boundaries and current financial totals.

**Files:**
- Modify: `apps/web/src/app/api/v1/dashboard/monthly/route.ts`
- Modify: `apps/web/src/app/api/v1/dashboard/annual/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`

**Verification:** Run focused dashboard and investment-read API integration tests in a disposable database; confirm each regression fails before its production fix and passes afterward.

**Done when:** Concurrent changes cannot produce a mixed-snapshot dashboard response, repayment reads are bounded by the requested period end while retaining valid earlier payments, and the read measurement enforces its pagination bound.

### Epic 1.2: Locale-aware investment inputs and stale-data feedback

**Goal:** Investment users can enter cents using the selected locale and can distinguish cached ledger data from a successful current refresh.
**Scope:** Investment manager and its component tests.
**Dependencies:** none
**Done when:** pt-BR comma input parses to exact cents; en-US period input remains valid; failed refresh after a prior success clearly marks or hides stale balance/history; component tests pass in both states.
**Status:** Done

#### Task 1.2.1: Fix localized decimal entry and stale ledger presentation

- [x] Done

**Context:** Review found `parseInvestmentCents` only accepts a period although the manager supports pt-BR, and a refresh failure can leave previously loaded financial values looking current.

**Implementation vision:** Add focused failing tests for comma input in pt-BR and a failed refresh after an already successful load. Normalize the decimal separator according to the active locale before exact-cent parsing; keep invalid/mixed separators rejected. On refresh failure, retain the values only if the UI visibly labels them stale; otherwise clear them. Localize all new text in English and pt-BR.

**Files:**
- Modify: `apps/web/src/components/investment-manager.tsx`
- Test: `apps/web/test/components/investment-manager.test.tsx`

**Verification:** Run the focused component suite and web typecheck.

**Done when:** Locale-specific amounts are accepted without floating-point conversion, invalid values remain rejected, and no previously loaded balance/history can be mistaken for refreshed data after an error.

### Epic 1.3: Synthetic visual evidence and accurate source limitations

**Goal:** Repository fixtures contain synthetic values only and visual evidence proves each intended story state rendered.
**Scope:** Reconciliation fixture and tests, Storybook stories, visual evidence harness, and Epic 3.4 documentation.
**Dependencies:** none
**Done when:** No workbook-derived financial amounts remain in repository fixtures; formula tests still validate the same relationships and one-cent tolerance; screenshot capture asserts a state-specific marker; loading and error states are named accurately; Investment history limitations distinguish incomplete source movement history from no movement records.
**Status:** Done

#### Task 1.3.1: Replace real aggregates and strengthen visual-evidence assertions

- [x] Done

**Context:** Review found the reconciliation JSON contains source-workbook totals, the harness only checks a generic Storybook root, the combined loading/error story has only a loading state, and a limitation statement overstates the absence of Investment history.

**Implementation vision:** First update fixture tests to require an explicitly synthetic fixture and retain all aggregate formula relationships without copying any source values. Replace fixture values with newly generated synthetic cent amounts. Make the evidence harness assert a unique visible heading/marker for the expected state before each capture. Either add a real error story and capture it, or rename the state/story as loading-only and update evidence metadata consistently. Correct the source limitation wording: named investment contributions exist, but a complete dated movement/valuation history for historical closing-balance reconstruction is unavailable; Vault history remains unavailable.

**Files:**
- Modify: `apps/web/test/fixtures/dashboard-reconciliation.json`
- Modify: `apps/web/test/components/annual-story-fixtures.test.ts`
- Modify: `apps/web/src/stories/annual-dashboard.stories.ts`
- Modify: `apps/web/test/components/annual-loading-story.test.tsx`
- Modify: `tests/visual-evidence/evidence.spec.ts`
- Modify: `docs/phase-0/financial-characterization.md`
- Modify: `docs/implementation-log.md`
- Modify: `docs/plans/2026-09-27-phase-3-dashboard-closing.md`
- Modify: `docs/ring-running-dev-cycle-frontend/visual-evidence/3.4.5/evidence.md`

**Verification:** Run focused fixture/story tests and the visual evidence harness against a built Storybook preview. Search the repository for old workbook-derived amounts and verify no source amounts or identifying metadata remain in the fixture.

**Done when:** Tests retain formula and tolerance coverage using synthetic-only values, each captured state is asserted by a unique rendered marker, story names match rendered states, and documentation accurately records the remaining source-data limitations.

### Epic 1.4: Integrated verification

**Goal:** The review fixes integrate without disturbing unrelated local work or approved financial behavior.
**Scope:** Verification only.
**Dependencies:** Epics 1.1, 1.2, and 1.3
**Done when:** Focused tests, full web suite, web typecheck/build, English-only check, and diff whitespace check pass; no database command targets the active household database; all review findings are either resolved or explicitly documented.
**Status:** Done
