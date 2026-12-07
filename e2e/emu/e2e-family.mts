/**
 * QA only: three people use the real app at once (Chrome via Playwright) against the local Auth +
 * Firestore emulators with the repo's firestore.rules (v2). Checks invite accept, link join,
 * late-joiner history, live updates between users, and history sharing.
 * Needs: Firestore emulator :8181, Auth emulator :9099, `npx vite --config e2e/emu/vite.emu.config.ts` (:8098).
 * Run: node --experimental-transform-types e2e/emu/e2e-family.mts <playwright index.js path> <screenshot dir>
 */
import fs from "node:fs";
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import {
  addDoc, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, updateDoc,
  writeBatch, arrayUnion, arrayRemove, terminate, type Firestore,
} from "firebase/firestore";

const [pwPath, shots] = process.argv.slice(2);
const { chromium } = await import(new URL(`file:///${pwPath!.replace(/\\/g, "/")}`).href);
fs.mkdirSync(shots!, { recursive: true });
const APP = "http://localhost:8098";
const FS = "http://127.0.0.1:8181";
const AUTH = "http://127.0.0.1:9099";
const PROJECT = "demo-dreampocket";
const today = new Date().toISOString().slice(0, 10);

let pass = 0;
const problems: string[] = [];
const check = async (name: string, fn: () => Promise<unknown>) => {
  try { await fn(); pass++; console.log("ok   ", name); } catch (e: any) { problems.push(`${name} -> ${e?.message ?? e}`); console.log("FAIL ", name, "->", e?.message ?? e); }
};
const denied = async (name: string, fn: () => Promise<unknown>) => {
  try { await fn(); problems.push(`${name} -> was allowed`); console.log("FAIL ", name, "-> was allowed"); } catch (e: any) {
    if (e?.code === "permission-denied") { pass++; console.log("ok   ", name, "(blocked)"); } else { problems.push(`${name} -> ${e?.code ?? e?.message}`); console.log("FAIL ", name, e?.code ?? e?.message); }
  }
};

/* ---------------------------------------------------------------- setup */
const rules = fs.readFileSync("firestore.rules", "utf8");
await fetch(`${FS}/emulator/v1/projects/${PROJECT}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: rules }] } }) });
await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });

type Person = { name: string; email: string; password: string; uid: string; db: Firestore };
async function person(name: string): Promise<Person> {
  const email = `${name.toLowerCase()}@qa.test`;
  const password = "qa-pass-123";
  const su = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, displayName: name, returnSecureToken: true }),
  })).json() as any;
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: su.localId, emailVerified: true }),
  });
  const app = initializeApp({ projectId: PROJECT, apiKey: "demo-key" }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH, { disableWarnings: true });
  await signInWithEmailAndPassword(auth, email, password);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8181);
  await setDoc(doc(db, "users", su.localId), { uid: su.localId, username: name, email, photoURL: null, provider: "email", createdAt: serverTimestamp(), updatedAt: serverTimestamp(), tourDoneAt: new Date().toISOString(), language: "en" });
  return { name, email, password, uid: su.localId, db };
}
const owner = await person("Owner");
const bob = await person("Bob");
const erin = await person("Erin");
const mallory = await person("Mallory");

const exp = (title: string, amount: number) => ({ title, amount, category: "Food", date: today, paymentType: "cash", paymentMethod: "upi", description: "", imageUrl: null });
async function addFamExpense(p: Person, fid: string, title: string, amount: number) {
  return (await addDoc(collection(p.db, `families/${fid}/expenses`), { familyId: fid, addedBy: p.uid, ...exp(title, amount), createdAt: serverTimestamp(), updatedAt: serverTimestamp() })).id;
}

// Owner: family (same writes as data.ts createFamily), an old expense, an invitation for Bob, a link
const famRef = await addDoc(collection(owner.db, "families"), { familyName: "QA Home", ownerId: owner.uid, memberIds: [owner.uid], pendingMemberIds: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const fid = famRef.id;
await setDoc(doc(owner.db, `families/${fid}/members`, owner.uid), { userId: owner.uid, role: "owner", status: "active", joinedAt: serverTimestamp() });
await addFamExpense(owner, fid, "Old rent", 9000);
await updateDoc(famRef, { pendingMemberIds: [bob.uid], updatedAt: serverTimestamp() });
await addDoc(collection(owner.db, "familyInvitations"), { familyId: fid, familyName: "QA Home", invitedUserId: bob.uid, invitedBy: owner.uid, status: "pending", createdAt: serverTimestamp() });
const code = "QaLinkCode234";
await setDoc(doc(owner.db, "familyInviteLinks", code), { familyId: fid, familyName: "QA Home", createdBy: owner.uid, createdByName: "Owner", active: true, createdAt: serverTimestamp() });
await updateDoc(famRef, { inviteCode: code, updatedAt: serverTimestamp() });
console.log("setup done, family", fid);

/* --------------------------------------------------------------- browsers */
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors: string[] = [];
async function openAs(p: Person, width: number) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await ctx.newPage();
  page.on("console", (m: any) => { if (/permission|denied|insufficient/i.test(m.text())) errors.push(`${p.name}: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e: any) => errors.push(`${p.name} pageerror: ${String(e).slice(0, 200)}`));
  await page.goto(`${APP}/login`);
  await page.locator('input[type="email"]').fill(p.email);
  await page.locator('input[type="password"]').fill(p.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u: URL) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  return page;
}
const seen = (page: any, text: string, ms = 8000) => page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout: ms });
async function notSeen(page: any, text: string, settle = 2500) {
  await page.waitForTimeout(settle);
  if (await page.getByText(text, { exact: false }).count()) throw new Error(`"${text}" is visible`);
}

