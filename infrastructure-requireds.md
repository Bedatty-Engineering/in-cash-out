# in-cash-out — Solution Requirements and Architecture

> Living product and architecture document. This version records the existing 2026 household-finance spreadsheet, the proposed decisions for the system's first version, and the points that still require validation before implementation.

**Status:** Phases 0 and 1 are implemented locally. Phase 2 recurrence/history, installment persistence/UI, Food persistence/API/UI, Vault, and a loans/receivables feature currently labeled Fund/Pix are implemented locally. The 2026-09-28 spreadsheet clarification requires separating legacy Pix reporting from loans and updating income and investment fields. Phase 3.1 is in progress with the approved cross-cutting Pix formula and transaction payment-method support. Phase 2 remains in progress per the user's explicit direction. No aggregate current account-balance formula is introduced.
**Language:** English
**Functional source:** Existing household-finance Google Sheets workbook for 2026
**Reference scope:** sheets `January` through `December`, `Analysis!A3:H15`, and `Dashboard`

---

## 1. Executive summary

The system will be a shared financial application for a couple, accessible by browser and mobile phone. It will replace the fragmented operation across twelve monthly sheets with a single transaction database, preserving the calculations already used for income, expenses, results, Vault, Food, Pix payment outflows, loans/repayments, and Investments.

The spreadsheet will remain the migration source, reconciliation instrument, and export format. The system's official data source will be a PostgreSQL database with history, authentication, access control, and secure automations.

### Expected outcome

- Record and track income, expenses, installments, and recurring commitments.
- View actual and forecast figures without switching monthly sheets.
- Share data between two people with change traceability.
- Automate recurrences, installments, alerts, monthly closing, and backups.
- Reproduce the spreadsheet's results before adding new rules.

---

## 2. Current context

### 2.1 Capabilities identified in the spreadsheet

- Twelve monthly sheets, from `January` through `December`.
- Separation of personal and shared expenses.
- Types such as recurring monthly, one-time, and installment.
- Statuses such as paid and open.
- Income sources and forecasts.
- Tracking for Vault, Food, loans/repayments, and Investments, plus Pix as a transaction payment method.
- Annual consolidation in `Analysis!A3:H15`.
- Annual dashboard in the `Dashboard` sheet.
- Formulas and cross-sheet references to consolidate results.

### 2.2 Limitations motivating the system

- The monthly structure repeats tables and formulas twelve times.
- Layout changes can break cell references.
- Text values such as `Paid` and `Null` represent states but do not form a validated model.
- Recurrences and installments depend on manual maintenance or distributed formulas.
- There is no reliable audit trail for changes.
- The spreadsheet does not provide adequate access isolation or transactional rules.
- Evolving the dashboard requires workarounds for Google Sheets chart limitations.

---

## 3. Goals and non-goals

### 3.1 First-version goals

1. Centralize every financial transaction in a single database.
2. Reproduce the spreadsheet's monthly and annual totals.
3. Allow shared use with individual authentication.
4. Automate recurrences, installments, and monthly closing.
5. Deliver a responsive dashboard with monthly and annual views.
6. Import spreadsheet history and export data when necessary.
7. Maintain change history and enable safe corrections.

### 3.2 Outside the initial scope

- Payment initiation or money movement.
- Investment recommendations.
- Tax accounting or income-tax filing.
- Open Finance bank connectivity.
- Automatic real-time asset pricing.
- Support for multiple families as a commercial product.

These items may enter later phases after the financial core has been validated.

---

## 4. Users, roles, and permissions

### 4.1 Initial roles

| Role | Permissions |
|---|---|
| Space administrator | Invite or remove a member; configure categories, integrations, rules, and exports |
| Member | Create, edit, pay, cancel, and view transactions in the shared space |

### 4.2 Access rules

- Each user can access only the couple's financial space to which they belong.
- Both members can view shared data.
- Transactions can be classified as `He`, `She`, or `Shared`.
- Every relevant change records the user, date, previous state, and subsequent state.
- Functional deletions must be logical, allowing restoration and auditing.

---

## 5. Functional glossary

