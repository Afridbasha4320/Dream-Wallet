/**
 * Automated notifications for every user, through the day.
 *
 * Every user (push only where a device token exists; the in-app list for all).
 * Four slots a day, India time: 09:00 morning, 13:00 midday, 17:00 evening, 21:00 night.
 *   - every slot: budget alerts at 80% / 100% (once per user/month/threshold)
 *   - morning: new users (first 14 days) get one getting-started step that is still undone;
 *     others get the Monday weekly summary, the 1st-of-month summary, or a daily tip
 *   - midday: month-so-far vs the same point last month
 *   - evening: top spending category this month (3+ expenses)
 *   - night: "did you spend anything today?" or today's total
 * Each sent item is also written to users/{uid}/notifications with data.category
 * (budget | report | insight | tip) so the Notifications page filters work.
 * Dead FCM tokens are deleted.
 *
 * Triggers (any of them; each slot still runs once, see claimSlot): four daily Vercel crons
 * (vercel.json, Hobby fires within the hour), the GitHub Actions schedule, and the app itself
 * (AppShell pings once per slot per device when the slot is due).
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
  /** Creates a doc with a fixed id; false when it already exists (409). */
  async createOnce(path: string, id: string, data: Json): Promise<boolean> {
    const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)]));
    const res = await fetch(`${this.base()}/${path}?documentId=${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: JSON.stringify({ fields }),
    });
    if (res.status === 409) return false;
    if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
    return true;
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

const APP_URL = (process.env.APP_URL || "https://dream-pocket.vercel.app").replace(/\/$/, "");

/** Big picture shown under the text on Android/desktop (iOS shows text only). */
const IMAGES: Record<Category, string> = {
  budget: "/notif/budget.jpg",
  report: "/notif/report.jpg",
  insight: "/notif/insight.jpg",
  tip: "/notif/tip.jpg",
};

/** FCM message for one device. Exported for tests. */
export function pushMessage(fcm: string, n: Note & { image?: string }) {
  const link = APP_URL + (n.route.startsWith("/") ? n.route : "/");
  const image = n.image ?? (APP_URL + (IMAGES[n.category as Category] ?? IMAGES.tip));
  return {
    message: {
      token: fcm,
      notification: { title: n.title, body: n.body },
      // url stays relative for the in-app router; stored=1 means the server already saved it to the inbox.
      data: { url: n.route, category: n.category, stored: "1" },
      webpush: {
        headers: { Urgency: "high", TTL: "86400" },
        notification: {
          icon: APP_URL + "/pwa-192x192.png",
          badge: APP_URL + "/notif/badge.png",
          image,
          tag: `dp-${n.category}`,
          renotify: true,
          timestamp: Date.now(),
        },
        // FCM v1 accepts only absolute HTTPS links here.
        fcm_options: { link },
      },
    },
  };
}

/** A token FCM says is gone for good (any other error keeps the token). */
export const isDeadToken = (status: number, txt: string) =>
  status === 404 || /UNREGISTERED|not a valid FCM registration token|registration-token-not-registered/i.test(txt);

/** Returns false when the token is dead and should be removed. */
async function sendPush(project: string, token: string, fcm: string, n: Note & { image?: string }): Promise<boolean> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(pushMessage(fcm, n)),
  });
  if (res.ok) return true;
  const txt = await res.text();
  if (isDeadToken(res.status, txt)) return false;
  throw new Error(`FCM ${res.status}: ${txt}`);
}

/* ------------------------------------------------------ what to send */

const sum = (xs: Expense[]) => xs.reduce((s, e) => s + (Number(e.amount) || 0), 0);

/** Four runs a day, India time. Each slot runs once per day (see claimSlot). */
const SLOTS = [
  { id: "morning", hour: 9 },
  { id: "midday", hour: 13 },
  { id: "evening", hour: 17 },
  { id: "night", hour: 21 },
] as const;
type Slot = (typeof SLOTS)[number]["id"];

function currentSlot(): Slot | null {
  const h = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
  let slot: Slot | null = null;
  for (const s of SLOTS) if (h >= s.hour) slot = s.id;
  return slot;
}

const NEW_USER_DAYS = 14;

/** Getting-started steps for new users, in order; each is sent once, only while still undone. */
const ONBOARDING: { key: string; done: (c: Ctx) => boolean; note: Note }[] = [
  {
    key: "first_expense",
    done: (c) => c.everCount > 0,
    note: {
      title: "Welcome to DreamPocket 👋",
      body: "Start by adding your first expense. It takes 10 seconds and everything else builds on it.",
      category: "tip",
      route: "/add-expense",
    },
  },
  {
    key: "set_budget",
    done: (c) => c.hasBudget,
    note: {
      title: "🎯 Set your monthly budget",
      body: "Pick a monthly limit and we'll warn you at 80% and 100%, before money runs out.",
      category: "tip",
      route: "/budget",
    },
  },
  {
    key: "daily_habit",
    done: (c) => c.everCount >= 5,
    note: {
      title: "✍️ Make it a daily habit",
      body: "Add each spend the same day. After a week you'll see exactly where your money goes.",
      category: "tip",
      route: "/add-expense",
    },
  },
  {
    key: "see_reports",
    done: () => false,
    note: {
      title: "📊 Your first report is ready",
      body: "Open Reports to see your spending by category and day.",
      category: "report",
      route: "/reports",
    },
  },
  {
    key: "family",
    done: () => false,
    note: {
      title: "👨‍👩‍👧 Track together with family",
      body: "Create a family group to share a budget and see everyone's spending in one place.",
      category: "tip",
      route: "/family-budget",
    },
  },
];

type Ctx = { everCount: number; hasBudget: boolean };

export async function notesFor(
  db: Firestore,
  uid: string,
  user: Json,
  slot: Slot,
): Promise<{ notes: Note[]; state: Json }> {
  const prefs: Json = user.notificationPrefs ?? {};
  const { ymd, month, day, weekday } = istNow();
  const state = (await db.get(`users/${uid}/notifState/state`)) ?? {};
  const want = (k: string) => prefs?.[k] !== false;
  const notes: Note[] = [];
  const lastMonth = prevMonth(month);
  const everything = await db.expensesSince(uid, "0000");
  const all = everything.filter((e) => e.date >= `${lastMonth}-01`);
  const daily = all.filter((e) => !e.isBudgetExpense);
  const thisMonth = daily.filter((e) => e.date.startsWith(month));

  const created = Date.parse(String(user.createdAt ?? ""));
  const isNew = Number.isFinite(created) && Date.now() - created < NEW_USER_DAYS * 86400000;

  // Budget alerts: checked on every run (spent = isBudgetExpense items, same as the Budget page).
  const budget = await db.get(`budgets/${uid}_${month}`);
  const hasBudget = !!budget && Number(budget.budget) > 0;
  if (want("budget") && hasBudget) {
    const spent = sum(all.filter((e) => e.isBudgetExpense && e.date.startsWith(month)));
    const pct = (spent / Number(budget!.budget)) * 100;
    const level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
    const sentKey = `budget_${month}`;
    if (level && Number(state[sentKey] ?? 0) < level) {
      notes.push({
        title: level === 100 ? "🚨 Budget used up" : "⚠️ 80% of your budget used",
        body: `You've spent ${inr(spent)} of ${inr(Number(budget!.budget))} this month (${Math.round(pct)}%).`,
        category: "budget",
        route: "/budget",
      });
      state[sentKey] = level;
    }
  }

  if (slot === "morning") {
    const sentOnb: string[] = Array.isArray(state.onboarding) ? state.onboarding : [];
    const ctx: Ctx = { everCount: everything.length, hasBudget };
    const step = isNew ? ONBOARDING.find((o) => !sentOnb.includes(o.key) && !o.done(ctx)) : undefined;
    if (step) {
      notes.push(step.note);
      state.onboarding = [...sentOnb, step.key];
    } else if (day === 1 && want("monthly") && state.monthly !== lastMonth) {
      const total = sum(daily.filter((e) => e.date.startsWith(lastMonth)));
      if (total > 0) {
        notes.push({
          title: "📅 Your monthly summary is ready",
          body: `You spent ${inr(total)} last month. Open Reports to see where it went.`,
          category: "report",
          route: "/reports",
        });
      }
      state.monthly = lastMonth;
    } else if (weekday === 1 && want("weekly") && state.weekly !== ymd) {
      const week = sum(daily.filter((e) => e.date >= shiftDays(ymd, -7) && e.date < ymd));
      const before = sum(daily.filter((e) => e.date >= shiftDays(ymd, -14) && e.date < shiftDays(ymd, -7)));
      if (week > 0) {
        const diff = before > 0 ? Math.round(((week - before) / before) * 100) : 0;
        const cmp = before > 0 ? ` That's ${Math.abs(diff)}% ${diff <= 0 ? "lower" : "higher"} than the week before.` : "";
        notes.push({
          title: "📈 Your weekly summary",
          body: `You spent ${inr(week)} in the last 7 days.${cmp}`,
          category: "insight",
          route: "/reports",
        });
      }
      state.weekly = ymd;
    } else if (want("tips")) {
      const n = Math.floor(Date.parse(ymd) / 86400000);
      notes.push({ title: "💡 Daily money tip", body: TIPS[n % TIPS.length], category: "tip", route: "/" });
    }
  }

  const lastMonthDaily = daily.filter((e) => e.date.startsWith(lastMonth));
  const lastEntry = everything.map((e) => e.date.slice(0, 10)).sort().pop();
  const idleDays = lastEntry ? Math.round((Date.parse(ymd) - Date.parse(lastEntry)) / 86400000) : -1;
  const topCategory = (xs: Expense[]) => {
    const byCat = new Map<string, number>();
    for (const e of xs) byCat.set(e.category || "Other", (byCat.get(e.category || "Other") ?? 0) + Number(e.amount || 0));
    const top = [...byCat.entries()].sort((x, y) => y[1] - x[1])[0];
    return top && top[1] > 0 ? { cat: top[0], amt: top[1], share: Math.round((top[1] / sum(xs)) * 100) } : null;
  };

  // Midday: money picture for this month (spend vs last month, or vs income).
  if (slot === "midday" && want("insights")) {
    const income = Number((await db.get(`monthlyIncome/${uid}_${month}`))?.amount ?? 0);
    if (thisMonth.length) {
      const spent = sum(thisMonth);
      const lastSoFar = sum(lastMonthDaily.filter((e) => Number(e.date.slice(8, 10)) <= day));
      const cmp =
        income > 0
          ? ` ${inr(Math.max(income - spent, 0))} of your ${inr(income)} income is left.`
          : lastSoFar > 0
            ? spent <= lastSoFar
              ? ` That's ${inr(lastSoFar - spent)} less than this time last month. Nice.`
              : ` That's ${inr(spent - lastSoFar)} more than this time last month.`
            : "";
      notes.push({ title: "💰 Month so far", body: `You've spent ${inr(spent)} this month.${cmp}`, category: "insight", route: "/reports" });
    } else if (lastMonthDaily.length) {
      notes.push({
        title: "🌱 New month, fresh start",
        body: `Last month you spent ${inr(sum(lastMonthDaily))}. Add this month's expenses to see how you compare.`,
        category: "insight",
        route: "/add-expense",
      });
    } else if (everything.length) {
      const top = topCategory(everything.filter((e) => !e.isBudgetExpense));
      notes.push({
        title: "👋 Pick up where you left off",
        body: top
          ? `Your biggest spend so far is ${top.cat} (${top.share}% of everything you've logged). Add this month's expenses to keep it in check.`
          : "Add this month's expenses to see where your money goes.",
        category: "insight",
        route: "/add-expense",
      });
    } else {
      notes.push({
        title: "✨ Your money, in one place",
        body: "Add one expense today and DreamPocket starts showing where your money goes.",
        category: "tip",
        route: "/add-expense",
      });
    }
  }

  // Evening: where the money goes (this month, else last month), or a nudge if logging stopped.
  if (slot === "evening" && want("insights")) {
    const top = thisMonth.length >= 3 ? topCategory(thisMonth) : null;
    const lastTop = !top && lastMonthDaily.length >= 3 ? topCategory(lastMonthDaily) : null;
    if (top) {
      notes.push({
        title: `🔥 Top spend this month: ${top.cat}`,
        body: `${inr(top.amt)} so far, ${top.share}% of everything you spent this month.`,
        category: "insight",
        route: "/reports",
      });
    } else if (idleDays >= 3) {
      notes.push({
        title: `⏰ ${idleDays} days since your last entry`,
        body:
          idleDays <= 7
            ? "Catch up now: add the expenses from the last few days while you still remember them."
            : "Start again today: add today's spends and DreamPocket will track the rest of the month for you.",
        category: "tip",
        route: "/add-expense",
      });
    } else if (lastTop) {
      notes.push({
        title: `👀 Last month's biggest spend: ${lastTop.cat}`,
        body: `${inr(lastTop.amt)}, ${lastTop.share}% of last month. Keep an eye on it this month.`,
        category: "insight",
        route: "/reports",
      });
    } else {
      // Active but too few entries for a pattern yet: still one useful nudge, so every user gets 3+ a day.
      const n = Math.floor(Date.parse(ymd) / 86400000) + 3;
      notes.push({ title: "💡 Evening money tip", body: TIPS[n % TIPS.length], category: "tip", route: "/add-expense" });
    }
  }

  if (slot === "night" && want("reminders")) {
    const today = daily.filter((e) => e.date.slice(0, 10) === ymd);
    notes.push(
      today.length
        ? {
            title: "🧾 Today's spending",
            body: `${today.length} ${today.length === 1 ? "expense" : "expenses"} today, ${inr(sum(today))} in total. Anything else to add?`,
            category: "insight",
            route: "/expenses",
          }
        : {
            title: "🌙 Did you spend anything today?",
            body: "Add today's expenses now, before you forget them.",
            category: "tip",
            route: "/add-expense",
          },
    );
  }

  return { notes, state, isNew } as { notes: Note[]; state: Json; isNew: boolean };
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

