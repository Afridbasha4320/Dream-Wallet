# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-06 15:20 IST (toasts fixed, travel count-in, UPI Pay + proof)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore (project `expensemanager-36736`, in another Google account, not in this laptop's Chrome), Cloudinary, Vercel (`main` = Production https://dream-pocket.vercel.app, auto-deploys), Capacitor android/ios (bundles `dist`, so native builds run old code).
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` carries the account name (Satyanarayana2417@).
- Live features: Dream AI Phase 1 (`api/dream-ai.ts` reads Firestore REST with the USER's token, so rules apply to it), notifications 4x/day + family pushes (`api/cron/notify.ts`, `api/family-push.ts` use the service account and skip rules), family invites + join links, Travel Tracker, late-joiner history, 19 languages. Details: `docs/archive/2026-12-06-items-6-8-languages.md`, `docs/archive/2026-12-06-parts-1-4.md`, `docs/archive/2026-12-04-notifications-setup.md`.
- **SECURITY: rules v2 LIVE since 2026-12-06 12:26 IST** (published in the founder's Chrome fb2d02dd, Firestore > Rules, paste + Publish; text = repo `firestore.rules`). `npm run test:rules` 202/202. Live 3-user test on dream-pocket.vercel.app with QA accounts (made + deleted again): 23/23 pass (invite accept, link join, late joiner, live updates both ways, history share, server notes, attacks blocked, delete group).
  - v2 adds: late joiners read only `createdAt >= their joinedAt` (app queries ask exactly that: `historySince` in data.ts, Dream AI too); a join must write family + own member row in ONE batch (`joinWrites`), link joins carry `inviteCode` = family's current code; inbox create = owner only, all cross-user notes come from `api/family-push.ts` (invite, joined, accepted, declined, history, delete-family, travel) with create-once ids.
  - Earlier v1 summary still true: own money data owner-only, users readable by verified users, families members-only, travel payers rules, links get-by-code only.
  - "Verified" = Google/Apple, email_verified, or `siva@gmail.com`.
- Also live (377e28a, 06803e7): owner "Delete group" in Group info (server deletes group, members, expenses, travel weeks, budgets, pending invitations, link; members get a note and are sent back); family chat shows totals in a passbook line after each day (not on bubbles); launch animation + boot splash removed; language/code files reload once after an app update (`vite:preloadError`, `reloadIntoUpdate` in i18n).
- Also live (22b3068): long-press (phone) or right-click (computer) a family chat bubble = Delete, after a confirm. Own expenses only; the owner can delete any. Expenses already paid in Travel Tracker are locked (toast). Logic in `FamilyExpenseDetailsDialog.tsx` (tap still opens details). Emulator E2E `.qa/e2e-family.mts`.
- Also live (e151d16): long-press menu = Edit (own only, same form, bubble shows "Edited") + Delete. `EditFamilyExpenseDialog.tsx`, `updateFamilyExpense` (sets editedAt).
- Also live (2bb34ff): Travel Tracker payer flow. Owner sets `travel.upiId` (Group info → Travel Tracker). Payer's week card shows Amount to pay + Pay → `upi://pay?pa=<upi>&am=<total>&cu=INR`. Payer-only green + in the composer → pick week, add screenshot (Cloudinary) → marks paid with `payments[].proof`; everyone sees View screenshot. Old tap-only Payment Done removed. No rules change. E2E 26/26 (Cloudinary mocked), `scripts/test-travel.mts` pass.
- Also live (1a7758e): the sonner `<Toaster />` was NEVER mounted (since the template), so every toast was silent; now mounted in `__root.tsx` (top-center, themed). Travel weeks still count only `travel: true` expenses (auto-including unmarked ones pulled household spends into the payment, rejected); an unmarked expense from the enable week on shows "Not in travel total" and its author long-presses → Count in travel total (`markFamilyExpenseTravel`). Bubbles show only the expense date (no "added <date>"). E2E 27/27 incl. owner UPI save through the phone UI.
  - TODO for the founder's real group: owner must type the UPI ID (e.g. 9121055512@ybl) once in Group info → Travel Tracker, else payer sees "No UPI ID yet".

quired`). Own money data needs only sign-in.

## Next steps
0. **Founder's 12-item list (2026-12-07) → `docs/BACKLOG-2026-12-07.md`, split into Chats A–D. Do those first.**
1. `joinWrites` (data.ts) still has the rules-v1 fallback (two writes on permission-denied). Safe to delete after a few days (v2 refuses it anyway).
2. Leftover test data: two deleted QA families left orphan sub-docs (members/expenses) that nobody can read; old QA invitations. Harmless; delete in Firebase console Data tab if wanted.
3. Android app splash (static logo) is Android's own PWA/Capacitor splash, not app code; native builds bundle old `dist` (rebuild + reinstall to get today's changes).
4. Real-phone check (iPhone + Android): Dream AI answers, Telugu + Urdu screens, delete group, long-press menu (iPhone Safari long press), UPI Pay opens PhonePe/GPay with amount.
5. Dream AI Phase 2: actions with confirmation, voice, Telugu (owner's 19-section spec).

## Gotchas
- Rules tests: `npm run test:rules` (firebase emulators:exec, port 8181, project `demo-dreampocket`). On Windows the emulator's java.exe can stay alive after the run (port 8181 then "taken"): either close that java.exe, or load rules into the running emulator with `PUT http://127.0.0.1:8181/emulator/v1/projects/demo-dreampocket:securityRules` body `{"rules":{"files":[{"name":"firestore.rules","content":"..."}]}}`, clear with `DELETE .../databases/(default)/documents`, and run `FIRESTORE_EMULATOR_HOST=127.0.0.1:8181 node --experimental-transform-types scripts/test-firestore-rules.mts`.
- Rules engine: `list[0:0]` throws (index -1), guard with `n == 0 ||`. `get()` on a missing doc errors (deny), so gets of possibly-missing docs use `resource == null ||`.
- Any new Firestore read/write in the app needs a rule + a line in `scripts/test-firestore-rules.mts`, else it is denied once the rules are live.
- Text: wrap in `t()`, run `npm run i18n`, add every `src/locales/<lang>.json`, `npm run i18n -- --check` must exit 0 (rules in `docs/specs/2026-12-06-languages.md`).
- Budget `spent` = sum of `isBudgetExpense` amounts (profit is negative, raises Remaining); Home/expenses exclude budget items. `ExpenseForm` is shared by add, edit, budget and family.
- Travel checks: `node --experimental-transform-types scripts/test-travel.mts` (51 pass). QA harness `vite.qa.config.ts` (port 8099) with mocks in `.qa/data.ts`.
- Multi-user QA: `.qa/` (git-ignored). Emulator: Firestore emulator :8181 + `firebase emulators:start --only auth` (port 9099, scratch firebase.json) + `npx vite --config .qa/vite.emu.config.ts` (:8098), then `node --experimental-transform-types .qa/e2e-family.mts <playwright index.mjs> <shots dir>`. Live: `.qa/e2e-live.mts <pw> <shots> <qa-users.json> v2` (needs verified test accounts; delete them after with `.qa/qa-cleanup.mts`). Playwright uses installed Chrome (`channel: "chrome"`).
