/**
 * Automated notifications: one daily run (Vercel Hobby allows 1 cron/day).
 *
 * Runs ~09:00 IST. For every user that has at least one FCM token it sends:
 *   - budget alerts at 80% / 100% of this month's budget (once per user/month/threshold)
 *   - Monday: weekly summary (last 7 days vs the 7 before)
 *   - 1st of the month: last month's summary
 *   - otherwise: a daily money tip
 * Each sent item is also written to users/{uid}/notifications with data.category
 * (budget | report | insight | tip) so the Notifications page filters work.
 * Dead FCM tokens are deleted.
 *
 * Auth: Vercel cron sends "Authorization: Bearer <CRON_SECRET>".
 * Test: GET /api/cron/notify?test=<uid>  (same header) sends one test push to that user only.
 *
 * Env (server only): FIREBASE_SERVICE_ACCOUNT (the whole service-account JSON), CRON_SECRET.
 * Self-contained on purpose (no relative imports) so Vercel bundles it reliably.
 */

type Json = Record<string, any>;
type SA = { client_email: string; private_key: string; project_id: string };
type Expense = { amount: number; date: string; isBudgetExpense?: boolean; category?: string };
type Category = "budget" | "report" | "insight" | "tip";
type Note = { title: string; body: string; category: Category; route: string };

const TIPS = [
  "Add today's expenses tonight. Small entries made the same day are the ones people forget.",
  "Check your top category this week. Cutting it by 10% is usually the easiest saving.",
  "Set a monthly budget if you haven't yet. You'll get an alert at 80% and 100%.",
  "Subscriptions add up quietly. Review the ones you haven't used this month.",
  "Plan big purchases a week ahead. Waiting a few days stops most impulse buys.",
  "Pay yourself first: move savings out on salary day, then spend what's left.",
  "Compare this month with last month in Reports to spot what changed.",
];

/* ------------------------------------------------------------- helpers */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** Today's date parts in India time. */
function istNow() {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  const ymd = d.toISOString().slice(0, 10);
  return { ymd, month: ymd.slice(0, 7), day: d.getUTCDate(), weekday: d.getUTCDay() };
}

const shiftDays = (ymd: string, days: number) =>
  new Date(Date.parse(ymd + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);

function prevMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/* ------------------------------------------------- Google OAuth (JWT) */

export async function accessToken(sa: SA): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  });
  const out = (await res.json()) as Json;
  if (!out.access_token) throw new Error("Google token exchange failed: " + JSON.stringify(out));
  return out.access_token as string;
}

/* ------------------------------------------------------ Firestore REST */

function fsValue(v: Json | undefined): any {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return fsFields(v.mapValue.fields);
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(fsValue);
  return undefined;
}
const fsFields = (f: Json = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fsValue(v)]));

function toFs(v: any): Json {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

export class Firestore {
  constructor(
    private project: string,
    private token: string,
  ) {}
  private base() {
    return `https://firestore.googleapis.com/v1/projects/${this.project}/databases/(default)/documents`;
  }
  private async call(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
    return (await res.json()) as Json;
  }
  /** Document ids (last path part) + fields of a collection, all pages. */
  async list(path: string): Promise<{ id: string; data: Json }[]> {
    const out: { id: string; data: Json }[] = [];
    let page = "";
    do {
      const r = await this.call(`${this.base()}/${path}?pageSize=300${page ? `&pageToken=${page}` : ""}`);
      for (const d of r?.documents ?? []) out.push({ id: d.name.split("/").pop(), data: fsFields(d.fields) });
      page = r?.nextPageToken ?? "";
    } while (page);
    return out;
  }
  async get(path: string): Promise<Json | null> {
    const r = await this.call(`${this.base()}/${path}`);
    return r ? fsFields(r.fields) : null;
  }
  async set(path: string, data: Json) {
    const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)]));
    const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
    await this.call(`${this.base()}/${path}?${mask}`, { method: "PATCH", body: JSON.stringify({ fields }) });
  }
  async add(path: string, data: Json) {
    const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)]));
    const r = await this.call(`${this.base()}/${path}`, { method: "POST", body: JSON.stringify({ fields }) });
    const id = String(r?.name ?? "").split("/").pop();
    if (id) await this.set(`${path}/${id}`, { id });
  }
  async remove(path: string) {
    await this.call(`${this.base()}/${path}`, { method: "DELETE" });
  }
  /** Expenses of one user on/after a date (YYYY-MM-DD). */
  async expensesSince(uid: string, from: string): Promise<Expense[]> {
    const r = (await this.call(`${this.base()}:runQuery`, {
      method: "POST",
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "expenses" }],
          where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } },
          limit: 2000,
        },
      }),
    })) as unknown as Json[] | null;
    return (r ?? [])
      .filter((x) => x.document)
      .map((x) => fsFields(x.document.fields) as Expense)
      .filter((e) => typeof e.date === "string" && e.date.slice(0, 10) >= from);
  }
}

/* --------------------------------------------------------------- FCM */

/** Returns false when the token is dead and should be removed. */
async function sendPush(project: string, token: string, fcm: string, n: Note): Promise<boolean> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token: fcm,
        notification: { title: n.title, body: n.body },
        data: { url: n.route, category: n.category },
        webpush: { fcm_options: { link: n.route }, notification: { icon: "/apple-touch-icon.png" } },
      },
    }),
  });
  if (res.ok) return true;
  const txt = await res.text();
  if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(txt)) return false;
  throw new Error(`FCM ${res.status}: ${txt}`);
}

/* ------------------------------------------------------ what to send */

const sum = (xs: Expense[]) => xs.reduce((s, e) => s + (Number(e.amount) || 0), 0);