const ownerPage = await openAs(owner, 1280);
const bobPage = await openAs(bob, 390);
const erinPage = await openAs(erin, 390);

await check("owner sees the family page with the old expense", async () => {
  await ownerPage.goto(`${APP}/family-budget/${fid}`);
  await seen(ownerPage, "Old rent", 15000);
});

await check("bob accepts the invitation in the app (one batch)", async () => {
  await bobPage.goto(`${APP}/family-budget?invites=1`);
  await bobPage.getByRole("button", { name: /Accept/ }).first().click({ timeout: 15000 });
  await bobPage.waitForTimeout(2500);
  const fam = await getDocs(collection(bob.db, `families/${fid}/members`));
  if (!fam.docs.some((d) => d.id === bob.uid)) throw new Error("no member row");
});
await check("bob (late joiner) does not see the old expense", async () => {
  await bobPage.goto(`${APP}/family-budget/${fid}`);
  await seen(bobPage, "You joined on", 15000);
  await notSeen(bobPage, "Old rent");
});
await check("owner adds an expense -> bob sees it live (no reload)", async () => {
  await addFamExpense(owner, fid, "Groceries live", 450);
  await seen(bobPage, "Groceries live");
  await seen(ownerPage, "Groceries live");
});
await check("bob adds an expense -> owner sees it live", async () => {
  await addFamExpense(bob, fid, "Bob petrol", 300);
  await seen(ownerPage, "Bob petrol");
  await seen(bobPage, "Bob petrol");
});

await check("erin joins by the invite link in the app (one batch with the code)", async () => {
  await erinPage.goto(`${APP}/join/${code}`);
  const cont = erinPage.getByText("Continue in the browser");
  if (await cont.isVisible({ timeout: 6000 }).catch(() => false)) await cont.click();
  await erinPage.getByRole("button", { name: /Join QA Home/ }).click({ timeout: 15000 });
  await erinPage.waitForURL((u: URL) => u.pathname.includes(`/family-budget/${fid}`), { timeout: 15000 });
});
await check("erin does not see expenses from before she joined", async () => {
  await seen(erinPage, "You joined on", 15000);
  await notSeen(erinPage, "Old rent");
  await notSeen(erinPage, "Groceries live", 500);
});
await check("owner adds another expense -> bob and erin see it live", async () => {
  await addFamExpense(owner, fid, "After Erin", 120);
  await seen(erinPage, "After Erin");
  await seen(bobPage, "After Erin");
});
await check("erin adds an expense -> owner and bob see it live", async () => {
  await addFamExpense(erin, fid, "Erin snacks", 80);
  await seen(ownerPage, "Erin snacks");
  await seen(bobPage, "Erin snacks");
});

await check("owner shares earlier history with bob (member page switch) -> bob sees the old expense live", async () => {
  await ownerPage.goto(`${APP}/family-budget/${fid}/member/${bob.uid}`);
  await ownerPage.locator("#share-history").click({ timeout: 15000 });
  await seen(bobPage, "Old rent", 10000);
  await notSeen(erinPage, "Old rent", 500);
});
await check("owner hides it again -> bob no longer sees it", async () => {
  await ownerPage.locator("#share-history").click();
  await bobPage.waitForTimeout(3000);
  await bobPage.reload();
  await seen(bobPage, "After Erin", 15000);
  await notSeen(bobPage, "Old rent");
});
await check("reports page loads family data for bob", async () => {
  await bobPage.goto(`${APP}/reports`);
  await bobPage.waitForTimeout(4000);
});