| Term | Proposed definition |
|---|---|
| Accounting period | Month to which the income or expense belongs |
| Actual | Amount actually received or paid |
| Forecast | Amount planned for a future accounting period or not yet settled |
| Total Income | Sum of income included in the accounting period |
| Total Expenses | Sum of expenses included in the accounting period |
| Total Result | `Total Income - Total Expenses` |
| Vault | Reserve separated from the ordinary-expense flow |
| Fund/Pix (legacy label) | Historical spreadsheet label clarified on 2026-09-28 as Pix payment outflows, separate from the loans/repayments register |
| Investments | Net-worth amount or contribution recorded for tracking |
| Recurrence | Rule that generates new transactions at defined intervals |
| Installment | One occurrence of a purchase divided into a finite number of payments |
| Monthly closing | Immutable consolidation of an accounting period's indicators |

> The definitions of Vault, Pix payment outflows, Loans/Repayments, and Investments must be confirmed before accounting rules are frozen. The system will begin by reproducing the spreadsheet's results exactly.

---

## 6. Functional requirements

### RF-01 — Authentication and shared space

- Sign in with email and password or a magic link.
- Recover access securely.
- Invite the couple's second member.
- End sessions and revoke access.
- Maintain a single shared financial space in the first version.

### RF-02 — Transaction registration

Each transaction must have:

- description;
- type: income, expense, transfer, contribution, or withdrawal;
- positive monetary amount stored in cents;
- optional category and subcategory;
- responsible party: He, She, or Shared;
- source or destination account;
- accounting period;
- due date;
- payment or receipt date;
- status;
- optional note and receipt;
- optional link to a recurrence or installment plan.

### RF-03 — Transaction states

Minimum states:

- `planned`: forecast;
- `pending`: confirmed, not yet settled;
- `paid`: paid or received;
- `overdue`: past due;
- `cancelled`: cancelled;

Rules:

- A paid transaction requires a settlement date.
- A cancelled transaction is excluded from actual totals.
- The system calculates `overdue` from the due date; the user need not mark it manually.
- Changing a closed transaction requires reopening the accounting period or creating an adjustment transaction.

### RF-04 — Income

- Configure household income sources for participant monthly salaries, vacation pay, thirteenth-month salary, company dividends, and monthly company revenue.
- Keep income-source configuration separate from actual income transactions; configured values do not enter realized or forecast totals directly.
- Record actual household income as a transaction when received. Only dividends actually received count as household income from the company.
- Treat monthly company revenue as business-only and exclude it from household income and household result.
- Keep the source and responsible party on each actual household income transaction.
- Record received Food Allowance as its own ordinary income transaction, separately from Food expenses; do not offset it against the Food budget or spending.

### RF-05 — Expenses

- Register recurring, one-time, and installment expenses.
- Mark expenses as paid individually or in bulk.
- Filter by responsible party, category, account, status, and period.
- Identify overdue and upcoming expenses.
- Allow adjustments without deleting the original history.
- Record payment method, including Pix, independently from expense category. Pix is not an expense category or a standalone page.
- Food expenses may be paid from a food-benefit account/card, by Pix, or by credit card. They remain Food expenses and count once in ordinary expenses.

### RF-06 — Recurrences

- Create monthly, weekly, annual, or custom recurrences.
- Provide a start date and optional end date.
- Generate future occurrences idempotently, without duplication.
- Change only one occurrence or that occurrence and all future ones.
- Pause and reactivate a recurrence.
- Preserve already-paid occurrences when the rule changes.
- Display the complete occurrence and audit history on demand, using stable pagination.

### RF-07 — Installment plans

- Record the total number of installments and the initial installment.
- Generate future due dates automatically.
- Display `current installment/total`.
- Allow early payment, cancellation, and adjustment of future installments.
- Do not change settled installments without recording an audit event.

### RF-08 — Budgets

- Define a monthly limit by category.
- Treat Food as the first version's priority budget.
- Show consumed, available, and percentage used.
- Configure a carryover rule for the following month.
- Alert at configurable percentages and when the limit is exceeded.

### RF-09 — Vault

- Record contributions, withdrawals, and the Vault balance.
- Display the current balance and movement by accounting period.
- Separate Vault from ordinary income and expenses according to the validated rule.
- Allow a goal and forecast for the next contribution.

### RF-10 — Loans and repayments

- Maintain a receivables register for loans, identifying who owes the household and whether/how much they have repaid.
- Record principal advances, partial or full repayments, due dates, counterparty, involved financial accounts, and audit history.
- Do not classify a loan advance as a Pix payment merely because it may have been sent through Pix.
- Keep loan principal and repayments outside ordinary income, expenses, and result.

### RF-11 — Investments

