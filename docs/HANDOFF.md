# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-07 late (Chat G finished and live; next = founder phone retest, then Chat B per backlog)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore (project `expensemanager-36736`, in another Google account, not in this laptop's Chrome), Cloudinary, Vercel (`main` = Production https://dream-pocket.vercel.app, auto-deploys), Capacitor android/ios (bundles `dist`, so native builds run old code).
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` carries the account name (Satyanarayana2417@).
- Live features: Dream AI Phase 1 (`api/dream-ai.ts` reads Firestore REST with the USER's token, so rules apply to it), notifications 4x/day + family pushes (`api/cron/notify.ts`, `api/family-push.ts` use the service account and skip rules), family invites + join links, Travel Tracker, late-joiner history, 19 languages. Details: `docs/archive/2026-12-06-items-6-8-languages.md`, `docs/archive/2026-12-06-parts-1-4.md`, `docs/archive/2026-12-04-notifications-setup.md`.
- **SECURITY: rules v2 LIVE since 2026-12-06 12:26 IST** (published in the founder's Chrome fb2d02dd, Firestore > Rules, paste + Publish; text = repo `firestore.rules`). `npm run test:rules` 202/202. Live 3-user test on dream-pocket.vercel.app with QA accounts (made + deleted again): 23/23 pass (invite accept, link join, late joiner, live updates both ways, history share, server notes, attacks blocked, delete group).
  - v2 adds: late joiners read only `createdAt >= their joinedAt` (app queries ask exactly that: `historySince` in data.ts, Dream AI too); a join must write family + own member row in ONE batch (`joinWrites`), link joins carry `inviteCode` = family's current code; inbox create = owner only, all cross-user notes come from `api/family-push.ts` (invite, joined, accepted, declined, history, delete-family, travel) with create-once ids.
  - Earlier v1 summary still true: own money data owner-only, users readable by verified users, families members-only, travel payers rules, links get-by-code only.
  - "Verified" = Google/Apple, email_verified, or `siva@gmail.com`.



- Older "Also live" notes (delete group, long-press edit/delete, Travel Tracker payer flow, Toaster, Chat A details): `docs/archive/2026-12-07-handoff-history.md`.
- Chat E voice (f23685c, 7f9c621) + Chat C login v1 (103be42) notes: `docs/archive/2026-12-07-handoff-history.md`.
- Chat B (304f261: native notification ask, no reload after Recents + form drafts, menu closes) + Login v2 (83e177f: hero photo, coin animations, pill fields) notes: `docs/archive/2026-12-07-handoff-history.md`.
- Chat F voice live typing (8110068, LiveSpeech, `retryRef`, e2e-voice 18/18) notes: `docs/archive/2026-12-07-handoff-history.md`.

## Next steps
00. **Chat G DONE + LIVE (2026-12-07 late, 45f1931 on main).** Voice: one expense goes straight into the same form ("You said" card); AI failure fills the form from the words (`guessAmount`); AI that leaves the amount empty is backed by the same reader. `src/lib/voiceLocal.ts` = Telugu numbers 1 → crores (teens, tens, glued రెండొందలు, -న్నర halves, అర/పావు, లక్ష/కోటి, Latin spellings) + English/Hindi, `scripts/test-voice-local.mts` 79/79. Invite link survives login (`src/lib/afterAuth.ts` `goAfterAuth`; auth page effects wait while `busy`), join page remembers "Continue in the browser" (sessionStorage), sign-up retries the profile write + missing profile self-heals (WebKit showed new users as "Member"), Settings rows wrap the value at 360 px. Checks: tsc 0, build, i18n --check 0, test-voice, test-travel, chat-a 14/14 Chrome + WebKit, `.qa/e2e-voice.mts` 20/20, `e2e/emu/screens.mts` 84 shots 0 problems (dark key fixed). Live API test (throwaway account, deleted): Google busy (503/429 on every model) on 2 of 4 calls = the real cause of "Could not understand"; answered calls right (రెండొందల యాభై 250, రెండున్నర వేలు 2500); busy calls now fill the form on the phone from the words. If Google stays this busy, consider a paid tier / higher quota. **Waiting on the founder:** retry Telugu voice on the real phone (Android Chrome + iPhone). Not done: group-info "Others" row for expenses of non-members; Telugu speaker review of strings.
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
- E2E kit: emulators from a scratch firebase.json (firestore 8181 + auth 9099, singleProjectMode) + `npx vite --config e2e/emu/vite.emu.config.ts` (:8098); `.qa/e2e-voice.mts` also runs on :8098 and needs a wav for the fake mic (any 12 s tone works).
- Multi-user QA: `.qa/` (git-ignored). Emulator: Firestore emulator :8181 + `firebase emulators:start --only auth` (port 9099, scratch firebase.json) + `npx vite --config .qa/vite.emu.config.ts` (:8098), then `node --experimental-transform-types .qa/e2e-family.mts <playwright index.mjs> <shots dir>`. Live: `.qa/e2e-live.mts <pw> <shots> <qa-users.json> v2` (needs verified test accounts; delete them after with `.qa/qa-cleanup.mts`). Playwright uses installed Chrome (`channel: "chrome"`).
