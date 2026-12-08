/** Screenshots of the Add Expense form (voice + Scan bill row, budget month at the bottom). */
import fs from "node:fs";
import { doc, setDoc } from "firebase/firestore";
import { APP, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";
const [pwPath, shots] = process.argv.slice(2);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
await resetEmulators();
const me = await person("Ivy");
for (const engine of ["chromium", "webkit"] as const) {
  const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
  for (const [width, dark, lang] of (process.env.CONFIGS ? JSON.parse(process.env.CONFIGS) : [[360, false, "en"], [390, true, "en"], [430, false, "en"], [360, false, "te"], [360, false, "ta"], [1440, false, "en"]]) as const) {
    await setDoc(doc(me.db, "users", me.uid), { language: lang }, { merge: true });
    const ctx = await browser.newContext(deviceOpts(engine, width, dark));
    await ctx.addInitScript(([d, l]) => { if (d) localStorage.setItem("expense-harmony-theme", "dark"); }, [dark, lang]);
    const page = await ctx.newPage();
    await login(page, me);
    await page.evaluate((l) => localStorage.setItem("dp-language", l), lang);
    await page.goto(`${APP}/add-expense`);
    await page.locator('input[name="amount"]').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const name = `${engine}-${width}-${dark ? "dark" : "light"}-${lang}`;
    // voice + scan row on one line?
    const row = await page.evaluate(() => {
      const scan = [...document.querySelectorAll("button")].find((b) => b.querySelector("svg.lucide-camera"));
      const voice = document.querySelector("button.voice-cta");
      if (!scan || !voice) return "missing";
      const a = voice.getBoundingClientRect(), b = scan.getBoundingClientRect();
      const vs = voice as HTMLElement, ss = scan as HTMLElement;
      return `sameLine=${Math.abs(a.top - b.top) < 2} voiceCut=${!!vs && vs.scrollWidth > vs.clientWidth + 1} scanCut=${!!ss && ss.scrollWidth > ss.clientWidth + 1} right=${Math.round(b.right)}/${innerWidth} h=${Math.round(a.height)},${Math.round(b.height)}`;
    });
    const order = await page.evaluate(() => {
      const fs = document.querySelector("fieldset"); const up = [...document.querySelectorAll("button")].find((b) => /Upload Receipt|receipt/i.test(b.textContent || "") && b.querySelector("svg"));
      return fs && up ? `monthBelowReceipt=${fs.getBoundingClientRect().top > up.getBoundingClientRect().top}` : "fieldset/receipt missing";
    });
    console.log(name, row, order);
    await page.screenshot({ path: `${shots}/${name}-top.png` });
    await page.locator("fieldset").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/${name}-bottom.png` });
    await ctx.close();
  }
  await browser.close();
}
process.exit(0);