- Record contributions and withdrawals with the named investment/product, and record approved valuation adjustments.
- Display one consolidated household investment balance; do not calculate individual investment positions or returns in the MVP.
- Separate contribution flow from asset appreciation.
- Display monthly evolution.
- Begin with manual updates; external pricing is outside the MVP.

### RF-12 — Dashboard

Required indicators:

- Total Income;
- Total Expenses;
- Total Result;
- Vault;
- Food Expenses;
- Pix Outflows: legacy Pix register plus paid Food expenses paid by Pix, displayed as a cross-cutting indicator and never added to Total Expenses or Result;
- Investments.
- Loan outstanding principal as a separate receivable balance.

Behaviors:

- switch between monthly and annual views;
- distinguish actual from forecast;
- show negative values below zero;
- adjust chart scales to the displayed data;
- filter by responsible party, account, and category;
- access the transactions composing each indicator;
- work on desktop and mobile.

Pix is a payment method available in Transactions and as a filter. The monthly dashboard Pix indicator combines the separate legacy Pix-outflow register with paid Food expenses whose payment method is Pix. The legacy register stays outside ordinary Total Expenses and Result; Food Pix is already included once in Food and Total Expenses. The combined cross-cutting indicator is never added to ordinary totals.

### RF-13 — Monthly closing

- Display outstanding items before closing.
- Create a snapshot of the month's indicators.
- Prevent silent changes after closing.
- Allow reopening only with an audit record.
- Carry configured balances into the following accounting period.

### RF-14 — Search, filters, and reports

- Search by description or note.
- Filter by period, person, category, account, status, and type.
- Export the selection as CSV.
- Generate monthly and annual reports.
- Compare forecast versus actual.

### RF-15 — Spreadsheet import

- Read sheets `January` through `December`.
- Map consolidated values from `Analysis!A3:H15`.
- Identify values, formulas, states, and possible duplicates.
- Run in preview mode first.
- Produce a report of imported, ignored, and correction-pending rows.
- Allow repeated imports without creating duplicates.

### RF-16 — Export and Google Sheets integration

- Export transactions and consolidations.
- Generate a spreadsheet with a stable structure and normalized data.
- Allow manual export in the MVP.
- Consider automatic synchronization only after migration has been validated.

### RF-17 — Notifications

- Alert about upcoming and overdue dates.
- Notify when a budget reaches configured thresholds.
- Issue a weekly or monthly summary.
- Allow notification categories to be disabled.
- Recommended initial channel: email and in-app notifications.

### RF-18 — Auditing

- Record creation, editing, payment, cancellation, reopening, and logical deletion.
- Show who changed it and when.
- Preserve previous and subsequent values for financial fields.
- Allow lookup by transaction.

---

## 7. Calculation rules

### 7.1 Principles

- Monetary values must be stored as integers in cents.
- Audit dates and times use UTC; accounting periods follow `America/Sao_Paulo`.
- Indicators are calculated from transactions and are never stored as the sole source of truth.
- Closing snapshots preserve the value displayed at closing time.
- Scheduled processes must be idempotent.

### 7.2 Initial formulas

```text
Total Income   = sum of income included in the accounting period
Total Expenses = sum of expenses included in the accounting period
Total Result   = Total Income - Total Expenses
```

The formulas for Vault, Food, Pix outflows, Loans/Repayments, and Investments will be specified through characterization tests against the spreadsheet. No formula will be considered complete until it reproduces comparable months within a one-cent tolerance.

Phase 3 approvals and the 2026-09-28 model correction are recorded in `docs/phase-0/financial-characterization.md`: Food expenses count once in Total Expenses; the cross-cutting Pix indicator combines a legacy register outside ordinary totals with paid Food Pix already included in expenses; realized ordinary values use paid transactions; remaining forecast is ordinary planned plus pending; projected totals are paid + planned + pending; configured income is not added directly. Vault and consolidated Investments are competence-end balances carried forward. Loans/Repayments are receivables by counterparty, separate from Pix payment methods. Neither loan principal nor patrimonial movements affect ordinary income, expenses, or result.

---

## 8. Automations

