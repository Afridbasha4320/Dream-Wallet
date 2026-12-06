# Languages (i18n) — how strings are translated

Core: `src/lib/i18n.tsx`. Keys are the English text itself. Language files: `src/locales/<code>.json` (`{"English": "translation"}`); missing keys fall back to English. `node scripts/i18n.mjs` rebuilds `src/locales/en.json` (all keys) and reports what each language misses (`--verbose` lists them, `--check` fails on gaps).

## Rules for wrapping a file

1. `import { t } from "@/lib/i18n";` (also `tk`, `tRich`, `dateLocale`, `formatDate` when needed).
2. Every user-visible English string goes through `t()` with a **string literal** argument (double quotes; no template literals, no concatenation): JSX text, `placeholder`, `title`, `aria-label`, `alt`, toast messages, dialog texts, empty states, button labels, error messages shown to the user, `confirm()` texts, share texts.
3. Values: `t("You spent {amount} this month", { amount: formatINR(x) })`. Never split a sentence into pieces glued in code; one sentence = one key with `{placeholders}`.
4. Bold/links inside a sentence: `tRich("Tap <b>Add</b> to save", { b: (c) => <strong>{c}</strong> })`. Tags are simple names, never nested.
5. Plurals: `t(n === 1 ? "{n} expense" : "{n} expenses", { n })` (both keys literal).
6. Strings defined at module level (menus, option lists, constants, zod messages): wrap with `tk("...")` there (marks the key, keeps English), and show with `t(value)` at render time. Never call `t()` at module level (it would freeze the language at load time).
7. **Never translate data or logic values**: Firestore fields, ids, routes, search params, `category` values stored in documents, values compared in code (`status === "Installed"`), `localStorage` keys, CSS classes, console logs, analytics. Translate only where shown: e.g. `t(expense.category)` (built-in categories are keys via `tk` in `CATEGORIES`; custom categories fall back to themselves). User-typed text (titles, names, notes, family names) is never translated.
8. Dates shown to people: replace hard-coded locales `"en-IN"`, `"en-US"`, `[]` in `toLocaleDateString` / `toLocaleTimeString` / `Intl.DateTimeFormat` with `dateLocale()`. Keep `"en-CA"` / ISO / `yyyy-MM-dd` used for keys and comparisons. date-fns `format(d, "...")` used for display -> `formatDate(d, { ...Intl options })`; date-fns format used for keys stays. "Today", "Yesterday", weekday words -> `t()`.
9. **Amounts stay as they are**: `toLocaleString("en-IN")` / `formatINR` keep Latin digits and lakh grouping in every language.
10. Keep layout robust for longer text (Telugu/Tamil/Malayalam run ~40% longer): don't add fixed widths; where a label sits in a tight row, allow wrap (`min-w-0`, `break-words`) or `truncate` with the full text in `title`. Don't redesign anything else.
11. Don't touch logic, data flow or styling beyond what rules 8 and 10 need. No new dependencies.
12. PDF exports (`pdf-report-generator.ts`, `pdf-charts.ts`) stay English (jsPDF fonts can't draw Indian scripts).
13. After your files: `npx tsc --noEmit -p .` must show no new errors in your files, and `node scripts/i18n.mjs` must run.
