# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-07 19:10 IST (Chat C login redesign + change password pushed 103be42; Chat E voice live)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore (project `expensemanager-36736`, in another Google account, not in this laptop's Chrome), Cloudinary, Vercel (`main` = Production https://dream-pocket.vercel.app, auto-deploys), Capacitor android/ios (bundles `dist`, so native builds run old code).
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` carries the account name (Satyanarayana2417@).
- Live features: Dream AI Phase 1 (`api/dream-ai.ts` reads Firestore REST with the USER's token, so rules apply to it), notifications 4x/day + family pushes (`api/cron/notify.ts`, `api/family-push.ts` use the service account and skip rules), family invites + join links, Travel Tracker, late-joiner history, 19 languages. Details: `docs/archive/2026-12-06-items-6-8-languages.md`, `docs/archive/2026-12-06-parts-1-4.md`, `docs/archive/2026-12-04-notifications-setup.md`.
- **SECURITY: rules v2 LIVE since 2026-12-06 12:26 IST** (published in the founder's Chrome fb2d02dd, Firestore > Rules, paste + Publish; text = repo `firestore.rules`). `npm run test:rules` 202/202. Live 3-user test on dream-pocket.vercel.app with QA accounts (made + deleted again): 23/23 pass (invite accept, link join, late joiner, live updates both ways, history share, server notes, attacks blocked, delete group).
  - v2 adds: late joiners read only `createdAt >= their joinedAt` (app queries ask exactly that: `historySince` in data.ts, Dream AI too); a join must write family + own member row in ONE batch (`joinWrites`), link joins carry `inviteCode` = family's current code; inbox create = owner only, all cross-user notes come from `api/family-push.ts` (invite, joined, accepted, declined, history, delete-family, travel) with create-once ids.
  - Earlier v1 summary still true: own money data owner-only, users readable by verified users, families members-only, travel payers rules, links get-by-code only.
  - "Verified" = Google/Apple, email_verified, or `siva@gmail.com`.



- Older "Also live" notes (delete group, long-press edit/delete, Travel Tracker payer flow, Toaster, Chat A details): `docs/archive/2026-12-07-handoff-history.md`.
- **Chat E voice entry LIVE (pushed 2026-12-07 16:10, f23685c).** Real Gemini test with a throwaway QA account (deleted): Telugu + English, `audio/webm` and `audio/mp4` all correct (2 expenses from one Telugu sentence, "yesterday" -> right date). "partial" (live words) was flaky (502/504); 103be42 gives it 1024 tokens / 15 s and errors now return `why` (e.g. "parse MAX_TOKENS", "gemini 429"). Live check script: scratch `live-voice.mjs` pattern = identitytoolkit signUp with the web key -> POST /api/voice-expense -> accounts:delete.
- **Chat C (2026-12-07, 103be42, pushed):** login/sign-up/forgot redesigned after `docs/design/login-reference.png` (`AuthLayout.tsx`, `auth/MoneyScene.tsx` animated SVG, styles.css "Auth screens" block, violet theme scoped to `.dp-auth`). Apple sign-in removed. Sign-up password steps + common/personal password block (`lib/passwordStrength.ts`, `auth/PasswordSteps.tsx`). Change password = email reset link (`settings/ChangePassword.tsx`, must equal the account email). Hero = existing `public/hero-mountains.jpg` + own SVG (no paid image; founder may later drop a ChatGPT/Flow picture). Checked: Chrome 360/390/412/430/1024/1440 + WebKit 390/1440, light + dark.
  - Gotcha: MoneyScene renders twice (phone + laptop), so SVG ids come from `useId()`; shared ids made the laptop gradients resolve to the hidden copy (rock/leaves invisible).

## Next steps
00. **Chat A leftovers (skipped 2026-12-07, do first):** (a) WebKit/iPhone engine + 360/412/430 checks of the changed screens (join page without install gate, paste-link box, Group info list, logout dialog, theme cards, budget date hint); (b) E2E for a NEW email user who opens the link → signs up → verifies → lands back on /join (code kept); (c) live click-through on dream-pocket.vercel.app with QA accounts (then delete them); (d) `requesting-code-review` on commit 3378289; (e) cleanup: unused `queryClient`/`logout` in `profile.tsx`, unused `AddBudgetExpenseDialog.tsx`; (f) move `.qa/e2e-link-multi.mts` checks into a tracked script or keep as QA; (g) native-speaker check of the 13 new strings; (h) done 2026-12-07.
0a. Re-run the live voice partial test after 103be42 (expect 200s; if not, read `why`).
0. **Founder's list (2026-12-07) → `docs/BACKLOG-2026-12-07.md`: Chats A, C, E done; next Chat B (items 5, 6, 7), then Chat D (11b). Item 13 still unknown. Progress page: https://claude.ai/artifact/D3oJJaxLsfe4cRTyHwLznZ**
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
