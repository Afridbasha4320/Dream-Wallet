# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-06 11:35 IST (Firestore rules written + tested, waiting for the founder to publish)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore (project `expensemanager-36736`, in another Google account, not in this laptop's Chrome), Cloudinary, Vercel (`main` = Production https://dream-pocket.vercel.app, auto-deploys), Capacitor android/ios (bundles `dist`, so native builds run old code).
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` carries the account name (Satyanarayana2417@).
- Live features: Dream AI Phase 1 (`api/dream-ai.ts` reads Firestore REST with the USER's token, so rules apply to it), notifications 4x/day + family pushes (`api/cron/notify.ts`, `api/family-push.ts` use the service account and skip rules), family invites + join links, Travel Tracker, late-joiner history, 19 languages. Details: `docs/archive/2026-12-06-items-6-8-languages.md`, `docs/archive/2026-12-06-parts-1-4.md`, `docs/archive/2026-12-04-notifications-setup.md`.
- **SECURITY:** LIVE rules are still `allow read, write: if true` (checked 2026-12-06 11:19: unauthenticated `GET .../documents/users?pageSize=1` -> HTTP 200). New `firestore.rules` is written from every app read/write and passes `npm run test:rules` **176/176** (app actions work, attacks blocked). The founder publishes it by hand: progress page https://claude.ai/artifact/RDJuqeDVvDrqgAsb5Rtm65 has Tenglish steps + a Copy rules button.
  - Rules summary: own data owner-only (`expenses`, `budgets`/`monthlyIncome` ids `<uid>_<month>`); `users/{uid}` readable by verified users (Add-member search lists users), writable by owner only, email must match the sign-in email, `language` owner-only; `fcmTokens`/`aiChats`/`notificationsBin` owner-only; `notifications` owner + others may only CREATE an unread short `type:"family"` note with an in-app route; families: members read, owner edits (travel payers must be members), members may only invite / make a link, self-join only when pending, already member, or the family's link is open; `members.historyFrom` owner only; `joinedAt` must be server time (no backdating); `travelWeeks` payers only, one appended payment by the caller, no re-paying, history kept; `familyInviteLinks` get by exact code is public (join page reads it signed out), list never; `familyBudgets` own row only; everything else closed.
  - "Verified" = Google/Apple, email_verified, or `siva@gmail.com` (same as `isUserEmailVerificationRequired`). Own money data needs only sign-in.

## Next steps
1. Founder says "publish chesanu" -> verify: `curl -s -o /dev/null -w "%{http_code}" "https://firestore.googleapis.com/v1/projects/expensemanager-36736/databases/(default)/documents/users?pageSize=1"` must be **403** (was 200). Then mark the progress page 100%. If any screen shows a permission error, add the exact call to `scripts/test-firestore-rules.mts`, fix the rule, re-run, give new paste.
2. Rules v2 (each needs an app update LIVE before the stricter rule is published, else live clients break):
   - Late joiners: family-expense queries add `where("createdAt", ">=", joinedAt)` (data.ts `subscribeFamilyLive`, `fetchFamilyExpenses`; api/dream-ai.ts), then rule: restricted member may only read `createdAt >= members/{uid}.joinedAt` unless `historyFrom=="all"` or joined before 2026-12-06.
   - Link joins: write family update + member row (with `inviteCode`) in one batch, rule checks `getAfter(member).inviteCode == family.inviteCode` (today anyone who knows the family id can join while the family has an open link).
   - Cross-user inbox notes (invite/accepted/declined/joined/history) -> write them in `api/family-push.ts` (service account), then inbox create = owner only.
3. Real-phone check (iPhone + Android): Dream AI answers match Home/Budget, Telugu + Urdu screens.
4. Dream AI Phase 2: actions with confirmation, voice, Telugu (owner's "DREAM POCKET – DREAM AI" spec, 19 sections).

## Gotchas
- Rules tests: `npm run test:rules` (firebase emulators:exec, port 8181, project `demo-dreampocket`). On Windows the emulator's java.exe can stay alive after the run (port 8181 then "taken"): either close that java.exe, or load rules into the running emulator with `PUT http://127.0.0.1:8181/emulator/v1/projects/demo-dreampocket:securityRules` body `{"rules":{"files":[{"name":"firestore.rules","content":"..."}]}}`, clear with `DELETE .../databases/(default)/documents`, and run `FIRESTORE_EMULATOR_HOST=127.0.0.1:8181 node --experimental-transform-types scripts/test-firestore-rules.mts`.
- Rules engine: `list[0:0]` throws (index -1), guard with `n == 0 ||`. `get()` on a missing doc errors (deny), so gets of possibly-missing docs use `resource == null ||`.
- Any new Firestore read/write in the app needs a rule + a line in `scripts/test-firestore-rules.mts`, else it is denied once the rules are live.
- Text: wrap in `t()`, run `npm run i18n`, add every `src/locales/<lang>.json`, `npm run i18n -- --check` must exit 0 (rules in `docs/specs/2026-12-06-languages.md`).
- Budget `spent` = sum of `isBudgetExpense` amounts (profit is negative, raises Remaining); Home/expenses exclude budget items. `ExpenseForm` is shared by add, edit, budget and family.
- Travel checks: `node --experimental-transform-types scripts/test-travel.mts` (51 pass). QA harness `vite.qa.config.ts` (port 8099) with mocks in `.qa/data.ts`.
