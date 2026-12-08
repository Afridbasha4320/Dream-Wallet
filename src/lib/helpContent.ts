import { tk } from "@/lib/i18n";

/** Help content as data, so the Help, FAQ and How to use pages can search it. Keys = English text. */
export type HelpItem = { q: string; a: string };

export const FAQS: HelpItem[] = [
  { q: tk("How do I add an expense?"), a: tk("Tap the + button on the Home or Expenses screen, fill out the amount and details, and tap Save.") },
  { q: tk("Can I add an expense by voice?"), a: tk("Yes. Tap the microphone on the add expense screen and say the expense in any language, for example \"200 rupees for vegetables by UPI\". The form fills itself, you check it and tap Save. You can say several expenses in one go.") },
  { q: tk("Can I scan a bill or receipt?"), a: tk("Yes. On the add expense screen, take or choose a photo of the bill. The amount, date, shop and category are filled in for you to check before saving.") },
  { q: tk("How do I edit or delete an expense?"), a: tk("Go to the Expenses tab, tap on any expense in the list, and use the Edit or Delete options.") },
  { q: tk("How does Monthly Income work?"), a: tk("Set your monthly income on the Home screen. Dream Pocket uses it to show how much you have left for the month.") },
  { q: tk("How is Remaining calculated?"), a: tk("Remaining = Monthly Income - Total Expenses for the current month.") },
  { q: tk("How does Family Budget work?"), a: tk("Create a family group or join one with an invite link. Everyone in the group sees the shared expenses in the family chat. Your personal expenses stay private to you.") },
  { q: tk("What is Dream AI?"), a: tk("Dream AI answers questions about your own spending, for example \"How much did I spend on food last month?\". It reads only your data and your family groups.") },
  { q: tk("How do I change the language?"), a: tk("Go to Settings > Language and pick one of the 19 languages.") },
  { q: tk("How do I enable notifications?"), a: tk("Go to Settings > Notifications to customize your daily reminders and budget alerts.") },
  { q: tk("How do I enable App Lock?"), a: tk("Go to Settings > Privacy & Security to set up a PIN or Biometric lock for the app.") },
  { q: tk("How do I change my profile?"), a: tk("Tap on your Profile on the home screen or Settings > Account to update your name and photo.") },
  { q: tk("How do I update the app?"), a: tk("When a new version is ready, a message appears. Open What's New and tap Update now. The app restarts in a few seconds with your data as it was.") },
  { q: tk("How do I delete my account?"), a: tk("Go to Settings > Account > Delete Account. This erases your account and everything saved in it, and cannot be undone. Groups you created are deleted for all their members.") },
];

export type HowToItem = { title: string; desc: string };

export const HOW_TO: HowToItem[] = [
  { title: tk("Adding expenses"), desc: tk("Tap the floating + button anytime to quickly log an expense. Categorize it to track your spending habits.") },
  { title: tk("Speaking an expense"), desc: tk("Tap the microphone, say what you spent in your own language, check the filled form and save.") },
  { title: tk("Scanning a receipt"), desc: tk("Add a photo of a bill on the add expense screen. The details are filled in for you to check.") },
  { title: tk("Managing Monthly Income"), desc: tk("Set your monthly income on the Home screen to see exactly how much you have left to spend.") },
  { title: tk("Setting a budget"), desc: tk("Open Budget, choose the month and enter the amount. You get an alert when spending gets close to it.") },
  { title: tk("Viewing spending"), desc: tk("The Expenses tab shows your recent transactions. You can filter them by category or time.") },
  { title: tk("Using Family Budget"), desc: tk("Create a family group and share the invite link. Members see the shared expenses in the family chat.") },
  { title: tk("Tracking a trip"), desc: tk("Turn on Travel Tracker in a family group to split trip costs and settle up by UPI.") },
  { title: tk("Asking Dream AI"), desc: tk("Ask Dream AI about your spending in plain words and get answers with charts.") },
  { title: tk("Managing notifications"), desc: tk("Enable daily reminders to log expenses, or get alerted when you're close to your budget limit.") },
  { title: tk("Using App Lock"), desc: tk("Keep your financial data private by requiring a PIN or Biometrics every time you open the app.") },
];