/**
 * One token per device: the same token saved twice, or an old token of the same device next
 * to its new one, would show every push twice. Keeps the newest save per device. Exported for tests.
 */
export function uniqueDevices<T extends { id: string; data: Json }>(tokens: T[]): T[] {
  const sorted = [...tokens].sort((a, b) => String(b.data.updatedAt ?? "").localeCompare(String(a.data.updatedAt ?? "")));
  const seenToken = new Set<string>();
  const seenDevice = new Set<string>();
  return sorted.filter((t) => {
    const tok = String(t.data.token ?? t.id);
    const dev = String(t.data.deviceId ?? "");
    if (seenToken.has(tok) || (dev && seenDevice.has(dev))) return false;
    seenToken.add(tok);
    if (dev) seenDevice.add(dev);
    return true;
  });
}

/** Tokens already sent a given message in this run (a phone saved under two accounts). */
let sentThisRun = new Set<string>();

async function deliver(db: Firestore, project: string, token: string, uid: string, notes: Note[]) {
  const tokens = uniqueDevices(await db.list(`users/${uid}/fcmTokens`));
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
      const fcm = String(t.data.token ?? t.id);
      const once = `${fcm}
${n.title}
${n.body}`;
      if (sentThisRun.has(once)) continue;
      sentThisRun.add(once);
      const alive = await sendPush(project, token, fcm, n).catch((e) => {
        console.error(e);
        return true;
      });
      if (alive) sent++;
      else await db.remove(`users/${uid}/fcmTokens/${encodeURIComponent(t.id)}`);
    }
  }
  return { tokens: tokens.length, sent };
}