| Automation | Trigger | Expected result |
|---|---|---|
| Generate recurrences | Daily | Creates occurrences not yet present within the configured window |
| Update overdue items | Daily | Identifies pending items due before the current date |
| Send alerts | Daily | Notifies only actionable items without improperly repeating the same alert |
| Generate installments | On creation/editing | Keeps the future series consistent with the installment purchase |
| Weekly summary | Weekly | Consolidates income, expenses, pending items, and budget |
| Pre-closing | End of month | Lists pending items and discrepancies before allowing closing |
| Closing | User action | Creates a snapshot and blocks silent changes |
| Backup | Daily | Maintains a recoverable copy and retention policy |
| Sheets export | On demand in the MVP | Generates a normalized view for reconciliation or external analysis |

### Automation guarantees

- Idempotency key per rule and accounting period.
- Record execution, duration, result, and error.
- Limited retries for transient failures.
- Route permanent failures for review without corrupting transactions.
- Interpret times in `America/Sao_Paulo`.

---

## 9. Non-functional requirements

### RNF-01 — Security

- Secure authentication and revocable sessions.
- Row Level Security in the database.
- Secrets outside source code.
- HTTPS-only traffic.
- Least privilege for integrations.
- Private files with temporary URLs.

### RNF-02 — Privacy

- Financial data visible only to authorized members.
- Logs must not contain complete sensitive values or tokens.
- The administrator must be able to export and remove data.

### RNF-03 — Reliability

- Execute critical financial operations in a transaction.
- Automatic backups and tested restoration.
- Idempotency in imports, recurrences, and notifications.
- Referential integrity and database constraints.

### RNF-04 — Performance

- Initial dashboard within two seconds on a typical connection after authentication.
- Common operations with perceived response below 500 ms, excluding external integrations.
- Pagination for long lists.

### RNF-05 — Usability and accessibility

- Responsive, installable PWA interface.
- Keyboard navigation.
- WCAG 2.1 AA-compatible contrast.
- States never identified by color alone.
- `en-BR` monetary formatting and BRL currency in the MVP.

### RNF-06 — Observability

- Structured logs with a request identifier.
- Application error monitoring.
- Automation failure metrics.
- Audit trail separate from technical logs.

---

## 10. Proposed architecture

### 10.1 Architecture decision

For the MVP, the proposal is a modular monolith in TypeScript, avoiding the operational complexity of microservices:

- **Primary language:** TypeScript in frontend, backend, jobs, and tests.
- **Frontend:** responsive, installable Next.js and React PWA.
- **Styling and components:** Tailwind CSS with accessible components and the solution's own visual identity.
- **Forms and validation:** React Hook Form and Zod, reusing the same schemas in the interface and API.
- **Charts:** Apache ECharts for suitable control of scales, positive/negative series, and dashboard interaction.
- **API:** REST/JSON versioned at `/api/v1`, documented with OpenAPI, and initially implemented in the same Next.js project.
- **Domain:** TypeScript services independent of HTTP handlers and the interface.
- **Database:** local PostgreSQL in the test environment; the production provider will be decided after application validation.
- **Authentication and authorization:** Supabase Auth and Row Level Security running locally in the development stack.
- **Files:** local storage compatible with the Supabase architecture for private receipts if included in the MVP.
- **Scheduling:** worker/cron container calling authenticated, idempotent internal commands.
- **Integration:** Google Sheets API through an isolated adapter.
- **Initial notification:** email through an adapter-encapsulated provider; other channels come later.
- **Initial environment:** local Docker Compose; permanent hosting, Proxmox, and Kubernetes are deferred until application validation.
- **Quality:** Vitest for unit and integration tests, Playwright for end-to-end flows, and GitHub Actions for CI.
- **Observability:** structured logs and Sentry for errors and performance.

Using TypeScript throughout the application reduces context switching, allows contracts and validations to be shared, and is sufficient for the expected scale. SQL continues to be used explicitly in migrations, RLS policies, indexes, and queries requiring fine control.

### 10.2 Component view

```text
Users (He / She)
        |
        v
Web Application / PWA
        |
        v
REST API /api/v1 + OpenAPI
        |
        v
Application and domain layer
  |         |          |
  v         v          v
Financial  Dashboard  Integrations
domain     queries    Sheets / email
  |         |          |
  +---------+----------+
            |
            v
PostgreSQL + RLS + Auditing
            |
            v
Scheduled jobs and backups
```

### 10.3 Module boundaries