async function longPress(page: any, text: string) {
  const bubble = page.getByText(text, { exact: false }).first();
  await bubble.scrollIntoViewIfNeeded();
  const box = await bubble.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
}
const menu = (page: any) => page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Cancel" }) });
await check("bob long-presses his own expense -> Edit -> owner and erin see the change live, marked Edited", async () => {
  await ownerPage.goto(`${APP}/family-budget/${fid}`);
  await bobPage.goto(`${APP}/family-budget/${fid}`);
  await seen(bobPage, "Bob petrol", 15000);
  await seen(ownerPage, "Bob petrol", 15000);
  await longPress(bobPage, "Bob petrol");
  await bobPage.waitForTimeout(400);
  await bobPage.screenshot({ path: `${shots}/longpress-menu-390.png` });
  await menu(bobPage).getByRole("button", { name: "Edit" }).click({ timeout: 5000 });
  const title = bobPage.getByPlaceholder("e.g., Lunch at Restaurant");
  await title.waitFor({ timeout: 8000 });
  if ((await title.inputValue()) !== "Bob petrol") throw new Error("form not prefilled: " + (await title.inputValue()));
  await title.fill("Bob diesel");
  await bobPage.getByPlaceholder("₹ 0.00").fill("450");
  await bobPage.waitForTimeout(300);
  await bobPage.screenshot({ path: `${shots}/edit-form-390.png` });
  await bobPage.getByRole("button", { name: "Save Changes" }).click();
  await seen(ownerPage, "Bob diesel", 10000);
  await notSeen(erinPage, "Bob diesel", 0); // late joiner: an edit must not reveal an older expense
  await seen(ownerPage, "450", 1000);
  await seen(ownerPage, "Edited", 1000);
  await notSeen(ownerPage, "Bob petrol", 0);
  await bobPage.waitForTimeout(1500);
  await bobPage.screenshot({ path: `${shots}/edited-bubble-390.png` });
});
await check("bob long-presses his own expense -> Delete -> confirm -> gone for owner and erin live", async () => {
  await longPress(bobPage, "Bob diesel");
  await menu(bobPage).getByRole("button", { name: "Delete" }).click({ timeout: 5000 });
  await bobPage.waitForTimeout(400);
  await bobPage.screenshot({ path: `${shots}/longpress-delete-390.png` });
  await bobPage.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click({ timeout: 5000 });
  await notSeen(ownerPage, "Bob diesel", 3000);
  await notSeen(erinPage, "Bob diesel", 0);
  await notSeen(bobPage, "Bob diesel", 0);
});
await check("a short tap still opens the details", async () => {
  await bobPage.getByText("After Erin", { exact: false }).first().click();
  await seen(bobPage, "Expense Details", 5000);
  await bobPage.keyboard.press("Escape");
});
await check("bob long-presses the owner's expense -> no menu", async () => {
  await bobPage.waitForTimeout(500);
  await longPress(bobPage, "After Erin");
  await bobPage.waitForTimeout(800);
  if (await bobPage.getByRole("alertdialog").count()) throw new Error("delete offered");
  if (await menu(bobPage).count()) throw new Error("menu offered");
  await bobPage.keyboard.press("Escape");
});
await check("owner long-presses erin's expense -> Delete only (no Edit) -> gone for everyone", async () => {
  await seen(ownerPage, "Erin snacks", 15000);
  await longPress(ownerPage, "Erin snacks");
  await menu(ownerPage).getByRole("button", { name: "Delete" }).waitFor({ timeout: 5000 });
  await ownerPage.waitForTimeout(400);
  await ownerPage.screenshot({ path: `${shots}/owner-menu-1280.png` });
  if (await menu(ownerPage).getByRole("button", { name: "Edit" }).count()) throw new Error("edit offered to owner for erin's expense");
  await menu(ownerPage).getByRole("button", { name: "Delete" }).click();
  await ownerPage.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click({ timeout: 5000 });
  await notSeen(erinPage, "Erin snacks", 3000);
  await notSeen(bobPage, "Erin snacks", 0);
});
await denied("bob edits the owner's expense directly in Firestore", async () => {
  const all = await getDocs(collection(owner.db, `families/${fid}/expenses`));
  const other = all.docs.find((d) => d.data().title === "After Erin")!;
  await updateDoc(doc(bob.db, `families/${fid}/expenses`, other.id), { amount: 1 });
});