/* ------------------------------------------------- Travel Tracker Mode */

/** Monday of the week (Monday to Sunday, same as src/lib/travel.ts). */
export const mondayOf = (ymd: string) => shiftDays(ymd, -((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7));
const rangeLabel = (monday: string) => {
  const f = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(monday)} – ${f(shiftDays(monday, 6))}`;
};
/**
 * Which travel notices are due for one family. Pure (exported for tests).
 * For each ended week (last 4 weeks, ending after the mode was turned on) that still has unpaid
 * travel expenses: a "summary ready" notice, then 3 days after the week ends one reminder.
 * At most one notice per week per run, so a family that turns the mode on with old weeks does
 * not get both at once. The ids make each notice happen once (the caller creates them once).
 */
export function travelNotices(
  familyId: string,
  family: Json,
  expenses: { id: string; data: Json }[],
  weekDocs: { id: string; data: Json }[],
  today: string,
  alreadySent: (id: string) => boolean,
): { to: string; id: string; title: string; body: string; route: string }[] {
  const t = family.travel;
  if (!t?.enabled) return [];
  const members: string[] = Array.isArray(family.memberIds) ? family.memberIds : [];
  const payers = ((t.payerIds ?? []) as string[]).filter((p) => members.includes(p));
  if (!payers.length) return [];
  const thisMonday = mondayOf(today);
  const oldest = shiftDays(thisMonday, -28);
  const enabledDay = String(t.enabledAt ?? "").slice(0, 10);
  const paid = new Map(weekDocs.map((w) => [w.id, new Set<string>((w.data.paidIds ?? []) as string[])]));
  const weeks = new Map<string, { total: number; who: Set<string> }>();
  for (const e of expenses) {
    if (e.data.travel !== true || typeof e.data.date !== "string") continue;
    const w = mondayOf(e.data.date.slice(0, 10));
    if (w >= thisMonday || w < oldest || shiftDays(w, 6) < enabledDay) continue;
    if (paid.get(w)?.has(e.id)) continue;
    const cur = weeks.get(w) ?? { total: 0, who: new Set<string>() };
    cur.total += Number(e.data.amount) || 0;
    cur.who.add(String(e.data.addedBy));
    weeks.set(w, cur);
  }
  const out: { to: string; id: string; title: string; body: string; route: string }[] = [];
  const name = family.familyName || "your group";
  for (const [w, { total }] of weeks) {
    if (total <= 0) continue;
    const route = `/family-budget/${familyId}?week=${w}`;
    for (const p of payers) {
      const summaryId = `travel-week-${familyId}-${w}-${p}`;
      const reminderId = `travel-remind-${familyId}-${w}-${p}`;
      if (!alreadySent(summaryId)) {
        out.push({
          to: p,
          id: summaryId,
          title: "🧳 Weekly travel summary ready",
          body: `${name}: ${inr(total)} for ${rangeLabel(w)}. Tap to review the days and mark it paid.`,
          route,
        });
      } else if (today >= shiftDays(w, 6 + 3) && !alreadySent(reminderId)) {
        out.push({
          to: p,
          id: reminderId,
          title: "⏰ Travel payment pending",
          body: `${inr(total)} for ${rangeLabel(w)} in ${name} is still unpaid.`,
          route,
        });
      }
    }
  }
  return out;
}

async function travelPass(db: Firestore, project: string, token: string) {
  const today = istNow().ymd;
  const families = (await db.list("families")).filter((f) => f.data.travel?.enabled);
  let sent = 0;
  for (const f of families) {
    try {
      const expenses = await db.list(`families/${f.id}/expenses`);
      const weekDocs = await db.list(`families/${f.id}/travelWeeks`).catch(() => []);
      const cache = new Map<string, boolean>();
      const exists = (id: string) => cache.get(id) ?? false;
      // Load which notices each payer already has (fixed ids).
      for (const p of (f.data.travel?.payerIds ?? []) as string[]) {
        for (const w of [1, 2, 3, 4].map((k) => shiftDays(mondayOf(today), -7 * k))) {
          for (const id of [`travel-week-${f.id}-${w}-${p}`, `travel-remind-${f.id}-${w}-${p}`]) {
            cache.set(id, !!(await db.get(`users/${p}/notifications/${encodeURIComponent(id)}`)));
          }
        }
      }
      for (const n of travelNotices(f.id, f.data, expenses, weekDocs, today, exists)) {
        if (!(await db.createOnce(`users/${n.to}/notifications`, n.id, {
          id: n.id,
          title: n.title,
          body: n.body,
          type: "family",
          read: false,
          route: n.route,
          createdAt: new Date().toISOString(),
          data: { category: "family", kind: "travel", familyId: f.id },
        }))) continue;
        const tokens = uniqueDevices(await db.list(`users/${n.to}/fcmTokens`));
        for (const t of tokens) {
          await sendPush(project, token, String(t.data.token ?? t.id), {
            title: n.title,
            body: n.body,
            category: "report",
            route: n.route,
            image: APP_URL + "/notif/family.jpg",
          }).catch((e) => console.error(e));
        }
        sent++;
      }
    } catch (e) {
      console.error("travel notices failed for", f.id, e);
    }
  }
  return { families: families.length, sent };
}

/** Firestore create fails if the doc exists, so only one run per day+slot proceeds. */
async function claimSlot(project: string, token: string, id: string): Promise<boolean> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/notifyRuns?documentId=${id}`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ fields: { at: { stringValue: new Date().toISOString() } } }),
    },
  );
  if (res.status === 409) return false;
  if (!res.ok) throw new Error(`claimSlot ${res.status}: ${await res.text()}`);
  return true;
}