| Module | Responsibility |
|---|---|
| Identity | Users, invitations, sessions, and financial space |
| Ledger | Transactions, accounts, settlement, transfers, and adjustments |
| Planning | Forecasts, recurrences, installments, and budgets |
| Reserves | Vault and balance-carryover rules |
| Investments | Contributions, withdrawals, earnings, and reported position |
| Reporting | Indicators, dashboard, snapshots, and exports |
| Automation | Scheduling, idempotency, alerts, retries, and job history |
| Integrations | Google Sheets, email, and future external providers |
| Audit | Immutable record of business changes |

### 10.4 Implementation principles

- Domain independent of the interface and external providers.
- Financial rules tested as deterministic functions.
- Adapters for Google Sheets and notifications.
- Database as official source; dashboards derived through queries.
- No microservices in the MVP.
- No continuous bidirectional spreadsheet synchronization in the MVP.

### 10.5 API

Yes, the solution will have an API. In the MVP it will be deployed with the Next.js application but will have its own contracts and boundaries to avoid coupling to the interface.

Characteristics:

- REST with JSON and `/api/v1` prefix.
- Contracts documented in OpenAPI.
- Authentication by session/token issued by Supabase Auth.
- Authorization applied in the API and reinforced by database RLS.
- Zod input validation and explicit output serialization.
- Pagination, filters, and sorting for collections.
- Idempotency key for imports and repeatable financial commands.
- Standardized errors without exposing internal details.
- Separate internal endpoints for scheduled jobs.

The API may serve a native application in the future without changing the financial domain or database.

### 10.6 Access channels

The MVP will be a **responsive web application and PWA**. This means:

- use on computers, tablets, and mobile phones;
- installation on the home screen;
- full-screen operation with an app-like appearance;
- one codebase and delivery independent of app stores.

No native iOS/Android application will be created in the MVP. If advanced push notifications, native features, or store distribution become necessary, a React Native/Expo application may be created using the same REST API.

### 10.7 Repository and organization

Proposed single-repository structure:

```text
apps/web                 Next.js, PWA, HTTP routes, and application composition
packages/domain          pure financial rules
packages/contracts       Zod schemas and API contracts
packages/database        migrations, queries, RLS, and seeds
packages/integrations    Google Sheets, email, and future providers
packages/ui              shared components and visual identity
tests/e2e                Playwright scenarios
```

The monorepo does not imply microservices: the MVP will have one deployable application, with separate modules for clarity and testability.

### 10.8 Initial Docker Compose environment

The first stage will run entirely in a local Docker Compose environment. The goal is to validate the product, financial rules, migration, and user experience before assuming production complexity.

Planned services:

```text
web          Next.js, PWA, and REST API
postgres     PostgreSQL with a persistent local volume
auth         local authentication compatible with Supabase Auth
storage      test files and local receipts
mailpit      email capture without external delivery
worker       recurrences, installments, alerts, and scheduled tasks
migrate      controlled migration execution
seed         fictitious data and spreadsheet scenarios
e2e          Playwright tests, enabled by profile
```

Target commands:

```text
docker compose up --build
docker compose down
docker compose down -v        # only when there is explicit intent to erase local data
docker compose --profile test run --rm e2e
```

Environment rules:

- A new developer must be able to start everything with one command and one `.env.example` file.
- No real secret or real financial data will be versioned.
- Seeds must use fictitious data; spreadsheet import will use a controlled copy only when that phase begins.
- Health checks are mandatory for the application, database, and worker.
- Migrations must run explicitly and leave history in the database.
- Local volumes preserve data across restarts; volume removal is not part of the normal flow.
- Mailpit captures emails; they are not sent externally.
- Unit tests may run inside or outside containers; integration and E2E tests must use the local stack.
- The application will not depend on Vercel, Proxmox, or Kubernetes in this phase.

### 10.9 Promotion to production

Production infrastructure will be chosen only after the MVP's functional criteria are met. Docker Compose will be treated as a development and local validation environment, not an automatic production decision.

Options retained for later evaluation:

1. Proxmox with k3s for the application and a managed database.
2. Proxmox with k3s for the application and self-hosted Supabase in a separate VM.
3. Managed platform for the application and managed Supabase.

The future decision will consider the number of physical hosts, desired availability, external access, backups, observability, and maintenance capacity.

---

## 11. Conceptual data model

### 11.1 Main entities

