/**
 * Privacy Policy and Terms of Service text for Dream Pocket (English only on purpose: legal text
 * is not machine-translated). Written from what the code really does (2026-12-08):
 * Firebase Auth + Firestore + Cloud Messaging, Cloudinary uploads, Gemini via api/voice-expense.ts
 * and api/dream-ai.ts, Vercel hosting, localStorage drafts. Owner and place given by the founder
 * on 2026-12-08.
 */
export const LEGAL_UPDATED = "8 December 2026";
/** The address the app's Contact Support button already uses (src/components/settings/HelpForms.tsx). */
export const SUPPORT_EMAIL = "snsnarayanac@gmail.com";
export const OWNER = "Chodisetti Siva Naga Satyanarayana";
export const OWNER_PLACE = "Kakinada, Andhra Pradesh, India";

export type LegalSection = { id: string; title: string; paras?: string[]; bullets?: string[]; after?: string[] };

export const PRIVACY: LegalSection[] = [
  {
    id: "intro",
    title: "About this policy",
    paras: [
      `This policy explains what Dream Pocket ("the app", "we") collects, where it is kept, why, and the choices you have. Dream Pocket is run by ${OWNER}, ${OWNER_PLACE}. It covers the Dream Pocket web app at dream-pocket.vercel.app and the app you install from it on your phone or computer.`,
    ],
  },
  {
    id: "give",
    title: "Information you give us",
    bullets: [
      "Account: your name and email address, and your profile photo if you sign in with Google or add one. Passwords are handled by Firebase Authentication; we never see or store your password.",
      "Expenses and income: amount, name, category, date, payment method, notes, and any receipt photo you attach.",
      "Budgets and the monthly income you set.",
      "Family groups: the group name, its members, shared family expenses, invite links, Travel Tracker settings (including a UPI ID a payer chooses to enter) and payment screenshots uploaded as proof.",
      "Dream AI: the questions you ask and the answers, so your chat history is there next time.",
      "Ratings, feedback and problem reports you send from the app.",
    ],
  },
  {
    id: "auto",
    title: "Information collected automatically",
    bullets: [
      "Notification token: if you allow notifications, a Firebase Cloud Messaging token for your device, together with a device ID, your device platform and browser name (user agent), so reminders reach the right device only once.",
      "Your in-app notifications (reminders, budget alerts, family updates) in your Notifications inbox.",
      "App Lock: if you turn on fingerprint or face lock, a setting and a device credential ID are saved. Your fingerprint or face never leaves your device; your phone does the check.",
      "Settings such as your language and theme.",
      "Our hosting provider receives standard request data, such as your IP address and browser type, to deliver the app and protect it from abuse.",
    ],
    after: ["We do not use advertising trackers or third-party analytics."],
  },
  {
    id: "device",
    title: "Stored only on your device",
    bullets: [
      "Drafts: a half-typed expense form is kept in your browser's local storage so it is not lost if the app closes. It is removed when you save, or after 12 hours.",
      "A copy of your recent Dream AI messages, your language and theme choice, and a device ID.",
      "The app's own files, cached by the service worker so the app opens fast and works offline.",
    ],
    after: ["Logging out or clearing this site's data in your browser removes these."],
  },
  {
    id: "ai",
    title: "Voice, receipt photos and Dream AI",
    bullets: [
      "Voice entry: your short recording, or the words your phone recognised, is sent to our server and then to Google's Gemini API only to fill in the expense form. Dream Pocket does not keep the recording.",
      "Live typing while you speak uses your phone's or browser's own speech recognition (for example Google's or Apple's), under that provider's terms.",
      "Receipt scanner: the photo is sent to the Gemini API only to read the bill. This step does not store the photo. If you attach the photo to the expense as a receipt, it is uploaded to Cloudinary and its link is saved with the expense.",
      "Dream AI: to answer you, our server reads your own expenses, budgets and family groups with your sign-in (so the same access rules apply) and sends the needed figures with your question to the Gemini API.",
    ],
    after: ["AI answers can be wrong. Always check the amounts before you save."],
  },
  {
    id: "providers",
    title: "Where your data is kept",
    bullets: [
      "Google Firebase (Authentication, Cloud Firestore, Cloud Messaging): your account, app data, notifications and push delivery.",
      "Cloudinary: images you upload (receipts, profile photos, payment screenshots).",
      "Google Gemini API: voice, receipt photos and Dream AI questions, processed to give an answer.",
      "Vercel: hosts the app and runs our server functions (voice entry, Dream AI, notifications).",
    ],
    after: ["These providers may process data on servers outside your country, under their own terms and security."],
  },
  {
    id: "who",
    title: "Who can see your data",
    bullets: [
      "Your personal expenses, income, budgets and Dream AI chats: only you. Database rules enforce this.",
      "Family groups: every member of a group sees the group's shared expenses, member names and photos, contributions and Travel Tracker records. A member who joins later sees only expenses added after joining, unless the owner shares the earlier history with that member.",
      "We do not sell your data and do not share it for advertising.",
      "We may disclose data when the law requires it.",
    ],
  },
  {
    id: "use",
    title: "How we use your data",
    bullets: [
      "To run the app: save and show your expenses, budgets, reports and family groups.",
      "To send the reminders and alerts you turned on.",
      "To keep your account secure and stop misuse.",
      "To answer your support requests and improve the app from ratings and feedback.",
    ],
  },
  {
    id: "choices",
    title: "Your choices and deleting data",
    bullets: [
      "You can edit or delete any expense, budget or income at any time, and delete a family group you own.",
      "Turn notifications off in Settings > Notifications or in your phone's settings.",
      `Settings > Account > Delete Account erases your account at once: your profile, expenses, budgets, income, notifications, Dream AI chats and sign-in. Groups you created are deleted for all their members; from groups you joined you are removed, and the expenses you added there stay with that group. Receipt and profile photo files are no longer linked to any account; to have those files erased too, email ${SUPPORT_EMAIL}.`,
    ],
  },
  {
    id: "retention",
    title: "How long we keep data",
    paras: [
      "We keep your data while your account exists so the app can show your history. Drafts on your device expire after 12 hours. When you delete your account (or ask us to erase your data), we delete it from our database at once; copies in provider backups expire on their own schedule.",
    ],
  },
  {
    id: "security",
    title: "Security",
    paras: [
      "Data travels over HTTPS, and database rules let each person read only their own data and the family groups they belong to. You can add App Lock for extra privacy on your phone. No system is perfectly secure, so please keep your password private.",
    ],
  },
  {
    id: "children",
    title: "Children",
    paras: ["Dream Pocket is not meant for children under 13, and we do not knowingly collect their data."],
  },
  {
    id: "changes",
    title: "Changes to this policy",
    paras: ["When this policy changes, we update this page and the date above. Important changes are also listed in What's New."],
  },
  {
    id: "contact",
    title: "Contact",
    paras: [`Questions or requests about your data: ${OWNER} (Dream Pocket), ${OWNER_PLACE}, ${SUPPORT_EMAIL}.`],
  },
];

