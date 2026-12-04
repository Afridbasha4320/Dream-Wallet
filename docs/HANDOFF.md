# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-04 (evening)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore, Cloudinary, Vercel (auto-deploys: `main` = Production at https://dream-pocket.vercel.app, branches = protected Previews), Capacitor android/ios.
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` URL now carries the account name (Satyanarayana2417@).
- Live 2026-12-04 (commit da8b63a, merged to main as b4745c1, deploy verified):
  - **Dream AI Phase 1**: floating button on Home (above the dock's + button) opens a chat sheet. `api/dream-ai.ts` verifies the Firebase ID token (Google JWKS, WebCrypto, no admin key), reads Firestore REST with the user's own token, computes numbers with the expense-utils rules, Gemini only explains + picks a chart (server attaches the chart data). No key = app-written answers. History: `users/{uid}/aiChats` with localStorage fallback (`src/lib/dream-ai.ts`). Server logic tested with 13 mock checks (auth, totals, budget/family charts).
  - **Notifications page redesign** (`src/routes/notifications.tsx`): filters All/Unread/Updates/Insights/Family (kind derived from type + data.category + text; data never changed), Today/Yesterday groups, New badge, detail sheet (Open route / mark read-unread / delete), Select mode bulk read/unread/delete, swipe-left delete with Undo, clear-all AlertDialog. New helpers in `notificationHistory.ts` (chunked batches, unread, restore).
  - Family chat bubble stamp moved up; plus the earlier budget/family/profit UI work.
- **Waiting on the founder** (Claude can't do these, no logins on this laptop):
  1. Vercel > dream-pocket > Settings > Environment Variables: add `GEMINI_API_KEY` (Google AI Studio key), optional `DREAM_AI_MODEL=gemini-3.1-flash-lite`, then Redeploy. Until then Dream AI gives app-written answers.
  2. Firestore rules (`firestore.rules`, new `aiChats` block) are NOT deployed: `firebase login` then `firebase deploy --only firestore:rules --project expensemanager-36736`, or paste in Firebase console > Firestore > Rules. Until then chat history stays on the device only.

## Next steps
1. After the key is set: ask real questions on a phone (iPhone + Android), check answers match Home/Budget numbers.
2. Dream AI Phase 2: actions with confirmation, voice, Telugu (spec: owner's "DREAM POCKET – DREAM AI" message, 19 sections).
3. **Automated push notifications** (spec "DREAM POCKET – ADVANCED AUTOMATED PUSH NOTIFICATION …", 15 parts): daily tips, budget thresholds, weekly/monthly summaries, dedupe, quiet hours, Settings prefs, admin page. Needs Vercel Cron (or Blaze). Set `data.category` (tip/budget/report/insight/family) on each notification so the new filters/icons are exact. Do not break manual FCM sending or the inbox.

## Gotchas
- Budget `spent` = sum of the amounts of `isBudgetExpense` items, so profit (a negative amount) raises Remaining. Home and expenses pages exclude budget items.
- `ExpenseForm` is shared by add, edit, budget and family. The Profit toggle shows only when `defaultValues.isBudgetExpense`.
- Not verified in a real browser, because it needs a login. Check on a phone (Android Chrome and iPhone Safari).
