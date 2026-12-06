/**
 * Pushes a family event to the other person's phone (the in-app notification is saved by the app).
 *   { type: "invite", invitationId }  caller must be the inviter; pushes to the invitee.
 *   { type: "joined", familyId }      caller must now be a member; pushes to the family owner.
 *   { type: "travel-expense", familyId, expenseId }  Travel Tracker: the caller added a travel
 *        expense; tells the payers (in-app + push).
 *   { type: "travel-paid", familyId, weekId }  a payer marked a week as paid; tells each claimant
 *        their own amount (in-app + push).
 * Travel events save the in-app notification here under a fixed id, so a retry never notifies twice.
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
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(val);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, val(x as Json)]));
  return undefined;
}

const DAY = 86_400_000;
const isoShift = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * DAY).toISOString().slice(0, 10);
/** Monday of the week (weeks run Monday to Sunday, same as src/lib/travel.ts). */
const mondayOf = (iso: string) => isoShift(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
const niceDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const weekRange = (monday: string) => {
  const f = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(monday)} – ${f(isoShift(monday, 6))}`;
};

function toFs(v: any): Json {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

/** Saves the in-app notification under a fixed id. False when it already exists (sent before). */
async function createInboxOnce(base: string, token: string, to: string, id: string, n: { title: string; body: string; route: string }, data: Json) {
  const doc = { id, title: n.title, body: n.body, type: "family", read: false, route: n.route, createdAt: new Date().toISOString(), data };
  const res = await fetch(`${base}/users/${encodeURIComponent(to)}/notifications?documentId=${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, toFs(v)])) }),
  });
  return res.ok; // 409 = already sent
}

/** Push to every device of one user, once per device (newest save wins). Returns pushes sent. */
async function pushTo(project: string, base: string, token: string, to: string, note: { title: string; body: string; route: string }) {
  const list = (await (await fetch(`${base}/users/${encodeURIComponent(to)}/fcmTokens?pageSize=50`, { headers: { authorization: `Bearer ${token}` } })).json()) as Json;
  let sent = 0;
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
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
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
  return sent;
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

  type Note = { title: string; body: string; route: string };
  /** id set = save to the inbox here (create-once); without id the app saved it already. */
  const targets: { to: string; note: Note; id?: string; data?: Json }[] = [];
  let to = "";
  let note: Note | null = null;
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
  } else if (body.type === "travel-expense" && typeof body.familyId === "string" && typeof body.expenseId === "string") {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const exp = await get(`families/${fid}/expenses/${encodeURIComponent(body.expenseId)}`);
    if (!fam || !Array.isArray(fam.memberIds) || !fam.memberIds.includes(uid)) return json({ error: "forbidden" }, 403);
    if (!fam.travel?.enabled || !exp || exp.addedBy !== uid || exp.travel !== true) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    const amount = `₹${Number(exp.amount || 0).toLocaleString("en-IN")}`;
    const week = mondayOf(String(exp.date));
    for (const payer of (fam.travel.payerIds ?? []) as string[]) {
      if (payer === uid || !fam.memberIds.includes(payer)) continue;
      targets.push({
        to: payer,
        id: `travel-exp-${body.expenseId}-${payer}`,
        data: { category: "family", kind: "travel", familyId: body.familyId, weekId: week },
        note: {
          title: "🧳 New travel expense",
          body: `${me?.username || "A member"} added ${amount}${exp.title ? ` (${exp.title})` : ""} for ${niceDate(String(exp.date))} in ${fam.familyName || "your group"}.`,
          route: `/family-budget/${body.familyId}?week=${week}`,
        },
      });
    }
  } else if (body.type === "travel-paid" && typeof body.familyId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(body.weekId))) {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const wk = await get(`families/${fid}/travelWeeks/${body.weekId}`);
    if (!fam?.travel?.enabled || !Array.isArray(fam.travel.payerIds) || !fam.travel.payerIds.includes(uid)) return json({ error: "forbidden" }, 403);
    const payments = (wk?.payments ?? []) as Json[];
    const n = payments.length - 1;
    const p = payments[n];
    if (!p || p.by !== uid) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    for (const [claimant, amt] of Object.entries((p.perMember ?? {}) as Record<string, number>)) {
      if (claimant === uid) continue;
      targets.push({
        to: claimant,
        id: `travel-paid-${body.familyId}-${body.weekId}-${n}-${claimant}`,
        data: { category: "family", kind: "travel", familyId: body.familyId, weekId: body.weekId },
        note: {
          title: "✅ Travel reimbursement paid",
          body: `Your travel reimbursement of ₹${Number(amt || 0).toLocaleString("en-IN")} for ${weekRange(String(body.weekId))} has been marked as paid by ${me?.username || "the payer"}.`,
          route: `/family-budget/${body.familyId}?week=${body.weekId}`,
        },
      });
    }
  } else {
    return json({ error: "bad request" }, 400);
  }
  if (to && note) targets.push({ to, note });

  let sent = 0;
  for (const t of targets) {
    if (t.id && !(await createInboxOnce(base, token, t.to, t.id, t.note, t.data ?? {}))) continue;
    sent += await pushTo(sa.project_id, base, token, t.to, t.note);
  }
  return json({ ok: true, sent });
}
