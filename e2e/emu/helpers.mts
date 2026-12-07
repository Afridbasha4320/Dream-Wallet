// Shared setup for the emulator E2E scripts in this folder (QA only, never part of the app build).
// Needs: Firestore emulator :8181 + Auth emulator :9099 (project demo-dreampocket) and
// `npx vite --config e2e/emu/vite.emu.config.ts` (:8098). Playwright comes from a path given on the command line.
import fs from "node:fs";
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { connectFirestoreEmulator, doc, getFirestore, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";

export const APP = "http://localhost:8098";
export const FS = "http://127.0.0.1:8181";
export const AUTH = "http://127.0.0.1:9099";
export const PROJECT = "demo-dreampocket";
export const today = () => new Date().toISOString().slice(0, 10);

export async function loadPlaywright(pwPath: string) {
  return await import(new URL(`file:///${pwPath.replace(/\\/g, "/")}`).href);
}

/** Loads the repo's firestore.rules and wipes all emulator data + accounts. */
export async function resetEmulators() {
  const rules = fs.readFileSync("firestore.rules", "utf8");
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: rules }] } }) });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
}

export function checker(onFail?: (name: string) => Promise<unknown>) {
  let pass = 0;
  const problems: string[] = [];
  const check = async (name: string, fn: () => Promise<unknown>) => {
    try { await fn(); pass++; console.log("ok   ", name); } catch (e: any) {
      problems.push(`${name} -> ${e?.message ?? e}`);
      console.log("FAIL ", name, "->", String(e?.message ?? e).split("\n")[0]);
      await onFail?.(name).catch(() => {});
    }
  };
  const report = () => { console.log(`\n${pass} pass, ${problems.length} fail`); problems.forEach((x) => console.log(" -", x)); return problems.length; };
  return { check, report };
}

export type Person = { name: string; email: string; password: string; uid: string; db: Firestore };

/** A verified email user with a users/{uid} doc (tour done, English), signed in from Node too. */
export async function person(name: string): Promise<Person> {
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

/** Clicks the emulator's email-verification link for this address (what the person does in their inbox). */
/** Waits (up to 15 s) for the app's verification email to reach the Auth emulator. */
export async function waitVerificationEmail(email: string) {
  for (let i = 0; i < 30; i++) {
    const { oobCodes } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json() as any;
    const code = [...(oobCodes ?? [])].reverse().find((c: any) => c.email === email && c.requestType === "VERIFY_EMAIL");
    if (code) return code;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no verification email for ${email}`);
}

export async function verifyEmailLink(email: string) {
  const code = await waitVerificationEmail(email);
  const res = await fetch(code.oobLink);
  if (!res.ok) throw new Error(`verify link answered ${res.status}`);
}

export const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
export const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/** Phone-like context options: WebKit = iPhone Safari, Chromium = Android Chrome; 1024+ = desktop. */
export function deviceOpts(engine: "webkit" | "chromium", width: number, dark = false) {
  const phone = width < 1024;
  return {
    viewport: { width, height: phone ? 844 : 900 },
    ...(phone ? { userAgent: engine === "webkit" ? IPHONE_UA : ANDROID_UA, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    colorScheme: dark ? "dark" : "light",
  } as const;
}

/** Signs in through the real login page. Login v2 shows "Continue with Email" first. */
export async function login(page: any, p: { email: string; password: string }) {
  await openLogin(page, p);
  await page.waitForURL((u: URL) => !u.pathname.startsWith("/login"), { timeout: 20000 });
}
async function openLogin(page: any, p: { email: string; password: string }) {
  await page.goto(`${APP}/login`);
  await fillLogin(page, p);
}

/** On the login page: opens the email form if needed, fills it and submits (no navigation wait). */
export async function fillLogin(page: any, p: { email: string; password: string }) {
  // isVisible() never waits, so first wait for either the email button or the field.
  await page.locator('input[type="email"]').or(page.getByText("Continue with Email")).first().waitFor({ timeout: 15000 });
  const withEmail = page.getByText("Continue with Email");
  if (await withEmail.isVisible()) {
    await withEmail.click();
    // The page focuses the email box ~60 ms later; typing before that lands in the wrong box.
    await page.waitForFunction(() => (document.activeElement as HTMLInputElement | null)?.type === "email", null, { timeout: 5000 }).catch(() => {});
  }
  await page.locator('input[type="email"]').fill(p.email);
  await page.locator('input[type="password"]').fill(p.password);
  await page.locator('button[type="submit"]').click();
}

/** Join page: waits until it has loaded, and taps "Continue in the browser" if the install steps show. */
export async function passInstallGate(page: any) {
  const ready = page.getByText(/Continue in the browser|Create a free account|Verify your email first|You're a member/).or(page.getByRole("button", { name: /^Join / }));
  await ready.first().waitFor({ timeout: 15000 });
  const cont = page.getByText("Continue in the browser");
  if (await cont.isVisible()) await cont.click();
}
