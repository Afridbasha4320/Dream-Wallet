# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-06 (languages live)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore, Cloudinary, Vercel (auto-deploys: `main` = Production at https://dream-pocket.vercel.app, branches = protected Previews), Capacitor android/ios.
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` URL now carries the account name (Satyanarayana2417@).
- Live 2026-12-04 (commit da8b63a, merged to main as b4745c1, deploy verified):
  - **Dream AI Phase 1**: floating button on Home (above the dock's + button) opens a chat sheet. `api/dream-ai.ts` verifies the Firebase ID token (Google JWKS, WebCrypto, no admin key), reads Firestore REST with the user's own token, computes numbers with the expense-utils rules, Gemini only explains + picks a chart (server attaches the chart data). No key = app-written answers. History: `users/{uid}/aiChats` with localStorage fallback (`src/lib/dream-ai.ts`). Server logic tested with 13 mock checks (auth, totals, budget/family charts).
  - **Notifications page redesign** (`src/routes/notifications.tsx`): filters All/Unread/Updates/Insights/Family (kind derived from type + data.category + text; data never changed), Today/Yesterday groups, New badge, detail sheet (Open route / mark read-unread / delete), Select mode bulk read/unread/delete, swipe-left delete with Undo, clear-all AlertDialog. New helpers in `notificationHistory.ts` (chunked batches, unread, restore).
  - Family chat bubble stamp moved up; plus the earlier budget/family/profit UI work.
- 2026-12-04 night: `GEMINI_API_KEY` (Secret, Production) added in Vercel. The key is in AI Studio project "Dream Pocket" (account snsnarayanac), separate from other clients' keys. It went live with the next push to `main`, because a dashboard Redeploy asks for an email code.
- **SECURITY (top priority):** the LIVE Firestore rules (in another Firebase account) are `match /{document=**} { allow read, write: if true; }`. Anyone with the public project ID can read or delete every user's data. The repo's `firestore.rules` must NOT be pasted as-is: `fetchAllUsers` / `fetchUsersByIds` read other users' docs and would break (family member search, names). Write rules that allow signed-in users to read the user profiles that are needed (or move them to a public `profiles` collection) and keep the rest owner-only. Test them in the Rules Playground, then the founder publishes them by hand (that account isn't in this laptop's Claude Chrome). Dream AI works with either rule set.

## Next steps
1. Fix the open Firestore rules (see SECURITY above).
2. Ask real questions on a phone (iPhone + Android), check answers match Home/Budget numbers.
3. Dream AI Phase 2: actions with confirmation, voice, Telugu (spec: owner's "DREAM POCKET – DREAM AI" message, 19 sections).
4. Automated notifications: done (see below).

## Notification setup history
- See `docs/archive/2026-12-04-notifications-setup.md` (service account env, CRON_SECRET, test URL, old key to delete).

## 2026-12-06 later: LIVE on main
- Parts 1-4 (notifications 4x/day, one loader, family invites + join link, welcome tour): see `docs/archive/2026-12-06-parts-1-4.md`.
- **Duplicate push fix** (07c7793): `src/sw.ts` shows every push itself (push listener before Firebase, stopImmediatePropagation) and replaces an identical title+body in place (same tag, silent) instead of stacking; tokens saved with `deviceId` (localStorage `dp-device-id`), older tokens of the same device deleted (`saveDeviceToken`); server sends once per device (`uniqueDevices`) and once per token per run (cross-account). Foreground pushes now show as system notifications (Firebase onMessage no longer fires).
- **Item 7** (f462495): family form "Expense date" with Today/Yesterday + calendar (no future); bubble shows the expense date (+ "added <day>" if back-dated); month total strip, day totals, running total per bubble; chat is live (`subscribeFamilyLive`) and jumps to the new expense.
- **Item 8 Travel Tracker** (f462495), spec `docs/specs/2026-12-06-travel-tracker.md`: `src/lib/travel.ts` (pure), `src/components/TravelTracker.tsx`. `families.travel {enabled, payerIds, enabledAt}` (owner toggles in Group info), new expenses get `travel: true`, `families/{id}/travelWeeks/{monday} {paidIds, payments[]}` written in a transaction (double confirm pays nothing; late items in a paid week = "added after payment, pending"; members can't add to a paid week, owner can). Notices: `api/family-push.ts` travel-expense (to payers) + travel-paid (each claimant, own amount); cron `travelPass` weekly summary + one reminder (3 days after Sunday); all create-once ids `travel-*`, deep link `?week=`.
- **Item 6 late joiners** (709c7c2): `src/lib/family-history.ts`; members joining from 2026-12-06 see only expenses created after `joinedAt`; owner's "Share earlier history" switch on the member page sets `members/{uid}.historyFrom="all"`. Applied in chat/totals, member page, Reports, Dream AI.
- Checks: `node --experimental-transform-types scripts/test-travel.mts` (51 pass). QA harness mocks (`.qa/data.ts`): travel group, `localStorage qa-payer=1` (you pay), `qa-late=1` (late joiner), `?travel=off`. Screens checked 360/390/1440, light+dark, Chrome + WebKit.
- **Firestore rules to add (with SECURITY fix):** `families/{id}.travel` writable by owner only; `travelWeeks` read by members, write by payers only (and only adding ids); members/{uid}.historyFrom by owner only; expenses read for late joiners should check `createdAt >= joinedAt` unless historyFrom=="all" (today it is filtered in the app only).
- Not tested with real accounts: Payment Done + pushes between two phones; first Monday cron summary (check `users/<payer>/notifications/travel-week-*`).

## 2026-12-06: Languages LIVE (commit f251fb4)
- 19 languages: en + te hi ta kn ml mr bn gu pa ur + es fr de pt(BR) ar zh ja ru id. Picker: Settings > Language, plus a pill on login/signup. Saved to localStorage `dp-language` + `users/{uid}.language` (applied after sign-in by `applyAccountLanguage`).
- Core `src/lib/i18n.tsx`: **the English text is the key**. `t("…{name}…", vars)`, `tRich("Add <accent>Expense</accent>", {accent})`, `tk()` marks module-level strings (translate at render with `t(x)`), `tCategory()` for category names ("Home" category = key "Home (household category)"). Language files are lazy (`import.meta.glob`); `LanguageRemount` re-renders screens on change. Dates via `dateLocale()` (Latin digits); amounts stay en-IN. Noto font per script via `--font-script`.
- RTL (ur, ar): CSS at the end of `src/styles.css` flips chevrons/arrows (not in calendar), recharts stays LTR; use `start/end` (`ms-`, `ps-`, `start-[]`) not left/right in new code.
- **Adding/changing text:** wrap it in `t()`, run `npm run i18n` (rebuilds `src/locales/en.json`, lists missing keys per language, writes the `// <i18n-data>` blocks into `api/cron/notify.ts` + `api/family-push.ts`), add the translations to every `src/locales/<lang>.json`, then `npm run i18n -- --check` must exit 0. Rules: `docs/specs/2026-12-06-languages.md`, translator brief `docs/specs/2026-12-06-translation-brief.md`. New language = add to `LANGUAGES` in i18n.tsx + a json file.
- Server: pushes/cron notes use each user's `users/{uid}.language`; api files stay self-contained (no relative imports). Dream AI gets `lang` and answers in it (offline fallback answers stay English).
- By design English: PDF exports (jsPDF fonts), user data, notifications stored before the switch.
- QA: Chrome 360 all 19 languages, WebKit dark te/ml/ur/ar; harness `vite.qa.config.ts` (port 8099), set `localStorage dp-language`.

## Next
1-3 from the first list (Firestore rules incl. `users.language` owner-only, real-phone check, Dream AI Phase 2) still open. Check languages on a real iPhone + Android (Telugu + Urdu).

## Gotchas
- Budget `spent` = sum of the amounts of `isBudgetExpense` items, so profit (a negative amount) raises Remaining. Home and expenses pages exclude budget items.
- `ExpenseForm` is shared by add, edit, budget and family. The Profit toggle shows only when `defaultValues.isBudgetExpense`.
- Not verified in a real browser, because it needs a login. Check on a phone (Android Chrome and iPhone Safari).
