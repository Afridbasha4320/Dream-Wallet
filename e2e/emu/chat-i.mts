/**
 * QA only: Chat I (2026-12-08) in the real app against the local emulators with the repo's firestore.rules:
 * status bar colour per page, "Which month's budget should this expense use?", receipt scanner (AI mocked),
 * Help & Support / Privacy / Terms / Rate / What's New pages with search.
 * Needs: see helpers.mts.
 * Run: node --experimental-transform-types e2e/emu/chat-i.mts <playwright index.mjs> <screenshot dir> [webkit|chromium]
 */
import fs from "node:fs";
import { collection, getDocs, query, where } from "firebase/firestore";
import { APP, checker, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";

const [pwPath, shots, engineArg] = process.argv.slice(2);
const engine = (engineArg === "webkit" ? "webkit" : "chromium") as "webkit" | "chromium";
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
let lastPage: any = null;
const { check, report } = checker(async (name) => {
  if (!lastPage || lastPage.isClosed()) return;
  await lastPage.screenshot({ path: `${shots}/${engine}-FAIL-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 50)}.png` });
  console.log("      at", lastPage.url());
});
const must = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg); };
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const now = new Date();
const cur = ym(now);
const prev = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));

await resetEmulators();
const me = await person("Ivy");
const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
const errors: string[] = [];
async function open(width = 390, dark = false) {
  const ctx = await browser.newContext(deviceOpts(engine, width, dark));
  if (dark) await ctx.addInitScript(() => localStorage.setItem("expense-harmony-theme", "dark"));
  const page = await ctx.newPage();
  lastPage = page;
  page.on("pageerror", (e: any) => errors.push(`pageerror: ${String(e).slice(0, 200)}`));
  page.on("console", (m: any) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 300)}`); });
  await login(page, me);
  return page;
}
const S = (page: any, name: string) => page.screenshot({ path: `${shots}/${engine}-${name}.png` });
const themeColor = (page: any) => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"));
const myExpenses = async () => (await getDocs(query(collection(me.db, "expenses"), where("userId", "==", me.uid)))).docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

const page = await open(390);

/* -------------------------------------------------------------- 1. status bar colour */
await check("status bar: Home hero colour on the phone, page background elsewhere, dark follows", async () => {
  await page.goto(`${APP}/`);
  await page.waitForTimeout(1200);
  must((await themeColor(page)) === "#54589a", `home ${await themeColor(page)}`);
  await page.goto(`${APP}/settings`);
  await page.waitForTimeout(800);
  must((await themeColor(page)) === "#f5f5f7", `settings ${await themeColor(page)}`);
  const dark = await open(390, true);
  await dark.goto(`${APP}/expenses`);
  await dark.waitForTimeout(1000);
  must((await themeColor(dark)) === "#000000", `dark ${await themeColor(dark)}`);
  await dark.context().close();
  lastPage = page;
});

/* ------------------------------------------------- 2. which month's budget (optional) */
await check("budget month: Previous month chosen → saved, counts in that month's budget", async () => {
  await page.goto(`${APP}/add-expense?source=budget&isBudget=true&month=${cur}`);
  await page.locator('input[name="amount"]').first().waitFor({ timeout: 15000 });
  await page.locator('input[name="amount"]').first().fill("2000");
  await page.locator('input[name="title"]').fill("Rent top-up");
  const q = page.getByText("Which month's budget should this expense use?").last();
  await q.scrollIntoViewIfNeeded();
  must(await page.getByText(/Not chosen: it counts in the month of its date/).isVisible(), "optional hint");
  await page.getByRole("button", { name: /^Previous month/ }).click();
  await page.getByText(/Counts in the .* budget\./).first().waitFor({ timeout: 3000 });
  await S(page, "budget-month-chosen-390");
  await page.locator('button[type="submit"]').last().click();
  await page.waitForURL((u: URL) => u.pathname === "/budget", { timeout: 15000 });
  must(page.url().includes(`month=${prev}`), "budget opened the chosen month: " + page.url());
  await page.getByText("Rent top-up").first().waitFor({ timeout: 10000 });
  const saved = (await myExpenses()).find((e) => e.title === "Rent top-up");
  must(saved?.budgetMonth === prev && saved.date.slice(0, 7) === cur && saved.isBudgetExpense === true, `saved ${JSON.stringify(saved)}`);
  await page.goto(`${APP}/budget?month=${cur}`);
  await page.waitForTimeout(1500);
  must(!(await page.getByText("Rent top-up").count()), "not in the current month's budget");
});

await check("budget month: not chosen → field absent (counts by date, as before)", async () => {
  await page.goto(`${APP}/add-expense`);
  await page.locator('input[name="amount"]').first().waitFor({ timeout: 15000 });
  await page.locator('input[name="amount"]').first().fill("120");
  await page.locator('input[name="title"]').fill("Tea and snacks");
  await page.getByRole("button", { name: "Add Expense", exact: true }).click();
  for (let i = 0; i < 15 && new URL(page.url()).pathname !== "/"; i++) {
    const msg = await page.locator("[data-sonner-toast], form [id$='-form-item-message'], form .text-destructive").allTextContents();
    if (msg.length) console.log("      ui:", JSON.stringify(msg).slice(0, 300));
    await page.waitForTimeout(1000);
  }
  await page.waitForURL((u: URL) => u.pathname === "/", { timeout: 3000 });
  const saved = (await myExpenses()).find((e) => e.title === "Tea and snacks");
  must(saved && !("budgetMonth" in saved), `saved ${JSON.stringify(saved)}`);
});

await check("budget month: edit → custom month, shown on the details page; clearing removes it", async () => {
  const exp = (await myExpenses()).find((e) => e.title === "Tea and snacks")!;
  await page.goto(`${APP}/edit-expense/${exp.id}`);
  await page.locator('input[name="title"]').waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Custom month" }).click();
  await page.getByRole("combobox", { name: "Choose a month" }).selectOption(prev);
  await page.locator('button[type="submit"]').last().click();
  await page.waitForTimeout(2000);
  let saved = (await myExpenses()).find((e) => e.id === exp.id);
  must(saved?.budgetMonth === prev, `edit saved ${JSON.stringify(saved)}`);
  await page.goto(`${APP}/expense/${exp.id}`);
  await page.getByText("Budget month").waitFor({ timeout: 30000 });
  await page.goto(`${APP}/edit-expense/${exp.id}`);
  await page.locator('input[name="title"]').waitFor({ timeout: 15000 });
  // The chosen month is last month, so that chip shows as chosen; tapping it again clears the choice.
  must((await page.getByRole("button", { name: /^Previous month/ }).getAttribute("aria-pressed")) === "true", "previous chip shows the saved month");
  await page.getByRole("button", { name: /^Previous month/ }).click();
  await page.locator('button[type="submit"]').last().click();
  await page.waitForTimeout(2000);
  saved = (await myExpenses()).find((e) => e.id === exp.id);
  must(saved && !("budgetMonth" in saved), `cleared ${JSON.stringify(saved)}`);
});

/* ------------------------------------------------------------ 3. receipt scanner (AI mocked) */
await check("receipt scanner: Scan bill → photo read → form filled + photo attached as receipt (not saved yet)", async () => {
  let sent: any = null;
  await page.route("**/api/voice-expense", async (route: any) => {
    sent = JSON.parse(route.request().postData() || "{}");
    await new Promise((r) => setTimeout(r, 700));
    return route.fulfill({ json: { transcript: "Bill from Reliance Fresh", language: "", languageName: "", question: "", expenses: [{ title: "Reliance Fresh", amount: 450, category: "Groceries", customCategory: "", date: `${cur}-05`, dateSaid: true, paymentType: "UPI", upiApp: "PhonePe", notes: "Milk, bread", kind: "expense" }] } });
  });
  const before = (await myExpenses()).length;
  await page.goto(`${APP}/add-expense`);
  await page.getByRole("button", { name: "Scan bill" }).click({ timeout: 15000 });
  await page.getByText("Upload from gallery").waitFor({ timeout: 5000 });
  await S(page, "receipt-sheet-390");
  await page.locator('input[type="file"][accept="image/*"]:not([capture])').first().setInputFiles(process.env.BILL!);
  await page.getByText("From your bill").waitFor({ timeout: 15000 });
  must(sent?.mode === "receipt" && sent.image?.data?.length > 1000 && /^image\//.test(sent.image.mime), "image sent in receipt mode");
  must(await page.locator('input[name="title"]').inputValue() === "Reliance Fresh", "merchant as name");
  must(await page.locator('input[name="amount"]').first().inputValue() === "450", "amount");
  must(!!(await page.locator('img[src^="blob:"]').count()), "bill attached as the receipt preview");
  must((await myExpenses()).length === before, "nothing saved yet");
  await S(page, "receipt-filled-390");
  await page.unroute("**/api/voice-expense");
});

/* ---------------------------------------- 4. Help & Support + full pages with search */
await check("Help and Support: every row on one line at 360 px, search finds an FAQ answer", async () => {
  const p = await (await browser.newContext(deviceOpts(engine, 360))).newPage();
  lastPage = p;
  await login(p, me);
  await p.goto(`${APP}/settings?view=help`);
  await p.getByText("Privacy Policy").first().waitFor({ timeout: 15000 });
  const tall = await p.evaluate(() => [...document.querySelectorAll("button, a")].filter((b) => /FAQ|How to Use|Contact Support|Report a Problem|Send Feedback|What's New|Privacy Policy|Terms of Service|Rate the App/.test(b.textContent || "")).map((b) => { const r = (b.querySelector("span,p,div:last-child") || b).getBoundingClientRect(); const lh = parseFloat(getComputedStyle(b).lineHeight) || 24; return { t: b.textContent!.trim().slice(0, 30), lines: Math.round(b.getBoundingClientRect().height / lh) }; }).filter((x) => x.lines > 3));
  must(!tall.length, `rows too tall: ${JSON.stringify(tall)}`);
  must((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, "no sideways scroll at 360");
  await S(p, "help-360");
  await p.getByPlaceholder("Search help").fill("receipt");
  await p.waitForTimeout(500);
  must((await p.textContent("body"))!.toLowerCase().includes("receipt"), "search shows a match");
  await p.context().close();
  lastPage = page;
});

for (const [path, ph, word] of [["/privacy", "Search this page", "Gemini"], ["/terms", "Search this page", "account"], ["/faq", null, "budget"], ["/how-to-use", null, "microphone"], ["/whats-new", "Search updates", "receipt"]] as const) {
  await check(`${path}: full page with a search bar that filters ("${word}")`, async () => {
    await page.goto(`${APP}${path}`);
    const box = ph ? page.getByPlaceholder(ph) : page.locator('input[type="search"], input[placeholder^="Search"]').first();
    await box.waitFor({ timeout: 15000 });
    await box.fill(word);
    await page.waitForTimeout(500);
    must(await page.locator("mark").count() > 0, "matches highlighted");
    await box.fill("zzqxw");
    await page.waitForTimeout(400);
    must(/No (results|matches)|Nothing found|No .* found/i.test((await page.textContent("body"))!), "empty state");
    await S(page, `page${path.replace(/\//g, "-")}-390`);
  });
}

await check("What's New: version + update panel; Rate the App saves stars + comment to my profile", async () => {
  await page.goto(`${APP}/whats-new`);
  await page.getByText(/Version \d+\.\d+\.\d+/).first().waitFor({ timeout: 15000 });
  await page.goto(`${APP}/rate`);
  await page.getByRole("radio", { name: "4 stars" }).or(page.getByRole("button", { name: "4 stars" })).first().click({ timeout: 15000 });
  await page.locator("textarea").fill("Voice entry is great");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const { getDoc, doc } = await import("firebase/firestore");
  let r: any = null;
  for (let i = 0; i < 20 && !r; i++) { await page.waitForTimeout(1000); r = (await getDoc(doc(me.db, "users", me.uid))).data()?.appRating; }
  must(r?.stars === 4 && r.comment === "Voice entry is great", `rating ${JSON.stringify(r)}`);
  await S(page, "rate-sent-390");
});


const fails = report();
errors.forEach((x) => console.log(" !", x));
await browser.close();
process.exit(fails ? 1 : 0);
