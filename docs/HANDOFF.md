# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-04 (evening)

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
4. **Automated push notifications** (spec "DREAM POCKET – ADVANCED AUTOMATED PUSH NOTIFICATION …", 15 parts): daily tips, budget thresholds, weekly/monthly summaries, dedupe, quiet hours, Settings prefs, admin page. Needs Vercel Cron (or Blaze). Set `data.category` (tip/budget/report/insight/family) on each notification so the new filters/icons are exact. Do not break manual FCM sending or the inbox.

## Automated notifications: owner said "just make it work, on Vercel" (2026-12-04 night)
- 2026-12-04 late: `api/cron/notify.ts` + daily cron (03:30 UTC) built. Service account JSON (expensemanager-36736) received; local test push to founder uid KCRVr87O1VO5z2s9dFmZl7e8LQm1 succeeded (1 of 2 tokens alive, dead one removed); dry run = daily tip for the 4 users with tokens. LIVE: env vars FIREBASE_SERVICE_ACCOUNT + CRON_SECRET in Vercel (Production and Preview, not marked Sensitive: better to make them Production-only + Sensitive). Merged to main (7fd0796), live test via https://dream-pocket.vercel.app/api/cron/notify?test=<uid> returned sent 1; no-secret call returns 401. Local key files deleted; CRON_SECRET is only in Vercel now. Not done yet: instant client-side budget alert, Settings toggles UI for `notificationPrefs`.
- Earlier: nothing automatic existed. The Notifications page redesign is UI only (its sample items were preview mock data).
- Blocker: server-side FCM sending (HTTP v1) and reading every user's data from a cron both need a **Firebase service account**. The Firebase project is in another Google account (not in Claude's Chrome on this laptop). The founder downloads it from Firebase console > Project settings > Service accounts > Generate new private key, and saves the JSON in `C:\Users\Latitude\Downloads\` (never in the repo). Claude then puts it in Vercel as the Secret env `FIREBASE_SERVICE_ACCOUNT` (Production) and deletes the local file.
- Build plan: `api/cron/notify.ts` (protected by `CRON_SECRET`) + `vercel.json` `crons`. The Hobby plan allows at most 1 run per day, so use one daily run (~9:00 IST = 03:30 UTC) that sends the daily tip, budget 80%/100% alerts (deduped per user/month/threshold in `users/{uid}/notifState`), a Monday weekly summary and a 1st-of-month monthly summary. Send to `users/{uid}/fcmTokens`, drop dead tokens, and write each notification to `users/{uid}/notifications` with `data.category` (tip/budget/report/insight) so the new filters work. Quiet hours and Settings toggles go in `users/{uid}.notificationPrefs`. Also add an instant client-side budget alert when an expense pushes the budget past 80%/100%.

## Gotchas
- Budget `spent` = sum of the amounts of `isBudgetExpense` items, so profit (a negative amount) raises Remaining. Home and expenses pages exclude budget items.
- `ExpenseForm` is shared by add, edit, budget and family. The Profit toggle shows only when `defaultValues.isBudgetExpense`.
- Not verified in a real browser, because it needs a login. Check on a phone (Android Chrome and iPhone Safari).
