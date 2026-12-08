/**
 * QA only: loads the REAL api/family-push.ts handler for tests against the local emulators.
 * Google endpoints (Firestore, Identity Toolkit, OAuth, FCM) are pointed at the emulators, and the
 * ID-token signature check reads the emulator token instead (the emulator does not sign tokens).
 * Also patches global fetch; returns the original as `realFetch`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { AUTH, FS, PROJECT } from "./helpers.mts";

export async function loadFamilyPush() {
  const must = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(msg);
  };
  const src = fs.readFileSync("api/family-push.ts", "utf8");
  const marker = "async function verifyIdToken(token: string): Promise<string | null> {";
  must(src.includes(marker), "verifyIdToken not found");
  const patched = src.replace(
    marker,
    `async function verifyIdToken(token: string): Promise<string | null> {
    try { const p = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()); return p.user_id || p.sub || null; } catch { return null; }
  }
  async function verifyIdTokenReal(token: string): Promise<string | null> {`,
  );
  const tmp = path.join(os.tmpdir(), `family-push-under-test-${Date.now()}.ts`);
  fs.writeFileSync(tmp, patched);
  const { POST } = (await import(`file:///${tmp.replace(/\\/g, "/")}`)) as { POST: (r: Request) => Promise<Response> };

  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
    client_email: "qa@demo.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    project_id: PROJECT,
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any = {}) => {
    let url = String(typeof input === "string" ? input : input.url);
    const admin = { ...(init.headers ?? {}), authorization: "Bearer owner" };
    if (url.startsWith("https://oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "owner" }));
    if (url.startsWith("https://fcm.googleapis.com/")) return new Response("{}");
    if (url.startsWith("https://firestore.googleapis.com/v1/")) return realFetch(url.replace("https://firestore.googleapis.com", FS), { ...init, headers: admin });
    if (url.startsWith("https://identitytoolkit.googleapis.com/v1/")) return realFetch(url.replace("https://identitytoolkit.googleapis.com", `${AUTH}/identitytoolkit.googleapis.com`), { ...init, headers: admin });
    return realFetch(input, init);
  }) as typeof fetch;
  return { POST, realFetch, cleanup: () => fs.rmSync(tmp, { force: true }) };
}