async function notesFor(db: Firestore, uid: string, prefs: Json): Promise<{ notes: Note[]; state: Json }> {
  const { ymd, month, day, weekday } = istNow();
  const state = (await db.get(`users/${uid}/notifState/state`)) ?? {};
  const want = (k: string) => prefs?.[k] !== false;
  const notes: Note[] = [];
  const lastMonth = prevMonth(month);
  const all = await db.expensesSince(uid, `${lastMonth}-01`);
  const daily = all.filter((e) => !e.isBudgetExpense);

  // Budget alerts (spent = sum of isBudgetExpense items, same as the Budget page).
  const budget = await db.get(`budgets/${uid}_${month}`);
  if (want("budget") && budget && Number(budget.budget) > 0) {
    const spent = sum(all.filter((e) => e.isBudgetExpense && e.date.startsWith(month)));
    const pct = (spent / Number(budget.budget)) * 100;
    const level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
    const sentKey = `budget_${month}`;
    if (level && Number(state[sentKey] ?? 0) < level) {
      notes.push({
        title: level === 100 ? "Budget used up" : "80% of your budget used",
        body: `You've spent ${inr(spent)} of ${inr(Number(budget.budget))} this month (${Math.round(pct)}%).`,
        category: "budget",
        route: "/budget",
      });
      state[sentKey] = level;
    }
  }

  if (day === 1 && want("monthly") && state.monthly !== lastMonth) {
    const total = sum(daily.filter((e) => e.date.startsWith(lastMonth)));
    if (total > 0) {
      notes.push({
        title: "Your monthly summary is ready",
        body: `You spent ${inr(total)} last month. Open Reports to see where it went.`,
        category: "report",
        route: "/reports",
      });
    }
    state.monthly = lastMonth;
  } else if (weekday === 1 && want("weekly") && state.weekly !== ymd) {
    const thisWeek = sum(daily.filter((e) => e.date >= shiftDays(ymd, -7) && e.date < ymd));
    const before = sum(daily.filter((e) => e.date >= shiftDays(ymd, -14) && e.date < shiftDays(ymd, -7)));
    if (thisWeek > 0) {
      const diff = before > 0 ? Math.round(((thisWeek - before) / before) * 100) : 0;
      const cmp = before > 0 ? ` That's ${Math.abs(diff)}% ${diff <= 0 ? "lower" : "higher"} than the week before.` : "";
      notes.push({
        title: "Your weekly summary",
        body: `You spent ${inr(thisWeek)} in the last 7 days.${cmp}`,
        category: "insight",
        route: "/reports",
      });
    }
    state.weekly = ymd;
  } else if (want("tips") && state.tip !== ymd) {
    const n = Math.floor(Date.parse(ymd) / 86400000);
    notes.push({ title: "Daily money tip", body: TIPS[n % TIPS.length], category: "tip", route: "/" });
    state.tip = ymd;
  }
  return { notes, state };
}

/** India hour inside quiet hours "HH:MM"-"HH:MM" (wraps past midnight)? */
function inQuietHours(prefs: Json): boolean {
  const q = prefs?.quietHours;
  if (!q?.enabled || !q.start || !q.end) return false;
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  const now = d.getUTCHours() * 60 + d.getUTCMinutes();
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const [a, b] = [toMin(q.start), toMin(q.end)];
  return a <= b ? now >= a && now < b : now >= a || now < b;
}

/* -------------------------------------------------------------- handler */

async function deliver(db: Firestore, project: string, token: string, uid: string, notes: Note[]) {
  const tokens = await db.list(`users/${uid}/fcmTokens`);
  let sent = 0;
  for (const n of notes) {
    await db.add(`users/${uid}/notifications`, {
      title: n.title,
      body: n.body,
      type: "system",
      read: false,
      route: n.route,
      createdAt: new Date().toISOString(),
      data: { category: n.category },
    });
    for (const t of tokens) {
      const alive = await sendPush(project, token, String(t.data.token ?? t.id), n).catch((e) => {
        console.error(e);
        return true;
      });
      if (alive) sent++;
      else await db.remove(`users/${uid}/fcmTokens/${encodeURIComponent(t.id)}`);
    }
  }
  return { tokens: tokens.length, sent };
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return json({ error: "unauthorized" }, 401);
  }
  let sa: SA;
  try {
    sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "");
  } catch {
    return json({ error: "FIREBASE_SERVICE_ACCOUNT missing or not valid JSON" }, 500);
  }
  const project = sa.project_id;
  const token = await accessToken(sa);
  const db = new Firestore(project, token);

  const testUid = new URL(request.url).searchParams.get("test");
  if (testUid) {
    const r = await deliver(db, project, token, testUid, [
      {
        title: "DreamPocket notifications are live",
        body: "This is a test. Daily tips, budget alerts and summaries will arrive here.",
        category: "tip",
        route: "/notifications",
      },
    ]);
    return json({ ok: true, test: testUid, ...r });
  }

  const users = await db.list("users");
  const report: Json[] = [];
  for (const u of users) {
    try {
      const prefs = u.data.notificationPrefs ?? {};
      if (prefs.enabled === false || inQuietHours(prefs)) continue;
      const tokens = await db.list(`users/${u.id}/fcmTokens`);
      if (!tokens.length) continue;
      const { notes, state } = await notesFor(db, u.id, prefs);
      if (notes.length) report.push({ uid: u.id, ...(await deliver(db, project, token, u.id, notes)) });
      await db.set(`users/${u.id}/notifState/state`, state);
    } catch (e) {
      console.error("notify failed for", u.id, e);
      report.push({ uid: u.id, error: String(e) });
    }
  }
  return json({ ok: true, users: users.length, delivered: report });
}
