# Investments design tokens

Scope: Epic 3.4, Task 3.4.4. These values are already defined in `apps/web/src/app/globals.css`; the interface should reuse them through CSS variables.

| Role | Existing token | Value | Use |
| --- | --- | --- | --- |
| Page field | `--paper` | `#071225` | Main background and recessed inputs |
| Working surface | `--surface` | `#0d2147` | Form surface and balance plane |
| Primary text | `--ink` | `#f5fbff` | Headings, values, and controls |
| Supporting text | `--ink-muted` | `#a9bdd7` | Help text, dates, and secondary facts |
| Rule | `--line` | `#263d66` | Ledger separators and input edges |
| Cyan emphasis | `--cyan` | `#56e2ea` | Focus, current balance, active disclosure, and selected navigation |

The existing `--blue-action` is the primary button fill, `--warning` is the error color, and `--focus` matches cyan. Use text and status words with color so cyan or warning never carries meaning alone. Preserve the current dark color scheme.

## Type

Use the application's system UI stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Keep headings at the existing 600 weight and tight letter spacing. Let the current balance be the largest figure in the working area, approximately 32–44px on desktop and 30–36px on mobile; use tabular numerals for monetary values. Section headings can use the existing 25–26px scale. Body and form labels should remain legible at 13–15px, with help text at least 12px and comfortable line height. Use sentence case for labels and short copy.

## Space and layout

Use the existing `.content` maximum width of 1120px and its responsive gutters: 24px on desktop, 20px at 760px and below. In the working area, use two unequal columns that reserve a practical 320–380px for the form, with a 24–30px gap. Stack at 760px and below; at 390px the balance precedes the form and history. Use 8px as the small spacing unit, 16px for related fields, and 24–30px for region spacing. Align text and labels left. Keep the history full width, with lines between rows and no horizontal page scrolling. Form controls and primary actions should keep the existing minimum heights around 43–48px and reach at least 44px for touch targets.

## Distinct element

Use a restrained **as-of rule** beneath the balance: a thin existing `--line` divider anchored by the opening's actual as-of date and amount. It visually distinguishes the immutable baseline from later dated movements. This rule is information-bearing, not decorative; do not add a chart, ornamental texture, or a repeated card around each movement.

## Interaction

Keep the existing 3px `--focus` outline with 3px offset on keyboard focus. Do not remove it on form controls, history disclosures, paging buttons, or confirmation actions. A disclosure may expand immediately or with subtle feedback, but `prefers-reduced-motion: reduce` must eliminate nonessential animation. Loading feedback must include visible text; motion alone cannot communicate progress.