| Entity | Essential fields |
|---|---|
| household | id, name, currency, timezone, created_at |
| household_member | household_id, user_id, role, personal_label |
| account | id, household_id, name, type, opening_balance, active |
| category | id, household_id, name, type, parent_category_id |
| transaction | id, household_id, type, description, amount_cents, accounting_period, due_date, settlement, status, responsible_party, account_id, category_id |
| recurrence_rule | id, frequency, interval, start, end, next_execution, active |
| installment_plan | id, quantity, initial_installment, total_amount_cents |
| budget | id, accounting_period, category_id, limit_cents, carryover_policy |
| reserve_movement | id, transaction_id, movement_type |
| investment_movement | id, transaction_id, movement_type, optional_asset |
| monthly_snapshot | household_id, accounting_period, indicators, closed_at, closed_by |
| attachment | id, transaction_id, storage_path, mime_type |
| audit_event | id, household_id, actor, action, entity, previous_state, subsequent_state, created_at |
| automation_run | id, type, idempotency_key, status, attempts, error, started_at, finished_at |

### 11.2 Important constraints

- `amount_cents > 0` for ordinary transactions; the sign is determined by type.
- An occurrence generated by a recurrence is unique per rule and accounting period/planned date.
- An installment is unique within its respective plan and number.
- The member and all related entities must belong to the same `household`.
- A monthly snapshot is unique per space and accounting period.
- Audited records must not be physically removed by the normal flow.

---

## 12. Application contracts

### 12.1 Main operations

- `createTransaction`
- `updateTransaction`
- `settleTransaction`
- `cancelTransaction`
- `createRecurrence`
- `changeRecurrenceOccurrence`
- `createInstallmentPlan`
- `closeMonth`
- `reopenMonth`
- `getMonthlySummary`
- `getAnnualSummary`
- `importSpreadsheet`
- `exportSpreadsheet`

### 12.2 Dashboard queries

Queries must return numeric values and separate forecast metadata:

- summary by accounting period;
- annual series for the seven current metrics;
- forecast versus actual;
- clickable breakdown of each indicator;
- budget by category;
- pending and overdue items;
- evolution of Vault and investments.

---

## 13. Spreadsheet migration

### 13.1 Strategy

1. Freeze a copy of the spreadsheet as the audit source.
2. Extract data from monthly sheets without modifying them.
3. Normalize descriptions, states, dates, and responsible parties.
4. Generate an import preview and inconsistency report.
5. Import into a validation database.
6. Compare each month with `Analysis!A3:H15`.
7. Correct rules until reaching a maximum difference of BRL 0.01 per indicator.
8. Run the final migration with an idempotency key.
9. Keep the spreadsheet for lookup/export only during stabilization.

### 13.2 Expected inconsistencies

- Cells using `Null` or `-` as a state.
- Installment dates formatted as serial numbers.
- Formulas dependent on fixed position.
- Forecast values mixed with actual values.
- The same expense repeated in different blocks.
- Conceptual difference between net-worth balance and monthly investment flow.

---

## 14. Security and authorization

### 14.1 Row Level Security

Every business table must contain or derive `household_id`. Policies must allow reads and writes only when the authenticated user is an active member of the space.

### 14.2 Privileged operations

- Member invitations and removal.
- Reopening a closed month.
- Full export.
- Integration configuration.
- Permanent removal according to the retention policy.

### 14.3 Additional protections

- Server-side validation independent of the interface.
- Attempt limits for authentication and sensitive endpoints.
- Protection against repeated requests in financial operations.
- Encrypted integration tokens with minimum scope.

---

## 15. Tests and quality criteria

### 15.1 Test pyramid

- **Unit:** calculations, recurrences, installments, states, and accounting period.
- **Integration:** database, RLS, transactions, and idempotency.
- **Contract:** Google Sheets adapter and notifications.
- **E2E:** registration, payment, dashboard, closing, and import.
- **Characterization:** comparison with current spreadsheet results.

### 15.2 Minimum MVP acceptance criteria

1. Both members can sign in and view only their own space.
2. Income and expenses can be created, edited, paid, and filtered.
3. Recurrences and installments are generated without duplication.
4. The seven indicators reproduce the imported spreadsheet with a maximum difference of BRL 0.01.
5. Negative values appear correctly on the dashboard.
6. Monthly closing creates an auditable snapshot.
7. Alerts are not repeatedly sent for the same event.
8. Import can be repeated with an idempotent result.
9. Backup and restoration have a tested procedure.
10. Main flows work on desktop and mobile.

---

## 16. Delivery phases

### Phase 0 — Discovery and characterization

