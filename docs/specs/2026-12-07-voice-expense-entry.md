# Voice expense entry (founder spec, 2026-12-07) — Chat E

Where: **Budget expense page (AddBudgetExpenseDialog) and the expense form (ExpenseForm: add / edit / family)**.
The founder's paste was cut off in section 8 ("Language…"): ask for the rest at the start of the chat.

## Founder's spec (summary of the pasted text, all points kept)
1. **Interface:** mic button inside the existing Add Expense UI (discoverable, does not disturb the manual form). Tap →
   professional recording sheet: recording animation, mic status, live transcript, Stop / Cancel / Retry, detected
   language when available.
2. **All languages:** whatever the speech provider + device/browser supports (Telugu, Hindi, Tamil, Kannada,
   Malayalam, Bengali, Marathi…, international), mixed speech (Telugu+English, Hindi+English), no fixed commands.
   Keep the original wording in the transcript, auto-detect language where possible, language picker as fallback,
   never translate/rewrite needlessly.
3. **Extraction:** name, amount, category, date (today / yesterday / explicit), notes, payment type (cash/UPI/card if
   said). Examples: "I spent 150 rupees on travel today", "Yesterday I paid 200 for groceries",
   "ఈరోజు ట్రావెల్ కోసం 150 రూపాయలు ఖర్చు చేశాను", "நேற்று உணவுக்கு 250 ரூபாய் செலவு செய்தேன்",
   "Aaj office jaane ke liye 100 rupaye kharch kiye".
4. **Confirm before saving:** never auto-save. Confirmation screen with every field editable; **Confirm & Save** /
   **Cancel**. Unclear amount/date/intent → ask the user, never guess.
5. **Context:** several expenses in one sentence ("100 on breakfast and 150 on bus travel" → two, confirm both);
   past/relative dates; rupees/INR/local words; corrections ("actually 180, not 150"). Never invent missing data.
6. **Integration (very important):** reuse the existing form + validation and the existing create services
   (`createExpense`, budget, family `createFamilyExpense`), Firebase Auth/Firestore, UID + family permissions, existing
   categories; budgets, reports, history, totals update as for manual entries. No separate voice DB or parallel maths.
7. **Architecture:** reliable speech-to-text (device/browser or a provider); AI turns the transcript into fields;
   keys only on the server; unsupported browser/language handled with a manual fallback; no raw audio stored unless
   really needed and allowed; handle network errors, recognition errors, interrupted recordings; show real language
   support, do not claim every browser supports every language.
8. **UX:** premium: smooth mic animation, live transcription, clear recording status, language… (cut off).

## Notes from Chat A (Claude)
- Dream AI already has a server route with the Gemini key (`api/dream-ai.ts`, read `~/.claude/GEMINI-API.md` first):
  add the extraction there or in a sibling route; it gets the user's token, so no new secrets in the app.
- Web Speech API (`SpeechRecognition`) is Chrome/Android + Safari only, needs a language code, and on Android it is
  online-only; a server STT (Gemini audio input) covers mixed speech and auto-detect better. Decide in brainstorming.
- Mic permission: browser prompt from the tap; text via `t()` + all 19 locales (`npm run i18n`).
