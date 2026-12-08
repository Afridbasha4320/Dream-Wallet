/**
 * QA only: App Lock + camera / photo picker (founder bug 2026-12-08: with App Lock on, Scan bill → Take photo
 * locked the app and the fingerprint unlock did not work). Chrome with Android phone settings and a virtual
 * fingerprint device (WebAuthn, always says yes).
 *  1. App Lock on: the app opens locked and unlocks with the fingerprint.
 *  2. Scan bill → Take photo → the app goes to the background and comes back: NOT locked, scan sheet still open.
 *  3. Going to the background without such a tap: locked; on return the fingerprint prompt runs and unlocks.
 *  4. Locked while hidden: no prompt is started until the app is visible again.
 * Run: node --experimental-transform-types e2e/emu/app-lock-trip.mts <playwright index.mjs> <screenshot dir>
 */
import fs from "node:fs";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { APP, checker, deviceOpts, loadPlaywright, login, person, resetEmulators } from "./helpers.mts";

const [pwPath, shots] = process.argv.slice(2);
const pw = await loadPlaywright(pwPath!);
fs.mkdirSync(shots!, { recursive: true });
const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
let page: any = null;
const { check, report } = checker(async (name) => {
  if (page && !page.isClosed()) await page.screenshot({ path: `${shots}/applock-FAIL-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 50)}.png` });
});

await resetEmulators();
const me = await person("Lata");
const browser = await pw.chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext(deviceOpts("chromium", 390));
page = await ctx.newPage();
await login(page, me);

// Virtual fingerprint device holding one credential for this site; the app's stored id points at it.
const cdp = await ctx.newCDPSession(page);
await cdp.send("WebAuthn.enable");
const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
});
const credId = randomBytes(16);
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
await cdp.send("WebAuthn.addCredential", {
  authenticatorId,
  credential: {
    credentialId: credId.toString("base64"),
    isResidentCredential: false,
    rpId: "localhost",
    privateKey: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
    signCount: 0,
  },
});
const credB64url = credId.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
await page.evaluate((id: string) => {
  localStorage.setItem("appLock_biometric_enabled", "true");
  localStorage.setItem("appLock_biometric_cred_id", id);
}, credB64url);

/** Fakes the app going to the background (hidden) or coming back (visible). */
const setHidden = (hidden: boolean) =>
  page.evaluate((h: boolean) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
const locked = () => page.getByText("App Locked").isVisible();
const unlocked = () => page.getByText("App Locked").waitFor({ state: "detached", timeout: 8000 });

await check("App Lock on: opens locked, the fingerprint unlocks it", async () => {
  await page.goto(`${APP}/add-expense`);
  await page.getByText("App Locked").waitFor({ timeout: 10000 });
  await unlocked();
  await page.getByText("Scan bill").waitFor({ timeout: 10000 });
});
await check("Scan bill → Take photo → away and back: not locked, the scan sheet is still there", async () => {
  // Remember if the lock screen shows even for a moment (the virtual fingerprint would unlock it at once).
  await page.evaluate(() => {
    (window as any).__everLocked = false;
    new MutationObserver(() => {
      if (document.body.innerText.includes("App Locked")) (window as any).__everLocked = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByText("Scan bill").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Take photo").click()]);
  await setHidden(true); // the camera app is in front now
  await page.waitForTimeout(600);
  await setHidden(false); // photo taken, back in the app
  await page.waitForTimeout(800);
  must(!(await locked()) && !(await page.evaluate(() => (window as any).__everLocked)), "app locked after the camera trip");
  must(await page.getByText("Amount, date and category are read from the photo.").isVisible(), "scan sheet gone");
  await page.screenshot({ path: `${shots}/applock-after-camera-390.png` });
  void chooser;
});
await check("Background without a picker tap: locks, and the fingerprint prompt unlocks on return", async () => {
  await page.goto(`${APP}/expenses`);
  await page.waitForTimeout(800);
  await setHidden(true);
  await page.waitForTimeout(400);
  must(await locked(), "did not lock when sent to the background");
  await page.waitForTimeout(1200); // no prompt may run while hidden: nothing unlocks it
  must(await locked(), "unlocked while still in the background (prompt ran hidden)");
  await setHidden(false);
  await unlocked();
});
await check("A picker tap more than 15 s before leaving does not count as a trip", async () => {
  await page.goto(`${APP}/add-expense`);
  await page.getByText("Scan bill").waitFor({ timeout: 10000 });
  await page.evaluate(() => {
    const realNow = Date.now;
    (window as any).__realNow = realNow;
  });
  await page.getByText("Scan bill").click();
  await Promise.all([page.waitForEvent("filechooser"), page.getByText("Take photo").click()]);
  await page.evaluate(() => {
    const base = (window as any).__realNow();
    Date.now = () => base + 20_000;
  });
  await setHidden(true);
  await page.waitForTimeout(300);
  must(await locked(), "an old picker tap still skipped the lock");
  await page.evaluate(() => {
    Date.now = (window as any).__realNow;
  });
  await setHidden(false);
  await unlocked();
});

await browser.close();
report();
process.exit(0);
