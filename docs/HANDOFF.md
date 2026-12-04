# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-04

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore, Cloudinary, Vercel (only `vercel.json` SPA rewrite; NO `api/` folder yet), Capacitor android/ios. No `functions/` folder and no `firebase.json`, so there is no backend yet.
- Lovable-connected repo: never rewrite pushed history (see AGENTS.md). Working tree has many uncommitted UI changes, and nothing is committed yet.
- Done 2026-12-04 (uncommitted, build passes):
  - Budget expenses list sorted newest first. Category Performance is now the home-style donut card plus list.
  - Family list is WhatsApp-style rows, with a WhatsApp header (green create button and family search).
  - Group info: members come first, then contributions and pie. The pie focus box is removed.
  - Chat bubble is Paytm-style, wider, with no blue ticks.
  - Router `scrollRestoration` restores scroll on Back and after a PWA reload.
  - Budget form has an Expense / + Profit radio. Profit is saved as a negative amount (app convention: amount < 0 = income). It shows as a green "+₹". Category charts exclude it.
  - Custom "Other" categories reappear as tiles in the category picker.
  - Share Receipt text now includes the `/expense/<id>` link. Only the owner can open it, because of Firestore rules.

## Next steps
Both need a backend first, and their API calls cost money. Ask the owner for an OK at the START for: the Vercel functions deploy, the AI API key/cost, and whether to use Firebase Blaze or Vercel cron.

1. **Dream AI assistant (owner priority, asked 2026-12-04).**
   - A floating circular assistant button sits in the bottom corner of the home page and opens the Dream AI chat. It must avoid the existing FAB and bottom nav.
   - Phase 1 is read-only Q&A over the user's own data. The server computes the numbers with the same rules as `src/lib/expense-utils.ts`; the model only explains them.
   - Backend: a Vercel function (`api/dream-ai.ts`) that verifies the Firebase ID token with firebase-admin, fetches only that uid's expenses, budgets and families, and calls the AI.
   - The key lives in a server env var. Read `~/.claude/GEMINI-API.md` first.
   - Keep chat history in `users/{uid}/aiChats`. Show charts with recharts in the reply.
   - Later phases: actions that need confirmation, voice input, Telugu.
   - The full spec is in the owner's 2026-12-04 message: "DREAM POCKET – DREAM AI", 19 sections.
2. **Automated push notifications.**
   - FCM already works when sent by hand. Spec: "DREAM POCKET – ADVANCED AUTOMATED PUSH NOTIFICATION …", 15 parts.
   - Build daily tips, budget-threshold alerts, and weekly and monthly summaries, with dedupe, quiet hours, preferences in Settings, and an admin page.
   - It needs scheduled server jobs (Vercel Cron, or Cloud Functions + Scheduler on Blaze).
   - Inspect `src/lib/notifications.ts`, `notificationHistory.ts`, `src/sw.ts` and `firestore.rules` first. Do not break manual sending or the history inbox.

## Gotchas
- Budget `spent` = sum of the amounts of `isBudgetExpense` items, so profit (a negative amount) raises Remaining. Home and expenses pages exclude budget items.
- `ExpenseForm` is shared by add, edit, budget and family. The Profit toggle shows only when `defaultValues.isBudgetExpense`.
- Not verified in a real browser, because it needs a login. Check on a phone (Android Chrome and iPhone Safari).
