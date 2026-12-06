# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-06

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

## Founder request 2026-12-06: parts 1-4 LIVE (main 0e65210, deploy verified 2026-12-06: new bundle, /notif images, family-push 401 without login, /join 200)
1. Notifications: root causes were (a) GitHub Actions schedule NEVER fired (0 runs ever), so only the Vercel 09:30 cron ran; (b) push link was relative, FCM v1 needs https, and any INVALID_ARGUMENT deleted the token. Now: 4 Vercel crons `?run=morning|midday|evening|night` at 04/08/12/16 UTC (Hobby allows 100, once/day each, fires within the hour) + app-open kick (`kickNotificationSlot`, once per slot per device) + old GitHub workflow; each slot still runs once (`notifyRuns/<ymd>_<slot>`). Every user gets 4/day (tested: idle/active/new/no-data). Push = notification + webpush.notification {icon, badge `/notif/badge.png`, image `/notif/<category>.jpg`, emoji titles}, `fcm_options.link` absolute. SW click handler runs before Firebase's: focuses the open app and posts `dp-navigate` (main.tsx routes) else opens the URL. `data.stored=1` stops foreground duplicates. Token re-saved daily (`refreshPushToken`). Bell count live on mobile + desktop home (`useUnreadCount`), app-icon badge. Notifications page: no app header, back button, Inter, medium title, Recycle Bin (`users/{uid}/notificationsBin`, restore / delete forever / 30-day purge, `?view=bin`).
2. One loading animation: `src/lib/boot.ts`; LaunchIntro stays until boot loaders are gone (min 3.5 s, max 12 s); FullPageLoader draws nothing under it.
3. Family invites: invite notification has Accept/Decline (`data.kind=family-invite`), Family page Mail icon + sheet (`?invites=1`), accept opens the group; `api/family-push.ts` pushes invite/joined. Join link: `familyInviteLinks/{code}` + `families.inviteCode`, Add member dialog → WhatsApp / Share / Copy / Reset; `/join/<code>` shows install steps on phones without the app, sign-up/login return (`dp-join-code`, one-shot), Join.
4. `WelcomeTour` (Home, once per user: localStorage `dp-tour-v1-<uid>` + `users/{uid}.tourDoneAt`): Add, summary, Budget, Family, Dream AI, Allow notifications (native popup from tap; iOS non-installed → Add to Home Screen text), App Lock (`setBiometricEnabled(true)`, desktop → settings privacy).
- **Rules to add when fixing Firestore security:** `users/{uid}/notificationsBin` owner-only; `familyInviteLinks` read for signed-in users, create by family members; joining via link must be allowed to add yourself to `families.memberIds` only when a valid active link exists; cross-user writes to `users/{other}/notifications` (invites, joined) are used.
- Not checked: iPhone WebKit engine (Playwright WebKit build on this laptop does not match; reading package internals was blocked). Real-phone check of push tap / tour on iPhone still worth doing. First 4-slot day: check `notifyRuns` docs for <date>_midday/evening/night.
- QA harness (local only, git-excluded): `vite.qa.config.ts` + `.qa/` mocks (fake user + sample data), run `npx vite --config vite.qa.config.ts --port 8099`.

## Next (founder asked mid-build, not started)
5. (Founder, 2026-12-06, mid-build) **Languages**: Settings > Language; when changed, EVERYTHING in the app shows in that language (all major languages, Indian first).
6. (Founder, 2026-12-06, mid-build) **Family history for late joiners** (like WhatsApp "send message history"): a member who joins a family group later should NOT see the payment history from before they joined, unless the owner/admin chooses to share it with THAT person only (per-member choice; others unaffected). Needs `joinedAt` (already on members/{uid}) as the default cut-off + a per-member `historyFrom` set by the owner.
7. (Founder, 2026-12-06) **Family expense date + chat total**: the family Add Expense form lets the user pick the expense date (past days too); the chat shows that date; the family chat shows a running total as expenses are added (design is Claude's choice).
8. (Founder, 2026-12-06) **Travel Tracker Mode**: full spec in `docs/specs/2026-12-06-travel-tracker.md`. Do 7 first (it is step 3 of the spec).

## Gotchas
- Budget `spent` = sum of the amounts of `isBudgetExpense` items, so profit (a negative amount) raises Remaining. Home and expenses pages exclude budget items.
- `ExpenseForm` is shared by add, edit, budget and family. The Profit toggle shows only when `defaultValues.isBudgetExpense`.
- Not verified in a real browser, because it needs a login. Check on a phone (Android Chrome and iPhone Safari).