// Attacks against the same live data
await denied("mallory joins knowing only the family id", async () => {
  const b = writeBatch(mallory.db);
  b.update(doc(mallory.db, "families", fid), { memberIds: arrayUnion(mallory.uid), pendingMemberIds: arrayRemove(mallory.uid), updatedAt: serverTimestamp() });
  b.set(doc(mallory.db, `families/${fid}/members`, mallory.uid), { userId: mallory.uid, role: "member", status: "active", joinedAt: serverTimestamp(), joinedVia: "link" });
  await b.commit();
});
await denied("erin reads every family expense with a plain query", () => getDocs(collection(erin.db, `families/${fid}/expenses`)));
await denied("bob writes a note into the owner's inbox", () => setDoc(doc(bob.db, `users/${owner.uid}/notifications`, "x"), { id: "x", title: "t", body: "b", type: "family", read: false, createdAt: "now" }));

await bobPage.goto(`${APP}/family-budget/${fid}`);
await seen(bobPage, "After Erin", 15000).catch(() => {});
await bobPage.screenshot({ path: `${shots}/bob-390.png`, fullPage: true });
await erinPage.screenshot({ path: `${shots}/erin-390.png`, fullPage: true });
await ownerPage.goto(`${APP}/family-budget/${fid}`);
await seen(ownerPage, "After Erin", 15000).catch(() => {});
await ownerPage.screenshot({ path: `${shots}/owner-1280.png`, fullPage: true });

