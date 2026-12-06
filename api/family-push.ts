/**
 * Pushes a family event to the other person's phone (the in-app notification is saved by the app).
 *   { type: "invite", invitationId }  caller must be the inviter; pushes to the invitee.
 *   { type: "joined", familyId }      caller must now be a member; pushes to the family owner.
 * Auth: Firebase ID token (Bearer). Sending uses the service account (FIREBASE_SERVICE_ACCOUNT).
 * Self-contained on purpose (no relative imports) so Vercel bundles it reliably.
 */

type Json = Record<string, any>;
type SA = { client_email: string; private_key: string; project_id: string };

const PROJECT_ID = "expensemanager-36736";
const APP_URL = (process.env.APP_URL || "https://dream-pocket.vercel.app").replace(/\/$/, "");
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const b64urlToBytes = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Firebase ID token -> uid (RS256, Google securetoken keys), or null. */
async function verifyIdToken(token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0]!)));
    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1]!)));
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "RS256" || p.aud !== PROJECT_ID || p.iss !== `https://securetoken.google.com/${PROJECT_ID}`) return null;
    if (typeof p.exp !== "number" || p.exp < now || typeof p.sub !== "string" || !p.sub) return null;
    const keys = ((await (await fetch(JWKS_URL)).json()) as { keys: Json[] }).keys;
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk as JsonWebKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return ok ? p.sub : null;
  } catch {
    return null;
  }
}

async function accessToken(sa: SA): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` }),
  });
  const out = (await res.json()) as Json;
  if (!out.access_token) throw new Error("Google token exchange failed");
  return out.access_token;
}

function val(v: Json | undefined): any {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(val);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, val(x as Json)]));
  return undefined;
}

export async function POST(request: Request): Promise<Response> {
  const uid = await verifyIdToken((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!uid) return json({ error: "unauthorized" }, 401);
  let body: Json;
  try {
    body = (await request.json()) as Json;
  } catch {
    return json({ error: "bad request" }, 400);
  }
  let sa: SA;
  try {
    sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "");
  } catch {
    return json({ ok: false, skipped: "no service account" });
  }
  const token = await accessToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  const get = async (path: string): Promise<Json | null> => {
    const r = await fetch(`${base}/${path}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const d = (await r.json()) as Json;
    return Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, val(v as Json)]));
  };

  let to = "";
  let note: { title: string; body: string; route: string };
  if (body.type === "invite" && typeof body.invitationId === "string") {
    const inv = await get(`familyInvitations/${encodeURIComponent(body.invitationId)}`);
    if (!inv || inv.invitedBy !== uid || inv.status !== "pending") return json({ error: "forbidden" }, 403);
    const inviter = await get(`users/${uid}`);
    to = String(inv.invitedUserId);
    note = {
      title: "👨‍👩‍👧 Family invitation",
      body: `${inviter?.username || "Someone"} invited you to join the ${inv.familyName || ""} family. Tap to accept.`,
      route: "/family-budget?invites=1",
    };
  } else if (body.type === "joined" && typeof body.familyId === "string") {
    const fam = await get(`families/${encodeURIComponent(body.familyId)}`);
    if (!fam || !Array.isArray(fam.memberIds) || !fam.memberIds.includes(uid) || fam.ownerId === uid) {
      return json({ error: "forbidden" }, 403);
    }
    const me = await get(`users/${uid}`);
    to = String(fam.ownerId);
    note = { title: "🎉 New family member", body: `${me?.username || "Someone"} joined ${fam.familyName || "your family"}.`, route: `/family-budget/${body.familyId}` };
  } else {
    return json({ error: "bad request" }, 400);
  }

  const list = (await (await fetch(`${base}/users/${to}/fcmTokens?pageSize=50`, { headers: { authorization: `Bearer ${token}` } })).json()) as Json;
  let sent = 0;
  // One push per device (see uniqueDevices in api/cron/notify.ts): newest save wins.
  const docs = [...(list.documents ?? [])].sort((a: Json, b: Json) =>
    String(val(b.fields?.updatedAt) ?? "").localeCompare(String(val(a.fields?.updatedAt) ?? "")),
  );
  const seen = new Set<string>();
  for (const d of docs) {
    const fcm = val(d.fields?.token) || String(d.name).split("/").pop();
    const dev = val(d.fields?.deviceId);
    if (seen.has(fcm) || (dev && seen.has("dev:" + dev))) continue;
    seen.add(fcm);
    if (dev) seen.add("dev:" + dev);
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token: fcm,
          notification: { title: note.title, body: note.body },
          data: { url: note.route, category: "family", stored: "1" },
          webpush: {
            headers: { Urgency: "high", TTL: "86400" },
            notification: {
              icon: `${APP_URL}/pwa-192x192.png`,
              badge: `${APP_URL}/notif/badge.png`,
              image: `${APP_URL}/notif/family.jpg`,
              tag: "dp-family",
              renotify: true,
            },
            fcm_options: { link: APP_URL + note.route },
          },
        },
      }),
    });
    if (res.ok) sent++;
  }
  return json({ ok: true, sent });
}
