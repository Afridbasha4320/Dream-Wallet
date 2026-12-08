/**
 * QA only: renders the share receipt (src/lib/receipt-generator.ts) for a few sample expenses in the
 * real app and saves the PNGs, to check by eye (English + Telugu, PhonePe / Cash / Card, long notes).
 * Run: node --experimental-transform-types e2e/emu/receipt-shots.mts <playwright index.mjs> <out dir>
 */
import fs from "node:fs";
import { APP, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";

const [pwPath, out] = process.argv.slice(2);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(out!, { recursive: true });
await resetEmulators();
const me = await person("Ravi");
const browser = await pw.chromium.launch({ channel: "chrome", headless: true });
const page = await (await browser.newContext(deviceOpts("chromium", 390))).newPage();
await login(page, me);
const now = Math.floor(Date.now() / 1000);
const samples = [
  { name: "phonepe-notes", lang: "en", e: { id: "AbC123xyz789Qw", userId: "u", title: "Paid to Sri Lakshmi Kirana & General Stores", amount: 2450, category: "Groceries", date: "2026-12-08", description: "Monthly rice 25 kg, toor dal 2 kg, sunflower oil 5 L and cleaning things for the house. Paid after the discount.", paymentType: "UPI", paymentMethod: "PhonePe", budgetMonth: "2026-11", createdAt: { seconds: now } } },
  { name: "cash-short", lang: "en", e: { id: "Zz9", userId: "u", title: "Tea", amount: 20, category: "Food", date: "2026-12-08", paymentType: "Cash", paymentMethod: "Cash", createdAt: { seconds: now } } },
  { name: "income-card", lang: "en", e: { id: "Inc42", userId: "u", title: "Salary", amount: -45000, category: "Income", date: "2026-12-01", paymentType: "Bank Transfer", paymentMethod: "Bank Transfer", createdAt: { seconds: now } } },
  { name: "te-gpay", lang: "te", e: { id: "TeLuGu1", userId: "u", title: "కూరగాయలు", amount: 380, category: "Groceries", date: "2026-12-08", description: "టమోటా, ఉల్లిపాయలు, పచ్చిమిర్చి", paymentType: "UPI", paymentMethod: "Google Pay", isBudgetExpense: true, createdAt: { seconds: now } } },
];
for (const s of samples) {
  await page.evaluate(async (lang: string) => {
    const i18n = await import("/src/lib/i18n.tsx");
    await (i18n as any).setLanguage?.(lang);
  }, s.lang);
  const dataUrl: string = await page.evaluate(async (e: any) => {
    const mod = await import("/src/lib/receipt-generator.ts");
    const f: File = await mod.generateBrandedReceiptFile(e, "");
    return await new Promise<string>((r) => {
      const fr = new FileReader();
      fr.onload = () => r(String(fr.result));
      fr.readAsDataURL(f);
    });
  }, s.e);
  fs.writeFileSync(`${out}/receipt-${s.name}.png`, Buffer.from(dataUrl.split(",")[1]!, "base64"));
  console.log("saved", s.name);
}
await browser.close();
process.exit(0);