- Confirm ambiguous spreadsheet rules.
- Catalog categories, states, and formulas.
- Create a reference dataset.
- Define reconciliation criteria.

**Output:** validated financial specification and characterization tests.

### Phase 1 — System foundation

- Reproducible local environment with Docker Compose.
- Migrations, fictitious data, health checks, and test profile.
- Authentication and shared space.
- Data model and RLS.
- CRUD for accounts, categories, and transactions.
- Basic auditing.

**Output:** secure application, locally executable with one command and capable of recording the main financial flow.

### Phase 2 — Financial planning

- Recurrences.
- Installment plans.
- Food budget.
- Vault and Fund/Pix.

**Output:** operable monthly routine without depending on the January–December sheets.

### Phase 3 — Dashboard and closing

- Monthly and annual indicators.
- Forecast versus actual.
- Investments.
- Closing and snapshots.

**Output:** dashboard that reproduces and improves upon the spreadsheet view.

### Phase 4 — Migration and automations

- Spreadsheet importer.
- Alerts and summaries.
- Backups and exports.
- Complete reconciliation.

**Output:** production system with migrated history and automated operation.

### Phase 5 — Optional evolutions

- CSV/OFX import.
- Notifications through other channels.
- Financial goals.
- Bank integration/Open Finance.
- Investment pricing.

### Implementation status as of 2026-09-27

| Phase | Status | Delivered boundary |
|---|---|---|
| 0 — Discovery and characterization | Complete | Confirmed facts, initial realized formulas, sample fixtures, and unresolved semantics are recorded. |
| 1 — System foundation | Complete | English-only local Compose application with PostgreSQL, GoTrue, migrations, sample users, household RLS, auditing, accounts, categories, transactions, income-source configuration, E2E, and smoke checks. |
| 2 — Financial planning | In progress; do not mark complete | Recurrence scope editing/history, installment persistence/UI, Food budget, Vault, and Fund/Pix are implemented and tested. Both feature checkpoints are approved and integrated Vault/Fund-Pix validation passed. Required local verification passed; retain the in-progress status per the user's direction. |
| 3 — Dashboard and closing | In progress | Monthly calculations, authenticated API, and protected responsive dashboard are implemented and locally tested. First-checkpoint reconciliation is gated on receiving the source workbook. |
| 4 — Migration and automations | Deferred | Real spreadsheet import, alerts, backup policy, and reconciliation are not implemented. |
| 5 — Optional evolutions | Deferred | CSV/OFX, external notifications, goals, Open Finance, and investment pricing are out of scope. |

---

## 17. Recorded decisions

| Decision | State | Rationale |
|---|---|---|
| Docker Compose as the first environment | Decided | Allows local validation of the application and rules before selecting production infrastructure |
| PostgreSQL as official source | Proposed | Better integrity, history, queries, and security than the spreadsheet |
| Local Supabase for authentication, RLS, and storage | Proposed | Maintains parity with the intended architecture without relying on an external service in the first stage |
| TypeScript as primary language | Proposed | Shares contracts across interface, API, domain, jobs, and tests |
| Next.js/React as the application | Proposed | One responsive codebase for interface, API, and PWA |
| REST API `/api/v1` with OpenAPI | Proposed | Serves the web now while preserving compatibility with a native app and future integrations |
| Responsive web/PWA in the MVP | Proposed | Delivers desktop and mobile without duplicating iOS and Android development |
| Native application outside the MVP | Proposed | React Native/Expo only if native features or distribution justify the cost |
| Apache ECharts for visualization | Proposed | Greater control over scales, negative values, and financial series |
| Proxmox, Kubernetes, and permanent hosting | Deferred | Evaluated only after the MVP is functional and validated |
| Modular monolith in the MVP | Proposed | Avoids premature microservice complexity |
| Google Sheets for import/export | Proposed | Preserves familiarity without retaining an operational dependency |
| Email as the initial channel | Proposed | Lower complexity and cost than WhatsApp/Open Finance |
| BRL and `America/Sao_Paulo` | Confirmed by the spreadsheet | Current formatting and timezone |

---

## 18. Points requiring validation

> Phase 0 operational record: [`docs/phase-0/financial-characterization.md`](docs/phase-0/financial-characterization.md). It separates confirmed facts from still-open semantics, describes the impact of each question, and records the absence of the `RTK.md` referenced by `AGENTS.md`.