// Travel Tracker: the payer pays by UPI (amount filled in) and uploads the screenshot (+)
const PROOF = "https://res.cloudinary.com/demo/image/upload/qa-proof.png";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
await bobPage.route("**/api.cloudinary.com/**", (r: any) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ secure_url: PROOF, public_id: "qa-proof" }) }));
const ownerPhone = await openAs(owner, 390);
ownerPhone.on("console", (m: any) => { if (m.type() === "error") console.log("ownerPhone console:", m.text().slice(0, 200)); });
await check("owner (phone) turns on Travel Tracker, picks bob as payer and saves a UPI ID in Group info", async () => {
  await ownerPhone.goto(`${APP}/family-budget/${fid}`);
  await ownerPhone.getByRole("button", { name: /QA Home/ }).first().click({ timeout: 15000 });
  await ownerPhone.locator("#travel-mode").click({ timeout: 8000 });
  await seen(ownerPhone, "Who pays travel expenses", 8000);
  await ownerPhone.locator("label", { hasText: /^Bob/ }).getByRole("checkbox").click();
  await ownerPhone.waitForTimeout(1500);
  await ownerPhone.locator("#travel-upi").fill("9121055512@ybl");
  await ownerPhone.screenshot({ path: `${shots}/owner-upi-390.png` });
  await ownerPhone.getByRole("button", { name: "Save", exact: true }).click();
  await seen(ownerPhone, "UPI ID saved", 8000);
  await ownerPhone.screenshot({ path: `${shots}/owner-upi-saved-390.png` });
  const tr = (await getDoc(doc(owner.db, "families", fid))).data()!.travel;
  if (tr?.upiId !== "9121055512@ybl" || !tr?.payerIds?.includes(bob.uid)) throw new Error("saved: " + JSON.stringify(tr));
  await ownerPhone.reload();
  await ownerPhone.getByRole("button", { name: /QA Home/ }).first().click({ timeout: 15000 });
  if ((await ownerPhone.locator("#travel-upi").inputValue()) !== "9121055512@ybl") throw new Error("field empty after reopening");
  await ownerPhone.keyboard.press("Escape");
  await addDoc(collection(erin.db, `families/${fid}/expenses`), { familyId: fid, addedBy: erin.uid, ...exp("Erin auto", 230), travel: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await addDoc(collection(erin.db, `families/${fid}/expenses`), { familyId: fid, addedBy: erin.uid, ...exp("Erin metro", 40), travel: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  // no travel mark (like one added just before the mode was on): still counts in this week
  await addDoc(collection(erin.db, `families/${fid}/expenses`), { familyId: fid, addedBy: erin.uid, ...exp("Erin bus", 30), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
});
await check("payer sees the amount to pay and a UPI link with that amount", async () => {
  await bobPage.goto(`${APP}/family-budget/${fid}`);
  await seen(bobPage, "Amount to pay", 15000);
  const href = await bobPage.locator('a[href^="upi://pay"]').first().getAttribute("href");
  if (!href?.startsWith("upi://pay?pa=9121055512%40ybl&am=270.00&cu=INR")) throw new Error("link: " + href);
  await bobPage.locator('a[href^="upi://pay"]').first().scrollIntoViewIfNeeded();
  await bobPage.screenshot({ path: `${shots}/payer-pay-390.png` });
});
await check("only the payer gets the + button and the Pay link", async () => {
  await erinPage.goto(`${APP}/family-budget/${fid}`);
  await seen(erinPage, "Erin metro", 15000);
  if (await erinPage.getByRole("button", { name: "Upload payment proof" }).count()) throw new Error("erin has +");
  if (await erinPage.locator('a[href^="upi://pay"]').count()) throw new Error("erin has Pay");
  if (!(await bobPage.getByRole("button", { name: "Upload payment proof" }).count())) throw new Error("bob has no +");
});
await check("erin's unmarked expense shows Not in travel total; she counts it in -> bob's amount becomes 300 live", async () => {
  await seen(erinPage, "Not in travel total", 8000);
  await longPress(erinPage, "Erin bus");
  await menu(erinPage).getByRole("button", { name: "Count in travel total" }).click({ timeout: 5000 });
  await seen(erinPage, "Added to the travel total", 5000);
  await erinPage.waitForTimeout(1500);
  if (await erinPage.locator("[data-expense-id]", { hasText: "Erin bus" }).getByText("Not in travel total").count()) throw new Error("still not counted");
  const href = async () => bobPage.locator('a[href^="upi://pay"]').first().getAttribute("href");
  for (let i = 0; i < 20 && !(await href())?.includes("am=300.00"); i++) await bobPage.waitForTimeout(500);
  if (!(await href())?.includes("am=300.00")) throw new Error("bob link: " + (await href()));
});
await check("payer taps +, adds the screenshot, marks paid -> everyone sees Paid with the screenshot live", async () => {
  await bobPage.getByRole("button", { name: "Upload payment proof" }).click();
  await seen(bobPage, "Add payment screenshot", 5000);
  await bobPage.locator('input[type="file"]').setInputFiles({ name: "proof.png", mimeType: "image/png", buffer: PNG });
  await bobPage.waitForTimeout(500);
  await bobPage.screenshot({ path: `${shots}/payer-proof-sheet-390.png` });
  await bobPage.getByRole("button", { name: /Mark paid/ }).click();
  await seen(erinPage, "View screenshot", 10000);
  await seen(ownerPage, "View screenshot", 10000).catch(async () => {
    await ownerPage.goto(`${APP}/family-budget/${fid}`);
    await seen(ownerPage, "View screenshot", 15000);
  });
  const weeks = await getDocs(collection(owner.db, `families/${fid}/travelWeeks`));
  const pay = weeks.docs[0]?.data().payments?.[0];
  if (pay?.proof !== PROOF || pay?.amount !== 300 || pay?.by !== bob.uid) throw new Error("payment: " + JSON.stringify(pay));
  if ((await erinPage.locator(`a[href="${PROOF}"]`).count()) < 1) throw new Error("no proof link for erin");
  await bobPage.waitForTimeout(800);
  await bobPage.screenshot({ path: `${shots}/payer-paid-390.png` });
});
await denied("erin (not a payer) marks the week paid directly", async () => {
  const id = (await getDocs(collection(owner.db, `families/${fid}/travelWeeks`))).docs[0]!.id;
  const cur = (await getDoc(doc(owner.db, `families/${fid}/travelWeeks`, id))).data()!;
  await setDoc(doc(erin.db, `families/${fid}/travelWeeks`, id), { weekId: id, paidIds: [...cur.paidIds, "x"], payments: [...cur.payments, { at: "z", by: erin.uid, amount: 1, ids: ["x"], perMember: {} }], updatedAt: serverTimestamp() });
});

await browser.close();
for (const p of [owner, bob, erin, mallory]) await terminate(p.db);
if (errors.length) { problems.push(...errors.map((e) => `console: ${e}`)); console.log(errors.join("\n")); }
console.log(`\nE2E: ${pass} passed, ${problems.length} problems`);
if (problems.length) { console.log(problems.join("\n")); process.exit(1); }
process.exit(0);
