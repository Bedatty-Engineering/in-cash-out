# Project Rules

## Product and collaboration

- This is the personal `in-cash-out` project in the `Bedatty-Engineering` organization. Keep it separate from Lerian products, repositories, infrastructure, and credentials.
- The product is a household finance application. Do not invent financial rules when requirements are incomplete; record the question and wait for an answer before implementing behavior that depends on it.
- Keep implementation work within the currently approved application phase. Proxmox, Kubernetes, and production deployment are out of scope unless explicitly requested later.
- Work in the existing feature branch and preserve all pre-existing staged, unstaged, and untracked work. Do not switch branches, reset, clean, stash, stage, commit, push, or open a pull request unless the user explicitly asks.
- Validate each approved feature checkpoint locally before moving on. Report evidence and pause for the user's review at the agreed checkpoint.

## Language and product identity

- All source code, identifiers, comments, tests, technical documentation, and developer-facing messages in the repository must be in English.
- The conversation with the user may be in Brazilian Portuguese.
- User-facing application copy must be localized through the shared language catalog and support English (`en`, the default) and Brazilian Portuguese (`pt-BR`). Do not add unlocalized visible strings.
- Use the product name `in-cash-out`. Do not use fictional/demo branding or references to unrelated organizations in the product UI.

## Financial correctness and data safety

- Treat `docs/phase-0/financial-characterization.md` as the source of truth for approved workbook interpretations and financial behavior. Update it when the user approves a new financial rule.
- Keep financial amounts in integer cents at storage and domain boundaries; validate input precision and safe ranges.
- Preserve audit history. Prefer explicit reversals or cancellations over deleting financial records.
- Keep patrimonial balances and non-ordinary movements separate from ordinary income, expenses, and result unless the user approves a different classification.
- Tests that require schema changes or seeded data must use disposable test databases. Never migrate, truncate, reset, or seed the active local household database as part of verification.
- Do not store real workbook rows, identities, account details, counterparties, or sensitive financial data in repository fixtures. Use approved anonymized aggregates or synthetic fixtures only.

## Engineering and verification

- Use the existing Docker Compose workflow when host Node.js tooling is unavailable. Follow the exact package scripts and test database safeguards documented in the implementation plan and repository documentation.
- Write behavior tests before production changes and verify that each new test fails for the expected reason before implementation.
- For UI work, keep to the existing in-cash-out visual system, keyboard accessibility, responsive layouts, visible focus, and reduced-motion support.
- Avoid adding dependencies unless an existing project capability cannot reasonably meet the requirement.
- Keep code and comments in English, run the relevant focused and full package tests, type checks, the English-only check, and `git diff --check` before reporting a checkpoint complete.
- Do not claim a phase, epic, or checkpoint complete until all required interface flows, tests, documentation, and review criteria for that scope have passed.