1. **Resolved (2026-09-27, updated 2026-09-28):** Food is included once in Total Expenses. The Pix dashboard indicator is cross-cutting: the legacy register is outside ordinary expenses/result, while paid Food Pix is included once in Food/expenses. Vault, loan principal, and Investments are outside ordinary income, expense, and result indicators.
2. **Resolved (2026-09-27, updated 2026-09-28):** Investments is a single consolidated household patrimonial balance: opening balance plus actual contributions, less actual withdrawals, plus/minus dated valuation adjustments; contributions identify the named investment/product; carry the consolidated last known balance forward.
3. **Resolved (updated 2026-09-28):** Loans increase a receivable by counterparty; principal repayments reduce it. They are not ordinary expenses or income and are independent of the Pix payment method. Actual advances require a source account; received repayments require a destination account and settlement date.
4. **Resolved:** unused Food balance does not carry over between accounting competences.
5. **Resolved:** no automatic “next Vault” forecast is calculated; balance is contributions minus withdrawals.
6. Can personal transactions be hidden from the other member, or will everything be shared?
7. **Resolved (2026-09-27):** Monthly closing is manual and rigid, requires all planned/pending items to be resolved, blocks mutations for the closed competence, and permits administrator reopening only with an audited reason. Snapshots are immutable revisions.
8. Which alerts and lead times are desired?
9. Which bank accounts and cards need to be represented?
10. Must receipts be stored in the MVP?
11. Will the application serve only the couple, or should it be designed for other families from the outset?
12. How long must audits, attachments, and backups be retained?
13. Which other transaction status transitions, outside the approved recurrence flow, are allowed after cancellation or settlement?
14. **Resolved:** monthly and annual recurrences preserve their original day anchor and clamp to the target month's last day when necessary; weekly/custom schedules are anchored to the start date.
15. **Resolved:** recurrence start/end are inclusive; generation uses `[start, start + 12 calendar months)`; competence defaults to the due month; edits affect only later, unpaid, non-individually-edited occurrences, with same-day confirmation.
16. **Resolved:** installments divide totals equally in cents, place any remainder in the last installment, include the initial installment, and preserve original numbering/count when cancelling future unpaid rows.
17. **Resolved:** only paid Food-category expenses in the selected accounting competence count.
18. **Resolved:** Food has no carryover, may exceed its limit, and edits/reopening/cancellations recalculate consumption with audit history.
19. **Resolved:** in-app 80% and 100% Food alerts occur once per competence and remain stored if consumption later falls.
20. **Resolved:** changing recurrence frequency or anchor cancels future incompatible `planned`/`pending` occurrences, preserving paid and individually edited/confirmed occurrences. Cancellation is soft and records `superseded_by_recurrence_change`, actor, timestamp, and prior-rule snapshot; dates still compatible with the new rule are retained without duplication.

Several semantics remain open, including non-Food alerts, the aggregate account-balance formula, and personal-transaction visibility. Phase 2 implementation currently labels the loans/receivables workflow as Fund/Pix; this is a legacy product label, not the corrected domain meaning. The user's 2026-09-28 clarification supersedes the combined Fund/Pix interpretation: Pix is a transaction payment method with a cross-cutting monthly subtotal; loans are a separate receivables concept; company revenue is business-only; and named investment products are captured on contributions while the dashboard total remains consolidated. Phase 3.1 now has an approved source mapping and is in progress to implement/test the Pix transaction method, subtotal, and filter before user review. Phase 2 remains in progress per the user's explicit instruction. Reconciliation remains limited to BRL 0.01 per comparable indicator and competence.

---

## 19. Project definition of done

The MVP will be considered complete when:

- all mandatory rules have been approved;
- historical data has been migrated and reconciled;
- the seven indicators reproduce the spreadsheet;
- critical flows have automated tests;
- authentication, RLS, auditing, and backups have been verified;
- recurrences, installments, alerts, and closing work without duplication;
- the couple can operate for a full month without editing the monthly sheets.

---

## 20. Recommended next step

Feature review and integrated Vault/Fund-Pix validation are complete. Recurrence scope editing and lazy, paginated history for planned, pending, paid, cancelled, individually edited, and soft-deleted occurrences are implemented, with household scoping and readable audit summaries. Keep Phase 2 marked in progress as explicitly directed. Do not infer the unconfirmed aggregate account-balance formula or ordinary indicator behavior. Keep dashboard reconciliation, monthly closing, real spreadsheet migration, Proxmox, Kubernetes, and production deferred.
