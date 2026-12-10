<table border="0" cellspacing="0" cellpadding="0">
  <tr>
    <td><img src="https://github.com/Bedatty-Engineering.png" width="72" alt="Bedatty Engineering" /></td>
    <td><h1>in-cash-out agent guide</h1></td>
  </tr>
</table>

Repository guidance for agents working on the personal household finance application.

## Source of truth and scope

- Read [docs/PROJECT_RULES.md](./docs/PROJECT_RULES.md) before implementation. It defines collaboration rules, language requirements, privacy boundaries, data safety, approved phases, and verification safeguards.
- Read [docs/phase-0/financial-characterization.md](./docs/phase-0/financial-characterization.md) before changing financial behavior. Do not infer or invent a financial rule when requirements are unresolved; document the question and wait for approval.
- Keep work within the currently approved application phase. Hosting, Proxmox, Kubernetes, and production hardening remain out of scope unless requested.
- Preserve the existing branch and any pre-existing work. The repository's project rules prohibit branch switching, reset, clean, stash, staging, commit, push, or PR creation unless the user explicitly requests that delivery action.

## Product, language, and privacy

- Keep the product name `in-cash-out`; this is a personal project and must remain separate from Lerian products, infrastructure, and credentials.
- Source code, identifiers, comments, tests, technical documentation, and developer-facing messages are in English.
- User-facing application copy must use the shared language catalog and support English (`en`, default) and Brazilian Portuguese (`pt-BR`). Do not add untranslated UI text.
- Never commit real financial workbook rows, identities, accounts, counterparties, credentials, or household data. Use approved anonymized aggregates or synthetic fixtures.
- Do not expose secrets to pull-request code. Metadata-only maintenance callers must not check out or execute pull request head code.

## Financial and application rules

- Store financial amounts as integer cents at storage and domain boundaries; validate precision and safe ranges.
- Preserve audit history. Prefer explicit reversals or cancellations over deleting financial records.
- Keep patrimonial balances and non-ordinary movements distinct from ordinary income, expenses, and result unless the owner approves a different classification.
- New database migrations and seeded-data tests must use disposable test databases. Never migrate, truncate, reset, or seed an active household database for verification.
- Keep the existing visual system, keyboard accessibility, responsive behavior, visible focus, and reduced-motion support.
- Avoid new dependencies unless existing project capabilities cannot reasonably meet the requirement.

## Repository structure

- `apps/web/` contains the Next.js UI and HTTP API.
- `apps/worker/` contains background processing and its health endpoint.
- `packages/contracts/`, `packages/domain/`, and `packages/database/` hold shared contracts, financial logic, and PostgreSQL integration.
- `tests/e2e/` contains browser scenarios and Compose-based smoke tests.
- `docs/` contains project rules, financial characterization, implementation records, and plans.
- Use existing package boundaries; keep financial calculations in the domain package and persistence concerns in the database package.

## README standard

Keep `README.md` a concise but useful product entry point: explain purpose and current capabilities, local prerequisites and start commands, verification, data lifecycle, phase status, and the workspace map. Clearly state that Compose is local-only and avoid implying that production infrastructure exists. Keep the Mermaid architecture diagram accurate and use relevant emojis in its node labels. Update documentation when supported flows or local commands change.

## Validation and data safety

Prefer the Compose-based checks when host Node.js tooling is unavailable. Before reporting a checkpoint, run the focused tests and type checks for affected workspaces, the English-only check, and `git diff --check`; run the required local phase verification when the change touches a feature flow. Follow the exact test-database safeguards in the current plans and README. Never claim unrun validations passed.

## Workflow maintenance

- Keep app-specific validation and release behavior in existing repository workflows; do not replace them with a general routine.
- `.github/workflows/self-routine.yml` is a thin caller of `modules-hub` at `@tier-1`. It runs scheduled/manual maintenance, syncs configured labels without deleting custom ones, updates the repository description through `REPOSITORY_OPERATOR`, and requests merged-branch cleanup only after a merged PR.
- Do not add `pull_request_target`, check out PR heads in the routine, or pass repository secrets to jobs that execute PR code.
- Keep `.github/labels.yml` declarative and preserve labels already used by the project.

## README footer

- End the repository README with the shared Bedatty Engineering footer from [the organization README](https://github.com/Bedatty-Engineering/.github/blob/main/README.md). Keep it identical across repositories.
- Do not add a separate `Credits` section just to repeat Bedatty Engineering ownership or maintainer attribution. Keep license and copyright notices in their own section.

## Workflow naming

- Put repository maintenance in `.github/workflows/routine.yml`, including labels, stale item handling, merged-branch cleanup, and manual backmerge when the repository uses backmerge lanes.
- Keep this file as a thin caller of `modules-hub` at the repository tier.
- Do not name consumer workflows `self-*`; that prefix is reserved for `modules-hub` internal entrypoints. Name other workflows after their purpose.