export const TERMS: LegalSection[] = [
  {
    id: "accept",
    title: "Agreement",
    paras: [
      `These terms are an agreement between you and ${OWNER} for your use of Dream Pocket. By creating an account or using the app, you agree to them. If you do not agree, please do not use the app.`,
    ],
  },
  {
    id: "service",
    title: "The service",
    paras: [
      "Dream Pocket helps you record personal and family expenses, set budgets, see reports and get reminders. It is currently free to use. Dream Pocket does not hold or move money: UPI buttons only open your own UPI app, and any payment is between you and the person you pay.",
    ],
  },
  {
    id: "account",
    title: "Your account",
    bullets: [
      "Give accurate information and keep your password private.",
      "You are responsible for what happens under your account.",
      "Tell us quickly if you think someone else is using it.",
    ],
  },
  {
    id: "content",
    title: "Your content",
    paras: [
      "The expenses, notes, photos and other content you add stay yours. You allow us to store and process them only to run the app for you, including sending them to the service providers listed in the Privacy Policy.",
    ],
  },
  {
    id: "family",
    title: "Family groups",
    bullets: [
      "Only invite people you trust. Everyone in a group sees the group's shared expenses.",
      "The group owner can share earlier history with a member and can delete the group.",
      "Do not add another person's private information without their permission.",
    ],
  },
  {
    id: "ai",
    title: "AI features",
    paras: [
      "Voice entry, the receipt scanner and Dream AI use artificial intelligence and can make mistakes. Check every amount, date and category before saving. Answers and reports are for your information only and are not financial, tax or legal advice.",
    ],
  },
  {
    id: "use",
    title: "Acceptable use",
    bullets: [
      "Do not use the app for anything unlawful.",
      "Do not try to read other people's data or get around security.",
      "Do not overload, attack or copy the service, or misuse invite links and notifications.",
    ],
  },
  {
    id: "changes-service",
    title: "Updates and availability",
    paras: [
      "We improve the app often. New versions arrive as in-app updates and are listed in What's New. Features may change, pause or stop, and the service may sometimes be unavailable.",
    ],
  },
  {
    id: "end",
    title: "Ending your use",
    paras: [
      "You can stop using Dream Pocket at any time and delete your account in Settings > Account. We may suspend accounts that break these terms or put other users at risk.",
    ],
  },
  {
    id: "liability",
    title: "Disclaimer and limit of liability",
    paras: [
      "The app is provided \"as is\" without warranties of any kind. To the extent the law allows, we are not liable for indirect or consequential losses, or for decisions you make based on the app's figures or AI answers.",
    ],
  },
  {
    id: "law",
    title: "Governing law",
    paras: ["These terms are governed by the laws of India. Any dispute about them or the app is subject to the courts at Kakinada, Andhra Pradesh, India."],
  },
  {
    id: "changes",
    title: "Changes to these terms",
    paras: ["When these terms change, we update this page and the date above. If you keep using the app after a change, the new terms apply."],
  },
  {
    id: "contact",
    title: "Contact",
    paras: [`Questions about these terms: ${OWNER} (Dream Pocket), ${OWNER_PLACE}, ${SUPPORT_EMAIL}.`],
  },
];
