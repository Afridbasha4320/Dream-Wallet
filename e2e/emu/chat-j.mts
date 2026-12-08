/**
 * QA only: Chat J (2026-12-08) in the real app against the local emulators with the repo's firestore.rules:
 *  1. Long press on an expense (History, Budget): menu with Edit / Delete; Delete asks, then removes it.
 *  2. Group owner changes the group photo + name (Group info); a member sees it and gets no edit button.
 *  3. Settings > Delete Account: the dialog tells the truth and the real server routine erases everything.
 * Needs: see helpers.mts. /api/family-push is answered by the real handler (api-under-test.mts).
 * Run: node --experimental-transform-types e2e/emu/chat-j.mts <playwright index.mjs> <screenshot dir> [webkit|chromium]
 */
import fs from "node:fs";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { APP, AUTH, FS, PROJECT, checker, deviceOpts, loadPlaywright, login, person, resetEmulators, today } from "./helpers.mts";
import { loadFamilyPush } from "./api-under-test.mts";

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
const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const { POST, realFetch, cleanup } = await loadFamilyPush();

await resetEmulators();
const me = await person("Ivy");
const mate = await person("Jai");
const month = today().slice(0, 7);
const browser = await pw[engine].launch(engine === "chromium" ? { channel: "chrome", headless: true } : { headless: true });
const errors: string[] = [];
async function open(who: { email: string; password: string }, width = 390, dark = false) {
  const ctx = await browser.newContext(deviceOpts(engine, width, dark));
  if (dark) await ctx.addInitScript(() => localStorage.setItem("expense-harmony-theme", "dark"));
  const page = await ctx.newPage();
  lastPage = page;
  page.on("pageerror", (e: any) => {
    if (!/Fetch API cannot load .*8181/.test(String(e))) errors.push(`pageerror: ${String(e).slice(0, 200)}`); // WebKit: emulator listen channel cut at close
  });
  page.on("console", (m: any) => {
    // WebKit on Windows drops the emulator's listen channel now and then ("Could not reach Cloud Firestore backend").
    if (m.type() === "error" && !/Failed to load resource|permission|PERMISSION_DENIED|ERR_|net::|Could not reach Cloud Firestore backend/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`);
  });
  // The serverless API is not part of vite: answer it with the real handler.
  await page.route("**/api/family-push", async (route: any) => {
    const req = route.request();
    const res = await POST(new Request("http://x/api/family-push", { method: "POST", headers: { authorization: req.headers()["authorization"] ?? "", "content-type": "application/json" }, body: req.postData() ?? "{}" }));
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  // Cloudinary upload: answer with an image the dev server serves.
  await page.route("https://api.cloudinary.com/**", (route: any) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ secure_url: `${APP}/logo.png`, public_id: "qa/logo" }) }),
  );
  await login(page, who);
  return page;
}
const S = async (page: any, name: string) => (await page.waitForTimeout(700), page.screenshot({ path: `${shots}/${engine}-${name}.png` }));
const longPress = async (page: any, loc: any) => {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await loc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(750);
  await page.mouse.up();
};
const expense = (title: string, extra: Record<string, unknown> = {}) =>
  addDoc(collection(me.db, "expenses"), { userId: me.uid, title, amount: 240, category: "Food", date: today(), paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra });
const exists = async (id: string) => (await getDoc(doc(me.db, "expenses", id))).exists();

const e1 = await expense("Tea stall");
const e2 = await expense("Bus pass");
const b1 = await expense("Rice bag", { isBudgetExpense: true });

/* ----------------------------------------------------------- 1. long press on History */
const page = await open(me);
await check("History: long press opens Edit / Delete; a short tap still opens the expense", async () => {
  await page.goto(`${APP}/expenses`);
  const row = page.getByText("Paid to Tea stall", { exact: true });
  await row.waitFor({ timeout: 15000 });
  await longPress(page, row);
  await page.getByRole("button", { name: "Delete" }).waitFor({ timeout: 4000 });
  must(await page.getByRole("button", { name: "Edit" }).isVisible(), "no Edit");
  must(page.url().endsWith("/expenses"), "long press navigated: " + page.url());
  await S(page, "history-longpress-menu-390");
  await page.getByRole("button", { name: "Edit" }).click();
  await page.waitForURL((u: URL) => u.pathname === `/edit-expense/${e1.id}`, { timeout: 8000 });
  await page.goto(`${APP}/expenses`);
  await page.getByText("Paid to Bus pass", { exact: true }).click();
  await page.waitForURL((u: URL) => u.pathname === `/expense/${e2.id}`, { timeout: 8000 });
});
await check("History: Delete asks first, then the expense is gone from the list and the database", async () => {
  await page.goto(`${APP}/expenses`);
  const row = page.getByText("Paid to Tea stall", { exact: true });
  await row.waitFor({ timeout: 15000 });
  await longPress(page, row);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByText("Delete this expense?").waitFor({ timeout: 4000 });
  await S(page, "history-delete-confirm-390");
  must(await exists(e1.id), "deleted before confirming");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await page.getByText("Paid to Tea stall", { exact: true }).waitFor({ state: "detached", timeout: 8000 });
  must(!(await exists(e1.id)), "still in Firestore");
  must(await exists(e2.id), "the other expense went too");
});
await check("Budget page: long press Delete removes a budget expense", async () => {
  await page.goto(`${APP}/budget`);
  const row = page.getByText("Paid to Rice bag", { exact: true });
  await row.waitFor({ timeout: 15000 });
  await longPress(page, row);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  // Windows WebKit sometimes loses the emulator connection late in a long run ("rewinding of the data
  // stream failed"); this step then hangs on "Deleting…". Alone it passes in WebKit too.
  await row.waitFor({ state: "detached", timeout: 15000 });
  must(!(await exists(b1.id)), "budget expense still in Firestore");
});

/* ----------------------------------------------------------- 2. group photo + name */
const admin = (p: string, fields: Record<string, any>) =>
  realFetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${p}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: "Bearer owner" },
    body: JSON.stringify({ fields }),
  });
const S_ = (v: string) => ({ stringValue: v });
const arr = (...v: string[]) => ({ arrayValue: { values: v.map(S_) } });
const ts = { timestampValue: new Date(Date.now() - 86_400_000).toISOString() };
await admin("families/G", { familyName: S_("Ivy Home"), ownerId: S_(me.uid), memberIds: arr(me.uid, mate.uid), pendingMemberIds: arr() });
await admin(`families/G/members/${me.uid}`, { userId: S_(me.uid), role: S_("owner"), status: S_("active"), joinedAt: ts });
await admin(`families/G/members/${mate.uid}`, { userId: S_(mate.uid), role: S_("member"), status: S_("active"), joinedAt: ts });

await check("Group info: owner changes the photo and the name; saved for everyone", async () => {
  await page.goto(`${APP}/family-budget/G`);
  await page.getByText("Ivy Home").first().click();
  await page.getByRole("button", { name: "Edit group" }).click();
  await page.getByText("Everyone in the group sees the new photo and name.").waitFor({ timeout: 5000 });
  await S(page, "group-edit-dialog-390");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add photo" }).click()]);
  await chooser.setFiles("public/logo.png");
  const crop = page.getByRole("dialog", { name: "Adjust Picture" });
  await crop.waitFor({ timeout: 8000 });
  await crop.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Remove photo" }).waitFor({ timeout: 10000 });
  await page.getByLabel("Group name").fill("Ivy & Jai Home");
  await S(page, "group-edit-filled-390");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Group updated").waitFor({ timeout: 8000 });
  const fam = (await getDoc(doc(me.db, "families", "G"))).data()!;
  must(fam.familyName === "Ivy & Jai Home", `name ${fam.familyName}`);
  must(String(fam.photoUrl).endsWith("/logo.png"), `photo ${fam.photoUrl}`);
  await page.getByRole("heading", { name: "Ivy & Jai Home" }).waitFor({ timeout: 5000 });
  await S(page, "group-info-after-390");
});
await check("Groups list shows the new photo", async () => {
  await page.goto(`${APP}/family-budget`);
  await page.getByText("Ivy & Jai Home").waitFor({ timeout: 10000 });
  must((await page.locator('img[src$="/logo.png"].rounded-full').count()) >= 1, "no photo in list");
  await S(page, "groups-list-photo-390");
});
await check("Member sees the new name + photo and has no edit button", async () => {
  const m = await open(mate);
  await m.goto(`${APP}/family-budget/G`);
  await m.getByText("Ivy & Jai Home").first().click();
  await m.getByRole("heading", { name: "Ivy & Jai Home" }).waitFor({ timeout: 8000 });
  must((await m.getByRole("button", { name: "Edit group" }).count()) === 0, "member has an edit button");
  must((await m.locator('img[src$="/logo.png"]').count()) >= 1, "member does not see the photo");
  await m.context().close();
});
await check("Owner can remove the photo again", async () => {
  await page.goto(`${APP}/family-budget/G`);
  await page.getByText("Ivy & Jai Home").first().click();
  await page.getByRole("button", { name: "Edit group" }).click();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Group updated").waitFor({ timeout: 8000 });
  must(!("photoUrl" in (await getDoc(doc(me.db, "families", "G"))).data()!), "photoUrl not removed");
});

/* ----------------------------------------------------------- 3. delete account */
for (const [w, dark] of [[390, false], [390, true], [1440, false], [1440, true]] as const) {
  await check(`Delete Account dialog (${w}${dark ? " dark" : ""})`, async () => {
    const p = await open(me, w, dark);
    await p.goto(`${APP}/settings?view=account`);
    await p.getByText("Delete Account").first().click();
    await p.getByText("Groups you created are deleted for all their members.").waitFor({ timeout: 5000 });
    must(!(await p.getByText("associated financial data").count()), "old wording");
    await S(p, `delete-account-dialog-${w}${dark ? "-dark" : ""}`);
    await p.context().close();
  });
}
await check("Delete everything: data, group and sign-in gone, back on the login page", async () => {
  await page.goto(`${APP}/settings?view=account`);
  await page.getByText("Delete Account").first().click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.waitForURL((u: URL) => u.pathname.startsWith("/login"), { timeout: 20000 });
  must(!(await getDoc(doc(mate.db, "families", "G")).then((d) => d.exists()).catch(() => false)), "group still there");
  const left = await getDocs(query(collection(mate.db, "users"), where("uid", "==", me.uid)));
  must(left.empty, "profile still there");
  const lookup = (await (await realFetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: [me.uid] }),
  })).json()) as any;
  must(!(lookup.users ?? []).length, "sign-in still there");
  const note = await getDoc(doc(mate.db, "users", mate.uid, "notifications", `deleted-G-${mate.uid}`));
  must(note.exists(), "member got no note");
});

await check("no page errors", async () => {
  must(errors.length === 0, errors.slice(0, 5).join("\n"));
});
await browser.close();
cleanup();
report();
process.exit(0);
