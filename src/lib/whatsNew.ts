import { tk } from "@/lib/i18n";

/**
 * The app version shown in What's New and saved with a rating. Bump it (and add an entry below,
 * newest first) whenever a release brings something users will notice.
 * Built from the repo's git history (`git log`), features only, in plain words.
 */
export const APP_VERSION = "2.7.0";

export type WhatsNewEntry = {
  version: string;
  /** ISO date (YYYY-MM-DD) of the release. */
  date: string;
  /** i18n keys (English text); render with t(). */
  items: string[];
};

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: "2.7.0",
    date: "2026-12-08",
    items: [
      tk("Share Receipt makes a fresh official receipt with the payment app's logo, category, date, time and notes"),
      tk("Long-press any expense in History or Budget to edit or delete it"),
      tk("Group admins can set a group photo and change the group name"),
      tk("Delete Account now erases all your data, not only your sign-in"),
      tk("App Lock no longer locks you out while you take a bill photo or pick a picture"),
    ],
  },
  {
    version: "2.6.0",
    date: "2026-12-08",
    items: [
      tk("Scan a receipt: take a photo of a bill and the expense form fills itself"),
      tk("Choose which month's budget an expense counts in (optional)"),
      tk("The phone's top bar now matches the page colour (no white strip)"),
      tk("Say several expenses in one go and they fill the form one after another"),
      tk("New Help and Support, Privacy Policy, Terms of Service and Rate the app pages"),
      tk("Update the app from What's New and watch the progress"),
      tk("Coins fall into the jar on the login page"),
    ],
  },
  {
    version: "2.5.0",
    date: "2026-12-07",
    items: [
      tk("Voice entry: speak an expense in any language and the form fills itself"),
      tk("Your words appear live while you speak"),
      tk("If the AI is busy, your spoken words are kept so you can try again or type"),
      tk("New login page with simple password steps"),
      tk("Change your password with an email link"),
      tk("A half-typed expense is kept when you leave the app and come back"),
      tk("A family invite link still works after you log in"),
      tk("Set a budget from any date, and see each member's contribution in a group"),
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-06",
    items: [
      tk("Dream Pocket now speaks 19 languages"),
      tk("Travel Tracker: split trip costs, pay by UPI and upload the payment screenshot"),
      tk("Family chat: long-press an expense to edit or delete it"),
      tk("Delete a family group, and see the day's total in the family chat"),
      tk("Family invites like WhatsApp, with a shareable join link"),
      tk("New members see only expenses added after they joined, unless the owner shares the earlier history"),
      tk("A short guided tour on your first visit"),
      tk("Notifications four times a day that open the exact page, plus a Recycle Bin"),
      tk("No more duplicate notifications"),
      tk("Your data is locked so only you and your family members can read it"),
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-04",
    items: [
      tk("Dream AI: ask questions about your spending for any month"),
      tk("Daily tips, budget alerts and weekly and monthly summaries"),
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-03",
    items: [
      tk("A fresh Pocket Light design with a new Home screen"),
      tk("Family chat for shared expenses"),
      tk("One simple form for every expense"),
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-04",
    items: [
      tk("Initial release of Dream Pocket"),
      tk("Add and track daily expenses"),
      tk("Set monthly budgets"),
      tk("Family Budget sharing"),
      tk("Dark mode support"),
      tk("App Lock with PIN or fingerprint"),
    ],
  },
];