/**
 * Scheduled runs come from Vercel cron (09:00 IST, with CRON_SECRET) and a GitHub Actions
 * schedule (4x a day, no secret). Without the secret a call can only run the current slot,
 * and only once (claimSlot), so a stray call cannot send anything extra.
 * The test mode (?test=<uid>) always needs the secret.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const authed = !!secret && request.headers.get("authorization") === `Bearer ${secret}`;
  const url = new URL(request.url);
  const testUid = url.searchParams.get("test");
  if (testUid && !authed) return json({ error: "unauthorized" }, 401);

  let sa: SA;
  try {
    sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "");
  } catch {
    return json({ error: "FIREBASE_SERVICE_ACCOUNT missing or not valid JSON" }, 500);
  }
  const project = sa.project_id;
  const token = await accessToken(sa);
  const db = new Firestore(project, token);

  if (testUid) {
    const r = await deliver(db, project, token, testUid, [
      {
        title: "DreamPocket notifications are live",
        body: "This is a test. Tips, budget alerts and summaries will arrive through the day.",
        category: "tip",
        route: "/notifications",
      },
    ]);
    return json({ ok: true, test: testUid, ...r });
  }

  const slot = currentSlot();
  if (!slot) return json({ ok: true, skipped: "before the first slot (09:00 IST)" });
  const runId = `${istNow().ymd}_${slot}`;
  if (!(await claimSlot(project, token, runId))) return json({ ok: true, skipped: `${runId} already ran` });

  sentThisRun = new Set();
  const users = await db.list("users");
  const report: Json[] = [];
  for (const u of users) {
    try {
      const prefs = u.data.notificationPrefs ?? {};
      if (prefs.enabled === false || inQuietHours(prefs)) continue;
      // Everyone gets items in the in-app list; deliver() also pushes to any saved devices.
      const { notes, state } = await notesFor(db, u.id, u.data, slot);
      if (notes.length) report.push({ uid: u.id, ...(await deliver(db, project, token, u.id, notes)) });
      await db.set(`users/${u.id}/notifState/state`, state);
    } catch (e) {
      console.error("notify failed for", u.id, e);
      report.push({ uid: u.id, error: String(e) });
    }
  }
  let travel: Json = {};
  try {
    travel = await travelPass(db, project, token);
  } catch (e) {
    console.error("travel pass failed", e);
    travel = { error: String(e) };
  }
  return json({ ok: true, run: runId, users: users.length, delivered: report, travel });
}
