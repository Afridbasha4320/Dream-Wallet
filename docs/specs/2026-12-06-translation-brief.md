# Translation brief (Dream Pocket language files)

App: Dream Pocket, a personal + family expense manager for people in India (amounts in ₹). Users are ordinary families, many not comfortable with English.

Source: `src/locales/en.json` — every key is the English text (key = value), in screen order (home, expenses, forms, budget, family, settings, auth, notifications, reports, server push texts at the end). Output: `src/locales/<code>.json` with EXACTLY the same keys and the translated text as values. Never change a key.

## Must keep exactly
- `{placeholders}` (same names, untranslated, each one kept; move them where the grammar needs).
- `<tags>...</tags>` pairs (same tag names; translate the text inside; you may move the pair).
- Emojis, `₹`, digits, `%`, `·`, `•`, `→`, `\n` line breaks, punctuation that acts as a separator.
- Brand / product names in Latin letters: Dream Pocket, DreamPocket, Dream AI, Google, Apple, Face ID, Touch ID, WhatsApp, UPI, PhonePe, GPay, Google Pay, Paytm, BHIM, Amazon Pay, EMI, PDF, Safari, Chrome, iPhone, iPad, Android, OTP.

## Style
- Simple, everyday written language, like the Telugu/Hindi/... screens of PhonePe, Google Pay or WhatsApp. Not bookish, not over-Sanskritized; use the common English loanword in the native script where that is what people say (e.g. Telugu బడ్జెట్, రిపోర్ట్; Hindi बजट, रिपोर्ट). Polite "you" (మీరు / आप / நீங்கள் ...).
- Buttons, tabs, menu items, chips and short labels: keep them about as short as the English (the bottom bar has ~70 px per label). Full sentences may be longer.
- One glossary per language, used consistently everywhere: Expense(s), Budget, Income, Profit, Family, Member, Owner, Travel, Reports, History, Settings, Notifications, Category, Total, Spent, Remaining, Today, Yesterday, Add, Save, Cancel, Delete, Edit, Payer, Paid, Pending.
- Plural pairs ("{n} expense" / "{n} expenses") each translated naturally.
- Category names (Food, Groceries, Travel, Shopping, Bills, Healthcare, Education, Entertainment, Home, Utilities, Other) are translated; EMI stays EMI.
- Legal / FAQ / help paragraphs: translate fully and faithfully.

## Process
1. Read the brief and `src/locales/en.json`. Decide the glossary first.
2. Write in parts of about 200 keys (in source order) as JSON files under your parts folder, then merge them into `src/locales/<code>.json` with a short node script (keys in en.json order, `JSON.stringify(obj, null, 2)` + newline, UTF-8). Delete the parts.
3. Run `node scripts/i18n.mjs --verbose` — your languages must show `1080/1080` (or the full count) with no "missing" and no "wrong {value} or <tag>". Fix until clean.
4. Re-read at least 60 entries spread over the file (short labels, sentences with placeholders, tRich keys, push texts at the end) and fix anything awkward, wrong, or too long.
5. Edit nothing except your own `src/locales/<code>.json` files (and your parts folder). No git commands that change files.
