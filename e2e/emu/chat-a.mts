/**
 * QA only: Chat A (2026-12-07) flows in the real app against the local emulators with the repo's
 * firestore.rules: one group link used by several people (open + paste), a NEW email user who opens
 * the link signed out -> signs up -> verifies -> comes back to /join and joins, an existing user who
 * logs in from the link, group info totals, theme cards, logout confirm, budget expense on another date.
 * Needs: see helpers.mts.
 * Run: node --experimental-transform-types e2e/emu/chat-a.mts <playwright index.mjs> <screenshot dir> [webkit|chromium]
 */
import fs from "node:fs";
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { APP, checker, deviceOpts, loadPlaywright, fillLogin, login, passInstallGate, person, resetEmulators, today, verifyEmailLink, waitVerificationEmail, type Person } from "./helpers.mts";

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

await resetEmulators();
const owner = await person("Owner");
const joiners = [await person("Erin"), await person("Fiona"), await person("Gopi")];
const famRef = await addDoc(collection(owner.db, "families"), { familyName: "QA Home", ownerId: owner.uid, memberIds: [owner.uid], pendingMemberIds: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const fid = famRef.id;
await setDoc(doc(owner.db, `families/${fid}/members`, owner.uid), { userId: owner.uid, role: "owner", status: "active", joinedAt: serverTimestamp() });
const code = "QaLinkCode234";
await setDoc(doc(owner.db, "familyInviteLinks", code), { familyId: fid, familyName: "QA Home", createdBy: owner.uid, createdByName: "Owner", active: true, createdAt: serverTimestamp() });
await updateDoc(famRef, { inviteCode: code, updatedAt: serverTimestamp() });

const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
const errors: string[] = [];
async function newPage(label: string, width = 390) {
  const ctx = await browser.newContext(deviceOpts(engine, width));
  const page = await ctx.newPage();
  lastPage = page;
  page.on("console", (m: any) => { if (/permission|denied|insufficient/i.test(m.text())) errors.push(`${label}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e: any) => errors.push(`${label} pageerror: ${String(e).slice(0, 200)}`));
  return page;
}
async function openAs(p: Person, width = 390) {
  const page = await newPage(p.name, width);
  await login(page, p);
  return page;
}
const S = (page: any, name: string) => page.screenshot({ path: `${shots}/${engine}-${name}.png` });
const savedCode = (page: any) => page.evaluate(() => localStorage.getItem("dp-join-code"));
const isMember = async (uid: string) => ((await getDoc(doc(owner.db, "families", fid))).data()!.memberIds as string[]).includes(uid);

/* -------- one link, many people (Erin + Fiona open the URL, Gopi pastes it in Family > Invitations) */
for (const p of joiners) {
  await check(`${p.name} joins by the same link${p.name === "Gopi" ? " (pasted in the app)" : ""}`, async () => {
    const page = await openAs(p);
    if (p.name === "Gopi") {
      await page.goto(`${APP}/family-budget?invites=1`);
      await page.getByPlaceholder("Paste a group invite link").fill(`https://dream-pocket.vercel.app/join/${code}`);
      await S(page, "paste-link-390");
      await page.getByRole("button", { name: "Open", exact: true }).click();
    } else {
      await page.goto(`${APP}/join/${code}`);
    }
    await passInstallGate(page);
    await page.getByRole("button", { name: /Join QA Home/ }).click({ timeout: 15000 });
    await page.waitForURL((u: URL) => u.pathname.includes(fid), { timeout: 15000 });
    if (!(await isMember(p.uid))) throw new Error("not in memberIds");
    await addDoc(collection(p.db, `families/${fid}/expenses`), { familyId: fid, addedBy: p.uid, title: `${p.name} lunch`, amount: p.name === "Erin" ? 450 : 120, category: "Food", date: today(), paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    await page.context().close();
  });
}
await check("bad pasted link shows an error, no navigation", async () => {
  const page = await openAs(joiners[0]);
  await page.goto(`${APP}/family-budget?invites=1`);
  await page.getByPlaceholder("Paste a group invite link").fill("hello");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByText("That doesn't look like an invite link.").waitFor({ timeout: 5000 });
  await page.context().close();
});

/* -------- NEW email user: link (signed out) -> sign up -> verify -> back on /join -> join */
const newEmail = `hari${Date.now() % 100000}@qa.test`;
await check("new user: signed-out link keeps the code and offers Create account", async () => {
  const page = await newPage("Hari");
  (globalThis as any).hari = page;
  await page.goto(`${APP}/join/${code}`);
  await passInstallGate(page);
  await page.getByText("Create a free account or log in. You'll come back here to join.").waitFor({ timeout: 15000 });
  if ((await savedCode(page)) !== code) throw new Error("code not saved");
  await S(page, "newuser-1-join-signedout-390");
});
await check("new user: signs up, lands on verify, code still kept", async () => {
  const page = (globalThis as any).hari;
  await page.getByRole("link", { name: "Create account" }).click();
  await page.waitForURL((u: URL) => u.pathname.startsWith("/signup"), { timeout: 10000 });
  await page.locator('input[autocomplete="name"]').fill("Hari");
  await page.locator('input[autocomplete="email"]').fill(newEmail);
  await page.locator('input[autocomplete="new-password"]').nth(0).fill("Mango#River58");
  await page.locator('input[autocomplete="new-password"]').nth(1).fill("Mango#River58");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u: URL) => u.pathname.startsWith("/verify-email"), { timeout: 20000 });
  await waitVerificationEmail(newEmail);
  if ((await savedCode(page)) !== code) throw new Error("code lost after sign-up");
});
await check("new user (not verified yet): link says verify first, code kept", async () => {
  const page = (globalThis as any).hari;
  await page.goto(`${APP}/join/${code}`);
  await passInstallGate(page); // "Continue in the browser" is remembered for this tab
  await page.getByText("Verify your email first. You'll come back here to join.").waitFor({ timeout: 15000 });
  if ((await savedCode(page)) !== code) throw new Error("code lost");
  await S(page, "newuser-2-join-unverified-390");
  await page.getByRole("link", { name: "Verify email" }).click();
  await page.waitForURL((u: URL) => u.pathname.startsWith("/verify-email"), { timeout: 10000 });
});
await check("new user: verifies, taps I've Verified, comes back to /join and joins", async () => {
  const page = (globalThis as any).hari;
  await verifyEmailLink(newEmail);
  await page.getByRole("button", { name: /I've Verified My Email/ }).click();
  await page.waitForURL((u: URL) => u.pathname === `/join/${code}`, { timeout: 20000 });
  await S(page, "newuser-3-back-on-join-390");
  await page.getByRole("button", { name: /Join QA Home/ }).click({ timeout: 15000 });
  await page.waitForURL((u: URL) => u.pathname.includes(fid), { timeout: 15000 });
  const fam = (await getDoc(doc(owner.db, "families", fid))).data()!;
  if (fam.memberIds.length !== 5) throw new Error(`expected 5 members, got ${fam.memberIds.length}`);
  if ((await savedCode(page)) !== null) throw new Error("code not cleared after joining");
  await page.context().close();
});

/* -------- existing user: link signed out -> I already have an account -> login -> /join */
const ivy = await person("Ivy");
await check("existing user: link -> log in -> back on /join -> joins", async () => {
  const page = await newPage("Ivy");
  await page.goto(`${APP}/join/${code}`);
  await passInstallGate(page);
  await page.getByRole("link", { name: "I already have an account" }).click({ timeout: 15000 });
  await page.waitForURL((u: URL) => u.pathname.startsWith("/login"), { timeout: 10000 });
  await fillLogin(page, ivy);
  await page.waitForURL((u: URL) => u.pathname === `/join/${code}`, { timeout: 20000 });
  await page.waitForTimeout(1500); // the old bug moved on to "/" a moment later
  if (new URL(page.url()).pathname !== `/join/${code}`) throw new Error(`left /join for ${page.url()}`);
  if (await page.getByText("Continue in the browser").isVisible()) throw new Error("install steps shown again after login");
  await page.getByRole("button", { name: /Join QA Home/ }).click({ timeout: 15000 });
  await page.waitForURL((u: URL) => u.pathname.includes(fid), { timeout: 15000 });
  if (!(await isMember(ivy.uid))) throw new Error("Ivy not in memberIds");
  await page.context().close();
});

/* -------- owner screens */
const ownerPage = await openAs(owner);
await check("group info: every member with amount + total", async () => {
  await addDoc(collection(owner.db, `families/${fid}/expenses`), { familyId: fid, addedBy: owner.uid, title: "Rent", amount: 9000, category: "Food", date: today(), paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await ownerPage.goto(`${APP}/family-budget/${fid}`);
  await ownerPage.getByText("QA Home").first().click({ timeout: 15000 });
  await ownerPage.getByText("Total", { exact: true }).waitFor({ timeout: 10000 });
  for (const n of ["Erin", "Fiona", "Gopi", "Hari", "Ivy", "You"]) await ownerPage.getByText(n, { exact: true }).last().waitFor({ timeout: 5000 });
  await ownerPage.getByText("₹9,690").last().waitFor({ timeout: 5000 });
  await ownerPage.getByText("Total", { exact: true }).scrollIntoViewIfNeeded();
  await S(ownerPage, "group-info-390");
});
await check("settings: Dark card switches to dark, Light card back", async () => {
  await ownerPage.goto(`${APP}/settings?view=appearance`);
  await ownerPage.getByRole("button", { name: "Dark", exact: true }).click({ timeout: 10000 });
  await ownerPage.waitForTimeout(600);
  if (!(await ownerPage.evaluate(() => document.documentElement.classList.contains("dark")))) throw new Error("not dark");
  await ownerPage.getByRole("button", { name: "Light", exact: true }).click();
  await ownerPage.waitForTimeout(600);
  if (await ownerPage.evaluate(() => document.documentElement.classList.contains("dark"))) throw new Error("still dark");
});
await check("logout asks first; Cancel keeps you signed in", async () => {
  await ownerPage.goto(`${APP}/settings?view=account`);
  await ownerPage.getByText("Sign Out").click({ timeout: 10000 });
  await ownerPage.getByText("Log out?").waitFor({ timeout: 5000 });
  await ownerPage.getByRole("button", { name: "Cancel" }).click();
  await ownerPage.waitForTimeout(800);
  if (ownerPage.url().includes("/login")) throw new Error("logged out on cancel");
});
await check("budget expense with last month's date: hint, saved, budget opens that month", async () => {
  const cur = new Date(); const ym = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}`;
  await ownerPage.goto(`${APP}/add-expense?source=budget&isBudget=true&month=${ym}`);
  await ownerPage.locator('input[name="amount"]').first().waitFor({ timeout: 15000 });
  await ownerPage.locator('input[name="amount"]').first().fill("700");
  await ownerPage.locator('input[name="title"]').fill("Leftover groceries");
  await ownerPage.getByRole("button", { name: "Date", exact: true }).first().click();
  await ownerPage.getByRole("button", { name: /go to the previous/i }).first().click();
  await ownerPage.getByRole("gridcell", { name: "20" }).first().click().catch(async () => { await ownerPage.getByRole("button", { name: /20/ }).first().click(); });
  await ownerPage.keyboard.press("Escape");
  await ownerPage.getByText(/Counts in the .* budget\./).waitFor({ timeout: 5000 });
  await ownerPage.locator('button[type="submit"]').last().click();
  await ownerPage.waitForURL((u: URL) => u.pathname === "/budget", { timeout: 15000 });
  if (!ownerPage.url().includes("month=")) throw new Error("budget did not open the saved month: " + ownerPage.url());
  await ownerPage.getByText("Leftover groceries").first().waitFor({ timeout: 10000 });
});
await check("logout confirm: Log out really signs out", async () => {
  await ownerPage.goto(`${APP}/settings?view=account`);
  await ownerPage.getByText("Sign Out").click({ timeout: 10000 });
  await ownerPage.getByRole("alertdialog").getByRole("button", { name: /Log out/ }).click({ timeout: 5000 });
  await ownerPage.waitForURL((u: URL) => u.pathname.startsWith("/login") || u.pathname === "/", { timeout: 10000 });
  await ownerPage.waitForTimeout(1500);
  if (!ownerPage.url().includes("/login") && !(await ownerPage.getByText(/Log in|Continue with Email/).first().isVisible().catch(() => false))) throw new Error("still signed in: " + ownerPage.url());
});

const fails = report();
errors.forEach((x) => console.log(" !", x));
await browser.close();
process.exit(fails ? 1 : 0);
