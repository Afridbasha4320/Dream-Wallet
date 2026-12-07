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

## Built (Chat E, 2026-12-07)
- **Engine:** the phone's own recorder (MediaRecorder: webm/opus on Chrome/Android/Edge, ogg on Firefox, mp4 on older
  Safari) → `api/voice-expense.ts` → Gemini (audio in, `VOICE_AI_MODEL` or `DREAM_AI_MODEL`, default
  gemini-3.1-flash-lite). One engine on every browser: auto-detects the language, handles mixed speech, keeps the
  original script. No Web Speech API (it needs a fixed language, is missing in Firefox and Android WebView, and fights
  the recorder for the mic). Live transcript = a `mode: "partial"` call every 2.5 s on the clip so far.
- **Server cleaning** (`normalizeVoiceResult`, tests `scripts/test-voice.mts`): only known categories (user's own
  included), payment types, UPI apps; real dates within ~13 months; amount/date unclear → null → the card asks.
  No date said → the form's default date, shown as "Not said". Profit only on the budget page. Max 10 per clip.
- **UI** (`src/components/VoiceExpenseSheet.tsx`, mic button in `ExpenseForm`): sheet starts listening on tap; level
  orb + waveform + timer (60 s cap) + live transcript + language picker (Auto + 19 app languages + Odia, Assamese);
  Stop / Cancel / Retry; review = "You said" + detected language + AI question + one editable card per expense;
  "Speak to correct or add more" (sends the cards as PREVIOUS); Confirm & Save validates with the form's zod schema.
  Errors: mic blocked / no mic / mic busy / offline / not configured / too short → message + Type instead (typed
  text goes through the same AI step). App to background mid-recording → stops and processes what was said.
- **Saving:** add screens pass `voiceSave` (`add-expense.tsx` `saveExpense`, `AddFamilyExpenseDialog`
  `saveFamilyExpense` incl. travel guard + travel push); edit screens get fill-only ("Use these details").
- Native: Android RECORD_AUDIO + MODIFY_AUDIO_SETTINGS, iOS NSMicrophoneUsageDescription (native builds still bundle old dist).
- Section 8 of the founder's spec was still missing at build time; built with: smooth mic animation, live
  transcription, clear recording status, language picker + detected language chip, reduced-motion support.
