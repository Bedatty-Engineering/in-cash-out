# Household Income Configuration — Implementation Plan

## Objective

Add an authenticated Income configuration page for named participant and company income information. Store participant salary, vacation pay, and 13th salary configuration separately from company dividend and monthly revenue information, using integer cents. Keep business revenue visibly separate from household income and do not aggregate unlike source amounts into one household total.

## Confirmed decisions and boundaries

- The original configured household total across PF and PJ sources is superseded. Monthly company revenue is business-only and must not be included in a household-income total.
- Each participant's net 13th salary is entered independently; the application does not derive it.
- Company information includes dividends and monthly revenue. Monthly revenue is a business-only reference value. Actual dividends count as household income only when received and recorded as a paid income transaction.
- Each participant owns their PF configuration, identified by their authenticated household-member identity. Household members can view all configured household and company information.
- Income configuration is reference data, not a transaction. It neither creates transactions nor forecasts and does not directly affect transaction indicators.
- No tax, deduction, bonus, vacation-pay, thirteenth-salary, dividend, or monthly-revenue calculation is inferred from another value.
- All repository code, comments, user-facing copy, and documentation remain in English.

## Scope correction (2026-09-28)

This plan now reflects the user's clarified spreadsheet model. The existing income-source contract/UI does not yet satisfy this corrected scope and requires a future implementation update and tests.

- Keep income configuration/reference data separate from income transactions. Actual household income enters realized totals only when recorded as a received (`paid`) income transaction. Configuration does not create a forecast or transaction by itself.
- Configure participant monthly salaries, vacation pay, and 13th salary, and company dividends and monthly revenue as separate values.
- Treat monthly company revenue as business-only. It is not household income. Count dividends as household income only when actually distributed/received and recorded as a paid income transaction.
- Do not infer vacation pay, 13th salary, dividend, tax, deduction, or monthly-revenue calculations from other configured amounts.
- Keep Food Allowance as a separately categorized received benefit/income transaction. Do not net it against Food expenses.

## Implementation steps

### Step 1 — Persist decisions and define contracts

- Update the Phase 0 financial characterization with the confirmed income-configuration rules and explicit non-rules.
- Add a strict income-source contract for PF/PJ, source kind, participant ownership, name, non-negative safe integer-cent amounts, and household-scoped list/create/update input.
- Add contract tests for valid participant/company sources and rejected category/kind combinations, invalid names, and invalid amounts.

**Acceptance:** contract tests fail before implementation and pass after; no unconfirmed financial behavior is represented as a rule. Run `npm test --workspace @in-cash-out/contracts -- --run`.

### Step 2 — Add tenant-isolated storage and API

- Add a forward-only PostgreSQL migration for household income sources with PF/PJ and source-kind constraints, integer-cent values, and household scoping.
- Apply existing member read/write policy and audit-trigger conventions; keep API authorization household-scoped.
- Add list/create/update endpoints and integration coverage for validation, persistence, auditing, and household isolation.

**Acceptance:** database/API integration tests pass against the local Compose database; migration is idempotent through the existing migration runner; unrelated transaction totals remain unchanged. Run the focused database and web integration tests.

### Step 3 — Add the Income interface

- Add an Income route and navigation item.
- Provide participant and company source forms, edit existing sources, and display the configured household monthly total.
- Use the existing responsive dark-blue/cyan design tokens and English-only copy.

**Acceptance:** component tests cover form payloads, source labels, total aggregation, and error states; authenticated route is reachable; mobile and desktop layouts remain usable. Run web tests, typecheck, lint, and English-only validation.

### Step 4 — Verify and document

- Run the full unit/integration test suite and local Compose build/start checks.
- Record each step's commands, outcomes, limitations, and decisions in the implementation log and update this plan.

**Acceptance:** all available checks pass, documentation records exact evidence, and no Proxmox, Kubernetes, or production resources are introduced.

## Status

- Step 1: Complete
- Step 2: Complete
- Step 3: Complete
- Step 4: Complete
