# Loan Edit and Removal — Mini Plan

> **For implementers:** This is a single-worktree, sequential mini plan. Preserve
> the approved financial invariants and run all tests against isolated data only.

**Goal:** Let household members edit every field of a non-cancelled loan and permanently remove a selected loan together with its linked repayments, audit events, and account postings.

**Scope:** Fund/Pix loan API, database guard, audit history, and the Family section interface.

## Epic 1.1: Audited loan correction and removal

**Goal:** Non-cancelled loans can be fully corrected; loans in any status can be permanently deleted with all associated data, unless an affected competence is closed.
**Scope:** `packages/contracts`, `packages/database/migrations`, `apps/web/src/app/api/v1/fund-pix`, `apps/web/src/components/fund-pix-manager.tsx`, and their tests.
**Dependencies:** none
**Done when:** All loan fields can be edited on non-cancelled loans; effective repayments remain unchanged and the principal cannot fall below their sum; each changed account movement is corrected by immutable reversal and replacement postings; edits affecting a closed competence are blocked until audited reopening; explicit permanent removal deletes the selected loan, its repayments, audit events, and related account postings in one operation; removals affecting a closed competence are blocked until reopening; cancelled loans remain in a separate expandable history section until permanently removed.
**Status:** Complete — the household loan workflow is available from Family.

#### Task 1.1.1: Add an audited full-term edit contract and API

- [x] Done

**Context:** `POST /api/v1/fund-pix` creates receivables, while `POST /api/v1/fund-pix/{id}/cancel` cancels them. The database currently treats all advance terms as immutable. Existing history must remain intact.

**Implementation vision:** Add a strict complete-edit contract for description, counterparty, principal cents, advance date, nullable due date, and source account; reject empty/invalid updates. Add an idempotent `PATCH /api/v1/fund-pix/{id}`. Lock the advance row, all affected accounts, and the relevant month-close keys. Preserve repayment rows and reject any new principal below the sum of effective paid repayments. Recompute the stored repayment status from that total. Append a reversal of the current active advance posting and a replacement posting when account, principal, or advance date changes; never update or delete prior postings. Require the old and new competencies to be open (or audited-reopened), and require the target account to be active, verified, asset-class, and dated after its opening snapshot. Add a migration that relaxes only the advance-term guard needed for this controlled path and updates the posting trigger to make corrections atomic. Audit triggers must record before/after state and posting revisions.

**Files:**
- Create: `apps/web/src/app/api/v1/fund-pix/[id]/route.ts`
- Create: `packages/database/migrations/0034_fund_pix_advance_edits.sql`
- Modify: `packages/contracts/src/fund-pix.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Test: `packages/database/test/fund-pix.integration.test.ts`

**Verification:** Run focused API integration and database migration tests using disposable test databases; assert edits preserve paid repayment rows, reject principal below paid total, append linked posting reversals/replacements, are denied on closed old/new competencies, and create auditable before/after history.

**Done when:** The API accepts the full approved loan terms, enforces repayment/account/close rules under locks, honors idempotency, and atomically writes auditable posting revisions without changing repayment records.

#### Task 1.1.2: Add edit and cancel actions to the loan interface

- [x] Done

**Context:** `FundPixManager` already displays repayment history, cancellation actions, and per-loan audit history. Cancelled rows currently remain mixed into the primary list.

**Implementation vision:** Add a localized edit modal for description, counterparty, principal, advance date, optional due date, and source account, with save/loading/error states and the current values prefilled. Add an explicit cancel action that requires a reason and calls the audited cancellation endpoint. Keep non-cancelled loans in the primary list and place cancelled loans in a collapsed “Cancelled records” section with their audit history available.

**Files:**
- Modify: `apps/web/src/components/fund-pix-manager.tsx`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/lib/app-navigation.ts`
- Modify: `apps/web/src/app/(protected)/household/page.tsx`
- Test: `apps/web/test/components/fund-pix-manager.test.tsx`
- Test: `tests/e2e/fund-pix.spec.ts`

**Verification:** Component and household navigation tests pass. Focused API integration uses the integration harness's disposable database; it verifies full-field updates, repayment preservation, append-only posting reversals/replacements, and rejection below received repayments. The user's active financial records were not used by tests.

**Done when:** Users can edit eligible loans and cancel eligible loans; cancellation and edits remain auditable in both languages; paid repayments and account effects are unchanged.

#### Task 1.1.3: Add explicit permanent deletion for loans in any status

- [x] Done

**Context:** The user explicitly requested that deleting a loan also erase its audit history and account-ledger effects, including when the loan is cancelled or repaid. This is different from cancellation and cannot be undone.

**Implementation vision:** Add an idempotent permanent-removal endpoint backed by a narrowly scoped `SECURITY DEFINER` database function. The function locks the loan and affected accounts, takes the monthly-close competence locks, refuses deletion if any affected competence remains closed, deletes only posting rows for this loan and its repayments in reversal-safe order, then deletes the linked repayment/advance rows and their audit events. The UI offers the action for every status with a second confirmation that states exactly what will be erased. Preserve idempotency records so a retried HTTP request cannot recreate or repeat the deletion.

**Files:**
- Create: `packages/database/migrations/0035_fund_pix_permanent_removal.sql`
- Create: `apps/web/src/app/api/v1/fund-pix/[id]/remove/route.ts`
- Modify: `packages/contracts/src/fund-pix.ts`
- Modify: `apps/web/src/components/fund-pix-manager.tsx`
- Modify: `apps/web/src/lib/language.ts`
- Modify: `apps/web/src/app/api/v1/openapi.json/route.ts`
- Test: `apps/web/test/api/resources.integration.test.ts`
- Test: `apps/web/test/components/fund-pix-manager.test.tsx`

**Verification:** Use disposable integration databases to remove completed and cancelled samples, assert that their loans, repayments, account postings, and corresponding audit events are gone, verify idempotent replay, and verify a closed competence blocks removal without deleting anything. Do not use the household's live financial records as test data.

**Done when:** Permanent removal succeeds only after confirmation and only for an active household member; it removes exactly the selected loan's linked data, leaves unrelated data intact, honors monthly-close guards and idempotency, and is available in both interface languages.
