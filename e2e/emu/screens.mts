/**
 * QA only: screenshots of the Chat A screens on iPhone (WebKit) and Android (Chrome) phone widths
 * plus desktop, light + dark, and a check that no page is wider than the screen (sideways scroll).
 * Screens: join page signed out, paste-link box, group info list, logout dialog, theme cards,
 * budget date hint. Needs: see helpers.mts.
 * Run: node --experimental-transform-types e2e/emu/screens.mts <playwright index.mjs> <screenshot dir> [webkit,chromium] [360,390,412,430,1440]
 */
import fs from "node:fs";
import { addDoc, collection, doc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { APP, deviceOpts, loadPlaywright, login, person, resetEmulators, today } from "./helpers.mts";

const [pwPath, shots, enginesArg, widthsArg] = process.argv.slice(2);
const engines = (enginesArg ?? "webkit,chromium").split(",") as ("webkit" | "chromium")[];
const widths = (widthsArg ?? "360,390,412,430,1440").split(",").map(Number);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });

await resetEmulators();
const owner = await person("Owner");
const mates = [await person("Erin"), await person("Venkata Lakshmi Narasimha")];
const famRef = await addDoc(collection(owner.db, "families"), { familyName: "QA Home", ownerId: owner.uid, memberIds: [owner.uid], pendingMemberIds: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const fid = famRef.id;
await setDoc(doc(owner.db, `families/${fid}/members`, owner.uid), { userId: owner.uid, role: "owner", status: "active", joinedAt: serverTimestamp() });
const code = "QaLinkCode234";
await setDoc(doc(owner.db, "familyInviteLinks", code), { familyId: fid, familyName: "QA Home", createdBy: owner.uid, createdByName: "Owner", active: true, createdAt: serverTimestamp() });
await updateDoc(famRef, { inviteCode: code, updatedAt: serverTimestamp() });

const problems: string[] = [];
const done: string[] = [];
async function shot(page: any, name: string) {
  await page.waitForTimeout(700);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) problems.push(`${name}: page is ${over}px wider than the screen`);
  await page.screenshot({ path: `${shots}/${name}.png` });
  done.push(name);
}
async function step(name: string, fn: () => Promise<unknown>) {
  try { await fn(); } catch (e: any) { problems.push(`${name}: ${String(e?.message ?? e).split("\n")[0]}`); }
}

for (const engine of engines) {
  const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
  // Members join once through the real app (rules need the app's batch).
  if (engine === engines[0]) {
    for (const m of mates) {
      const page = await (await browser.newContext(deviceOpts(engine, 1440))).newPage();
      await login(page, m);
      await page.goto(`${APP}/join/${code}`);
      await page.getByRole("button", { name: /Join QA Home/ }).click({ timeout: 15000 });
      await page.waitForURL((u: URL) => u.pathname.includes(fid), { timeout: 15000 });
      await addDoc(collection(m.db, `families/${fid}/expenses`), { familyId: fid, addedBy: m.uid, title: `${m.name} lunch`, amount: 450, category: "Food", date: today(), paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      await page.context().close();
    }
    await addDoc(collection(owner.db, `families/${fid}/expenses`), { familyId: fid, addedBy: owner.uid, title: "Rent", amount: 12500, category: "Food", date: today(), paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  for (const width of widths) {
    for (const dark of width === 390 || width === 1440 ? [false, true] : [false]) {
      const tag = `${engine}-${width}-${dark ? "dark" : "light"}`;
      const init = (theme: string) => { try { localStorage.setItem("expense-harmony-theme", theme); } catch {} };
      // 1) join page, signed out
      await step(`${tag} join`, async () => {
        const ctx = await browser.newContext(deviceOpts(engine, width, dark));
        await ctx.addInitScript(init, dark ? "dark" : "light");
        const page = await ctx.newPage();
        await page.goto(`${APP}/join/${code}`);
        await page.getByText(/invited you to join|install the DreamPocket app/).first().waitFor({ timeout: 15000 });
        if (engine === "webkit" && width < 1024 && (await page.getByText("First, install the DreamPocket app").isVisible().catch(() => false))) {
          problems.push(`${tag} join: iPhone still sees the install-first gate`);
        }
        await shot(page, `${tag}-1-join-signedout`);
        await ctx.close();
      });
      // signed-in screens as the owner
      const ctx = await browser.newContext(deviceOpts(engine, width, dark));
      await ctx.addInitScript(init, dark ? "dark" : "light");
      const page = await ctx.newPage();
      await step(`${tag} login`, () => login(page, owner));
      await step(`${tag} paste`, async () => {
        await page.goto(`${APP}/family-budget?invites=1`);
        await page.getByPlaceholder("Paste a group invite link").scrollIntoViewIfNeeded({ timeout: 15000 });
        await shot(page, `${tag}-2-paste-link`);
      });
      await step(`${tag} group info`, async () => {
        await page.goto(`${APP}/family-budget/${fid}`);
        await page.getByText("QA Home").first().click({ timeout: 15000 });
        await page.getByText("Total", { exact: true }).scrollIntoViewIfNeeded({ timeout: 10000 });
        await shot(page, `${tag}-3-group-info`);
        await page.keyboard.press("Escape");
      });
      await step(`${tag} theme cards`, async () => {
        await page.goto(`${APP}/settings?view=appearance`);
        await page.getByRole("button", { name: "Dark", exact: true }).waitFor({ timeout: 10000 });
        await shot(page, `${tag}-4-theme-cards`);
      });
      await step(`${tag} logout dialog`, async () => {
        await page.goto(`${APP}/settings?view=account`);
        await page.getByText("Sign Out").click({ timeout: 10000 });
        await page.getByText("Log out?").waitFor({ timeout: 5000 });
        await shot(page, `${tag}-5-logout-dialog`);
        await page.getByRole("button", { name: "Cancel" }).click();
      });
      await step(`${tag} budget hint`, async () => {
        const d = new Date(); d.setDate(0); // last day of last month
        await page.goto(`${APP}/add-expense?source=budget&isBudget=true`);
        await page.locator('input[name="amount"]').first().waitFor({ timeout: 15000 });
        await page.getByRole("button", { name: "Date", exact: true }).first().click();
        await page.getByRole("button", { name: /go to the previous/i }).first().click();
        await page.getByRole("gridcell", { name: String(d.getDate()) }).last().click().catch(() => {});
        await page.keyboard.press("Escape");
        await page.getByText(/Counts in the .* budget\./).scrollIntoViewIfNeeded({ timeout: 5000 });
        await shot(page, `${tag}-6-budget-hint`);
      });
      await ctx.close();
    }
  }
  await browser.close();
}
console.log(`${done.length} screenshots, ${problems.length} problems`);
problems.forEach((p) => console.log(" -", p));
process.exit(problems.length ? 1 : 0);
