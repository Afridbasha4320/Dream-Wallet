/**
 * Dream AI — Phase 1 (read-only Q&A over the signed-in user's own data).
 *
 * Flow: verify the Firebase ID token → read ONLY this user's data from Firestore
 * REST *with the user's own token* (so Firestore security rules still apply; no
 * admin key on the server) → compute every number here with the same rules as
 * src/lib/expense-utils.ts → Gemini only explains the numbers and picks a chart.
 * The chart data is always attached by the server, never written by the model.
 *
 * Self-contained on purpose (no relative imports) so Vercel bundles it reliably.
 * Env: GEMINI_API_KEY (server only), DREAM_AI_MODEL (default gemini-3.1-flash-lite). When that model is
 * busy, backup models are raced (askGemini); if all fail, the app answers from its own numbers.
 * Without a key it still answers with app-written summaries.
 */

const PROJECT_ID = "expensemanager-36736";
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

type Json = Record<string, unknown>;
type Expense = {
  title: string;
  amount: number;
  category: string;
  date: string;
  /** yyyy-MM the user chose for it; unset = the month of `date` (same as src/lib/expense-utils.ts). */
  budgetMonth?: string;
  isBudgetExpense?: boolean;
  addedBy?: string;
};
type ChartKind = "category" | "trend" | "daily" | "budget" | "family" | "none";
type ChartPayload =
  | { kind: "pie"; title: string; data: { name: string; value: number }[] }
  | { kind: "bar"; title: string; data: { name: string; value: number }[] };

/* ---------------------------------------------------------------- helpers */

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function b64urlToBytes(s: string) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

let jwksCache: { at: number; keys: Json[] } | null = null;
async function googleKeys(): Promise<Json[]> {
  if (jwksCache && Date.now() - jwksCache.at < 60 * 60 * 1000) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("jwks");
  const body = (await res.json()) as { keys: Json[] };
  jwksCache = { at: Date.now(), keys: body.keys };
  return body.keys;
}

/** Verifies a Firebase ID token (RS256, Google securetoken keys). Returns uid or null. */
async function verifyIdToken(token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0]!))) as Json;
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1]!))) as Json;
    if (header.alg !== "RS256") return null;
    const now = Math.floor(Date.now() / 1000);
    if (payload.aud !== PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) return null;
    if (typeof payload.exp !== "number" || payload.exp < now) return null;
    if (typeof payload.iat !== "number" || payload.iat > now + 300) return null;
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk as JsonWebKey,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(parts[2]!),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return ok ? payload.sub : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------ Firestore (REST) */

function decodeValue(v: Json): unknown {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) {
    const vals = ((v.arrayValue as Json).values as Json[] | undefined) ?? [];
    return vals.map(decodeValue);
  }
  if ("mapValue" in v) return decodeFields(((v.mapValue as Json).fields as Json) ?? {});
  return null;
}
function decodeFields(fields: Json): Json {
  const out: Json = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v as Json);
  return out;
}

class FirestoreDenied extends Error {}

async function runQuery(
  token: string,
  parent: string,
  collectionId: string,
  where?: { field: string; op: string; value: Json },
): Promise<(Json & { _id: string })[]> {
  const structuredQuery: Json = { from: [{ collectionId }] };
  if (where) {
    structuredQuery.where = {
      fieldFilter: { field: { fieldPath: where.field }, op: where.op, value: where.value },
    };
  }
  const res = await fetch(`${FIRESTORE}${parent}:runQuery`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery }),
  });
  if (res.status === 401 || res.status === 403) throw new FirestoreDenied("denied");
  if (!res.ok) throw new Error(`firestore ${res.status}`);
  const rows = (await res.json()) as { document?: { name: string; fields?: Json } }[];
  return rows
    .filter((r) => r.document)
    .map((r) => ({
      ...decodeFields(r.document!.fields ?? {}),
      _id: r.document!.name.split("/").pop()!,
    }));
}

/* ----------------------- money rules (mirror of src/lib/expense-utils.ts) */

const sumAmount = (list: Expense[]) => list.reduce((t, e) => t + (Number(e.amount) || 0), 0);
const inMonth = (e: Expense, monthKey: string) => (e.budgetMonth || e.date?.slice(0, 7)) === monthKey;

function categoryTotals(list: Expense[]) {
  const map = new Map<string, number>();
  for (const e of list) map.set(e.category, (map.get(e.category) ?? 0) + (Number(e.amount) || 0));
  return [...map.entries()]
    .map(([name, value]) => ({ name, value: Math.round(value) }))
    .sort((a, b) => b.value - a.value);
}

function incomeStatus(spent: number, income: number) {
  const percent = income > 0 ? (spent / income) * 100 : 0;
  const remaining = income - spent;
  const over = Math.max(spent - income, 0);
  let state: "normal" | "unset" | "exceeded" | "near" = "normal";
  if (income <= 0) state = spent > 0 ? "exceeded" : "unset";
  else state = over > 0 ? "exceeded" : percent >= 80 ? "near" : "normal";
  return { percent: Math.round(percent), remaining: Math.round(remaining), over: Math.round(over), state };
}

function budgetStatus(spent: number, budget: number) {
  if (!budget || budget <= 0) return { percent: 0, remaining: 0, over: 0, state: "unset" as const };
  const percent = (spent / budget) * 100;
  const remaining = Math.max(budget - spent, 0);
  const over = Math.max(spent - budget, 0);
  const state = over > 0 ? "exceeded" : percent >= 80 ? "near" : "normal";
  return { percent: Math.round(percent), remaining: Math.round(remaining), over: Math.round(over), state };
}

function shiftMonth(monthKey: string, delta: number) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function daysIn(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
}
function shiftDay(iso: string, delta: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}
function monthName(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
const toExpense = (r: Json): Expense => ({
  title: String(r.title ?? ""),
  amount: Number(r.amount) || 0,
  category: String(r.category ?? "Other"),
  date: String(r.date ?? ""),
  budgetMonth: typeof r.budgetMonth === "string" && /^\d{4}-\d{2}$/.test(r.budgetMonth) ? r.budgetMonth : undefined,
  isBudgetExpense: Boolean(r.isBudgetExpense),
  addedBy: r.addedBy ? String(r.addedBy) : undefined,
});

/** Same rule as src/lib/family-history.ts (kept here: API files are self-contained). */
const HISTORY_RULE_START = Date.parse("2026-12-06T00:00:00Z") / 1000;
function historyCutoffServer(uid: string, family: Json, members: Json[]): number | null {
  if (family.ownerId === uid) return null;
  const me = members.find((m) => m.userId === uid || m._id === uid);
  if (!me || me.role === "owner" || me.historyFrom === "all") return null;
  const joined = me.joinedAt ? Date.parse(String(me.joinedAt)) / 1000 : 0;
  return joined && joined >= HISTORY_RULE_START ? joined : null;
}

/* ------------------------------------------------------------- the facts */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Months the question is about (YYYY-MM, max 3). Month names without a year mean the latest one up to now. */
export function monthsAsked(question: string, monthKey: string): string[] {
  const q = question.toLowerCase();
  const out: string[] = [];
  const add = (mk: string) => {
    if (!out.includes(mk)) out.push(mk);
  };
  for (const m of q.matchAll(/\b(20\d{2})[-/.](\d{1,2})\b/g)) {
    const mm = Number(m[2]);
    if (mm >= 1 && mm <= 12) add(`${m[1]}-${String(mm).padStart(2, "0")}`);
  }
  const [cy, cm] = monthKey.split("-").map(Number);
  const re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s*,?\s*(20\d{2}))?/g;
  for (const m of q.matchAll(re)) {
    const idx = MONTHS.indexOf(m[1]!.slice(0, 3));
    if (idx < 0) continue;
    const year = m[2] ? Number(m[2]) : idx + 1 > cm! ? cy! - 1 : cy!;
    add(`${year}-${String(idx + 1).padStart(2, "0")}`);
  }
  if (/last month|previous month|gatha nela|poyina nela|last nela|mundhu nela|munde nela/.test(q)) add(shiftMonth(monthKey, -1));
  if (/this month|ee nela|e nela|current month/.test(q)) add(monthKey);
  return out.slice(0, 3);
}

async function buildFacts(token: string, uid: string, today: string, question = "", earlier: string[] = []) {
  const monthKey = today.slice(0, 7);
  const uidValue = { stringValue: uid };
  const [expRows, budgetRows, incomeRows, familyRows] = await Promise.all([
    runQuery(token, "", "expenses", { field: "userId", op: "EQUAL", value: uidValue }),
    runQuery(token, "", "budgets", { field: "userId", op: "EQUAL", value: uidValue }),
    runQuery(token, "", "monthlyIncome", { field: "userId", op: "EQUAL", value: uidValue }),
    runQuery(token, "", "families", { field: "memberIds", op: "ARRAY_CONTAINS", value: uidValue }),
  ]);
  const all = expRows.map(toExpense);
  const main = all.filter((e) => !e.isBudgetExpense); // home + expenses pages exclude budget items
  const budgetItems = all.filter((e) => e.isBudgetExpense);
  const incomeFor = (mk: string) =>
    Number(incomeRows.find((r) => r.month === mk)?.amount) || 0;
  const budgetFor = (mk: string) => Number(budgetRows.find((r) => r.month === mk)?.budget) || 0;

  const monthMain = main.filter((e) => inMonth(e, monthKey));
  const spent = sumAmount(monthMain);
  const income = incomeFor(monthKey);
  const prevKey = shiftMonth(monthKey, -1);
  const prevSpent = sumAmount(main.filter((e) => inMonth(e, prevKey)));

  const trend = Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey, i - 5)).map((mk) => ({
    month: monthName(mk),
    spent: Math.round(sumAmount(main.filter((e) => inMonth(e, mk)))),
    income: incomeFor(mk),
  }));

  const dayOfMonth = Number(today.slice(8, 10));
  const daily = Array.from({ length: dayOfMonth }, (_, i) => {
    const iso = `${monthKey}-${String(i + 1).padStart(2, "0")}`;
    return { day: String(i + 1), amount: Math.round(sumAmount(monthMain.filter((e) => e.date === iso))) };
  });
  const weekFrom = shiftDay(today, -6);

  const budget = budgetFor(monthKey);
  const budgetSpent = sumAmount(budgetItems.filter((e) => inMonth(e, monthKey)));

  // a follow-up without a month ("aa nela lo food entha?") keeps the month of the previous question
  let asked = monthsAsked(question, monthKey);
  for (const t of [...earlier].reverse()) {
    if (asked.length) break;
    asked = monthsAsked(t, monthKey);
  }
  const focusKey = asked[0] ?? monthKey;
  const lite = (e: Expense) => ({ title: e.title, amount: e.amount, category: e.category, date: e.date });
  const byDate = (a: Expense, b: Expense) => b.date.localeCompare(a.date);

  /** Everything about one month: regular expenses (Home/Expenses pages) and Budget-page expenses kept separate. */
  const monthDetail = (mk: string) => {
    const reg = main.filter((e) => inMonth(e, mk));
    const bud = budgetItems.filter((e) => inMonth(e, mk));
    const regSpent = sumAmount(reg);
    const inc = incomeFor(mk);
    const bAmt = budgetFor(mk);
    const bSpent = sumAmount(bud);
    return {
      month: monthName(mk),
      regularExpenses: {
        spent: Math.round(regSpent),
        income: inc,
        balance: Math.round(inc - regSpent),
        incomeUse: incomeStatus(regSpent, inc),
        count: reg.length,
        categories: categoryTotals(reg),
        items: [...reg].sort(byDate).slice(0, 60).map(lite),
      },
      budgetPage: {
        budget: bAmt,
        spent: Math.round(bSpent),
        remaining: Math.round(bAmt - bSpent),
        status: budgetStatus(bSpent, bAmt),
        count: bud.length,
        categories: categoryTotals(bud),
        items: [...bud].sort(byDate).slice(0, 60).map(lite),
      },
    };
  };

  // one line per month that has any data, newest first (max 12)
  const keys = new Set<string>([
    ...all.map((e) => e.budgetMonth || e.date?.slice(0, 7)).filter(Boolean),
    ...budgetRows.map((r) => String(r.month ?? "")),
    ...incomeRows.map((r) => String(r.month ?? "")),
  ]);
  const monthsSummary = [...keys]
    .filter((k) => /^\d{4}-\d{2}$/.test(k) && k <= monthKey)
    .sort()
    .reverse()
    .slice(0, 36)
    .map((mk) => {
      const reg = main.filter((e) => inMonth(e, mk));
      const bud = budgetItems.filter((e) => inMonth(e, mk));
      return {
        month: monthName(mk),
        regularSpent: Math.round(sumAmount(reg)),
        regularCount: reg.length,
        income: incomeFor(mk),
        regularCategories: categoryTotals(reg),
        budget: budgetFor(mk),
        budgetSpent: Math.round(sumAmount(bud)),
        budgetCount: bud.length,
        budgetCategories: categoryTotals(bud),
      };
    });
  const years = [...new Set(all.map((e) => e.date?.slice(0, 4)).filter(Boolean))].sort().reverse();
  const yearsSummary = years.map((y) => {
    const reg = main.filter((e) => e.date.startsWith(y));
    const bud = budgetItems.filter((e) => e.date.startsWith(y));
    return {
      year: y,
      regularSpent: Math.round(sumAmount(reg)),
      regularCategories: categoryTotals(reg),
      budgetSpent: Math.round(sumAmount(bud)),
      budgetCategories: categoryTotals(bud),
    };
  });
  // every record, compact "date | title | category | amount", newest first (lookup only; totals are precomputed above)
  const row = (e: Expense) => `${e.date} | ${e.title} | ${e.category} | ${e.amount}`;

  const families = await Promise.all(
    familyRows.slice(0, 8).map(async (f) => {
      // Late joiners do not see expenses added before they joined (src/lib/family-history.ts).
      // The rules let them ask only for `createdAt >= joinedAt` (their own row's exact value).
      const memberRows = f.ownerId === uid ? [] : await runQuery(token, `/families/${f._id}`, "members").catch(() => []);
      const cutoff = historyCutoffServer(uid, f, memberRows);
      const joinedAt = memberRows.find((m) => m.userId === uid || m._id === uid)?.joinedAt;
      const rows =
        cutoff === null
          ? await runQuery(token, `/families/${f._id}`, "expenses").catch(() => [])
          : await runQuery(token, `/families/${f._id}`, "expenses", {
              field: "createdAt",
              op: "GREATER_THAN_OR_EQUAL",
              value: { timestampValue: String(joinedAt) },
            }).catch(() => []);
      const everything = rows.map(toExpense);
      const list = everything.filter((e) => inMonth(e, focusKey));
      const total = sumAmount(list);
      const mine = sumAmount(list.filter((e) => e.addedBy === uid));
      return {
        name: String(f.familyName ?? "Family"),
        month: monthName(focusKey),
        members: Array.isArray(f.memberIds) ? f.memberIds.length : 0,
        monthTotal: Math.round(total),
        yourShare: Math.round(mine),
        topCategories: categoryTotals(list).slice(0, 5),
        allTimeTotal: Math.round(sumAmount(everything)),
        records: [...everything]
          .sort(byDate)
          .slice(0, 400)
          .map((e) => `${row(e)} | ${e.addedBy === uid ? "you" : "member"}`),
      };
    }),
  );

  const facts = {
    today,
    currency: "INR",
    note: "Negative amounts are money received (profit/income entries); they reduce spending totals.",
    thisMonth: {
      month: monthName(monthKey),
      spent: Math.round(spent),
      income,
      balance: Math.round(income - spent),
      incomeUse: incomeStatus(spent, income),
      transactions: monthMain.length,
      averagePerDay: dayOfMonth ? Math.round(spent / dayOfMonth) : 0,
      categories: categoryTotals(monthMain),
      biggest: [...monthMain].sort((a, b) => b.amount - a.amount).slice(0, 5).map(lite),
    },
    today_spent: Math.round(sumAmount(main.filter((e) => e.date === today))),
    last7Days_spent: Math.round(sumAmount(main.filter((e) => e.date >= weekFrom && e.date <= today))),
    previousMonth: {
      month: monthName(prevKey),
      spent: Math.round(prevSpent),
      changePercent: prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null,
      categories: categoryTotals(main.filter((e) => inMonth(e, prevKey))).slice(0, 5),
    },
    last6Months: trend,
    monthlyBudget: {
      budget,
      spent: Math.round(budgetSpent),
      status: budgetStatus(budgetSpent, budget),
      categories: categoryTotals(budgetItems.filter((e) => inMonth(e, monthKey))).slice(0, 5),
    },
    families,
    recent: [...main].sort(byDate).slice(0, 15).map(lite),
    monthsWithData: monthsSummary,
    yearsWithData: yearsSummary,
    askedMonths: asked.map(monthDetail),
    budgetsSet: budgetRows.map((r) => ({ month: String(r.month), budget: Number(r.budget) || 0 })),
    incomesSet: incomeRows.map((r) => ({ month: String(r.month), income: Number(r.amount) || 0 })),
    allRegularExpenses: [...main].sort(byDate).slice(0, 1500).map(row),
    allBudgetExpenses: [...budgetItems].sort(byDate).slice(0, 1500).map(row),
    totalRecords: { regular: main.length, budget: budgetItems.length },
  };
  const focus = monthDetail(focusKey);
  const fdays = focusKey === monthKey ? dayOfMonth : daysIn(focusKey);
  const focusDaily = Array.from({ length: fdays }, (_, i) => {
    const iso = `${focusKey}-${String(i + 1).padStart(2, "0")}`;
    return { day: String(i + 1), amount: Math.round(sumAmount(main.filter((e) => e.date === iso))) };
  });
  const focusBudgetCats = focus.budgetPage.categories.filter((c) => c.value > 0);

  const charts: Record<Exclude<ChartKind, "none">, ChartPayload | null> = {
    category: focus.regularExpenses.categories.some((c) => c.value > 0)
      ? {
          kind: "pie",
          title: `${focus.month} by category`,
          data: focus.regularExpenses.categories.filter((c) => c.value > 0).slice(0, 6),
        }
      : focusBudgetCats.length
        ? { kind: "pie", title: `${focus.month} budget by category`, data: focusBudgetCats.slice(0, 6) }
        : null,
    trend: trend.some((t) => t.spent)
      ? { kind: "bar", title: "Spending, last 6 months", data: trend.map((t) => ({ name: t.month.split(" ")[0]!, value: t.spent })) }
      : null,
    daily: focusDaily.some((d) => d.amount)
      ? { kind: "bar", title: `Daily spending, ${focus.month}`, data: focusDaily.map((d) => ({ name: d.day, value: d.amount })) }
      : null,
    budget:
      focus.budgetPage.budget > 0
        ? {
            kind: "pie",
            title: `Budget ${focus.month}`,
            data: [
              { name: "Spent", value: Math.max(0, focus.budgetPage.spent) },
              { name: "Remaining", value: Math.max(focus.budgetPage.remaining, 0) },
            ],
          }
        : focusBudgetCats.length
          ? { kind: "pie", title: `${focus.month} budget by category`, data: focusBudgetCats.slice(0, 6) }
          : null,
    family: families.some((f) => f.monthTotal > 0)
      ? { kind: "bar", title: `Family spending, ${focus.month}`, data: families.map((f) => ({ name: f.name, value: f.monthTotal })) }
      : null,
  };
  return { facts, charts };
}

/* ------------------------------------------------------- answer builders */

const NL = String.fromCharCode(10);
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function guessChart(q: string): ChartKind {
  const s = q.toLowerCase();
  if (/famil|group|kutumb/.test(s)) return "family";
  if (/budget/.test(s)) return "budget";
  if (/categor|where|ekkada|enduku|breakdown|split/.test(s)) return "category";
  if (/daily|day|roju|week|vaaram/.test(s)) return "daily";
  if (/trend|compare|last month|previous|months|6 month|six month|nelalu|gatha nela/.test(s)) return "trend";
  return "category";
}

function fallbackAnswer(facts: Awaited<ReturnType<typeof buildFacts>>["facts"], q: string) {
  const t = facts.thisMonth;
  const kind = guessChart(q);
  const lines: string[] = [];
  const a = facts.askedMonths[0];
  if (a) {
    const r = a.regularExpenses;
    const b = a.budgetPage;
    lines.push(`${a.month}: regular expenses ${inr(r.spent)} (${r.count} entries).`);
    if (b.count || b.budget) lines.push(`Budget page: ${inr(b.spent)} spent in ${b.count} entries${b.budget ? ` of a ${inr(b.budget)} budget` : ""}.`);
    const items = (/budget/i.test(q) ? b.items : r.items).slice(0, 10);
    if (items.length) lines.push(items.map((e) => `• ${e.date} ${e.title} ${inr(e.amount)}`).join(NL));
    return { answer: lines.join(NL), chart: kind };
  }
  lines.push(`In ${t.month} you have spent ${inr(t.spent)} across ${t.transactions} expenses.`);
  if (t.income > 0) lines.push(`That is ${t.incomeUse.percent}% of your ${inr(t.income)} income, leaving ${inr(t.balance)}.`);
  if (t.categories[0]) lines.push(`Your biggest category is ${t.categories[0].name} at ${inr(t.categories[0].value)}.`);
  if (facts.previousMonth.changePercent !== null) {
    const c = facts.previousMonth.changePercent;
    lines.push(`Compared with ${facts.previousMonth.month}, spending is ${c >= 0 ? "up" : "down"} ${Math.abs(c)}%.`);
  }
  if (kind === "budget" && facts.monthlyBudget.budget > 0) {
    lines.push(`Budget: ${inr(facts.monthlyBudget.spent)} of ${inr(facts.monthlyBudget.budget)} used (${facts.monthlyBudget.status.percent}%).`);
  }
  if (kind === "family" && facts.families.length) {
    lines.push(facts.families.map((f) => `${f.name}: ${inr(f.monthTotal)} this month, your share ${inr(f.yourShare)}.`).join(" "));
  }
  return { answer: lines.join(" "), chart: kind };
}

const SYSTEM = `You are Dream AI, the friendly money assistant inside the Dream Pocket expense app (India, amounts in ₹).
The FACTS JSON holds ALL of this user's data from the app:
- "Regular" expenses = what the Home and Expenses pages show. "Budget" expenses = entries added on the Budget page (separate monthly budget). When the user says "budget lo" they mean budget expenses.
- thisMonth / previousMonth / monthlyBudget = the current month. askedMonths = full detail (totals, categories, every item) for the month(s) the user is asking about. monthsWithData / yearsWithData = precomputed totals and category totals for every month and year. budgetsSet / incomesSet = budget and income amounts set per month.
- allRegularExpenses / allBudgetExpenses = every record as "date | title | category | amount", newest first. families = family groups with their records ("you" or "member").
Rules:
- Answer ONLY from FACTS. Never invent numbers, dates, items or people. If something truly is not in FACTS, say so briefly.
- For totals ALWAYS use the precomputed numbers (askedMonths, monthsWithData, yearsWithData, thisMonth). Use the record lists to find or list specific items, dates and titles; only add records yourself when no total exists, and then double-check.
- Negative amounts are money received (profit/income entries); they reduce spending totals.
- When the user asks for a month's expenses, list the items (date, title, amount), up to 15, then the total; say how many more if there are more.
- Format money like ₹12,500 and dates like 5 Nov 2026. Be clear and practical. Plain text, no markdown tables or headings; "•" bullets are fine.
- Reply in the same language style the user writes in (English, or Telugu written in English letters).
- You are read-only: you cannot add, edit or delete anything yet. If asked to, say that is coming soon and tell them where in the app to do it.
- Pick one chart that best supports the answer: "category" (asked month by category), "trend" (last 6 months), "daily" (asked month day by day), "budget" (asked month's budget), "family" (family groups), or "none".`;

/** App languages (Settings > Language) by code; Dream AI replies in the chosen one. */
const LANG_NAMES: Record<string, string> = {
  te: "Telugu", hi: "Hindi", ta: "Tamil", kn: "Kannada", ml: "Malayalam", mr: "Marathi", bn: "Bengali",
  gu: "Gujarati", pa: "Punjabi", ur: "Urdu", es: "Spanish", fr: "French", de: "German", pt: "Portuguese",
  ar: "Arabic", zh: "Simplified Chinese", ja: "Japanese", ru: "Russian", id: "Indonesian",
};

function languageRule(lang: unknown) {
  const name = typeof lang === "string" ? LANG_NAMES[lang] : undefined;
  if (!name) return "";
  return `
- The user chose ${name} as the app language: reply in ${name}, in its own script, unless the user clearly writes in another language (then match them). Keep amounts as ₹12,500 with these digits; keep expense titles and category names as they appear in FACTS.`;
}

/** Backups when the main model is busy (Google answers 503 "overloaded" at peak times); same list as api/voice-expense.ts. */
const FALLBACK_MODELS = ["gemini-3-flash-preview", "gemini-flash-latest", "gemini-flash-lite-latest"];

/** Thinking off/minimal so answers come fast: 3.1 Flash-Lite takes a 0 budget, other Gemini 3 models a
 *  "minimal" level, the -latest aliases nothing (thinkingBudget 0 makes them answer 400). */
function thinkingFor(model: string): Json {
  if (model.includes("flash-lite") && model.startsWith("gemini-3")) return { thinkingBudget: 0 };
  if (model.startsWith("gemini-3")) return { thinkingLevel: "minimal" };
  return {};
}
/** Busy / rate-limited / server-side errors: worth trying again or on another model. */
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

type AiAnswer = { answer: string; chart: ChartKind; model: string };

/**
 * Asks Gemini inside one 20 s budget, like voice entry: the main model (one quick second try when
 * Google says it is busy), then ALL backup models at the same time; the first good answer wins and
 * the others are cancelled. Null when every model failed (the handler then answers from the app's
 * own numbers). `why` (logs only) lists every attempt.
 */
async function askGemini(question: string, history: { role: string; text: string }[], facts: unknown, lang?: unknown) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const primary = process.env.DREAM_AI_MODEL || "gemini-3.1-flash-lite";
  const contents = [
    ...history.map((h) => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text }] })),
    { role: "user", parts: [{ text: `FACTS:
${JSON.stringify(facts)}

QUESTION: ${question}` }] },
  ];
  const system = SYSTEM + languageRule(lang);
  const deadline = Date.now() + 20_000;
  const tried: string[] = [];

  /** One call; throws "busy" (retry/backup worth it) or "failed". */
  async function attempt(model: string, ms: number, outer?: AbortSignal): Promise<AiAnswer> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(1000, ms));
    const stop = () => ctrl.abort();
    outer?.addEventListener("abort", stop);
    const thinking = thinkingFor(model);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key! },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 1500,
            ...(Object.keys(thinking).length ? { thinkingConfig: thinking } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                answer: { type: "STRING" },
                chart: { type: "STRING", enum: ["category", "trend", "daily", "budget", "family", "none"] },
              },
              required: ["answer", "chart"],
            },
          },
        }),
      });
      if (!res.ok) {
        tried.push(`${model} ${res.status}`);
        throw new Error(RETRYABLE.has(res.status) ? "busy" : "failed");
      }
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      };
      const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      let parsed: { answer?: string; chart?: ChartKind };
      try {
        parsed = JSON.parse(text) as { answer?: string; chart?: ChartKind };
      } catch {
        tried.push(`${model} parse ${body.candidates?.[0]?.finishReason ?? "none"}`);
        throw new Error("failed");
      }
      if (!parsed.answer) {
        tried.push(`${model} empty`);
        throw new Error("failed");
      }
      return { answer: parsed.answer.trim(), chart: (parsed.chart ?? "none") as ChartKind, model };
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === "busy" || msg === "failed") throw err;
      const aborted = (err as Error).name === "AbortError";
      if (!outer?.aborted) tried.push(aborted ? `${model} timeout` : `${model} fetch ${(err as Error).name}`);
      // A timeout or network error on one model says nothing about the others.
      throw new Error("busy");
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener("abort", stop);
    }
  }

  // 1. Main model, plus one quick second try if Google says it is busy.
  for (let i = 0; i < 2; i++) {
    const left = deadline - Date.now();
    if (left < 2000) break;
    try {
      return await attempt(primary, Math.min(left, i === 0 ? 10_000 : 4000));
    } catch (err) {
      if ((err as Error).message !== "busy") break;
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  // 2. Every backup model at once; first good answer wins, the rest are cancelled.
  const left = deadline - Date.now();
  const backups = FALLBACK_MODELS.filter((m) => m !== primary);
  if (left >= 1500 && backups.length) {
    const race = new AbortController();
    try {
      const won = await Promise.any(backups.map((m) => attempt(m, left, race.signal)));
      race.abort();
      if (tried.length) console.warn("dream-ai answered by backup", won.model, "after", tried.join(", "));
      return won;
    } catch {
      /* all failed */
    }
  }
  console.error("dream-ai gemini failed:", tried.join(", ") || "no attempt");
  return null;
}

/* ---------------------------------------------------------------- handler */

export async function POST(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const uid = token ? await verifyIdToken(token) : null;
  if (!uid) return json({ error: "Please sign in again." }, 401);

  let body: Json;
  try {
    body = (await request.json()) as Json;
  } catch {
    return json({ error: "Bad request." }, 400);
  }
  const question = String(body.question ?? "").trim().slice(0, 500);
  if (!question) return json({ error: "Ask a question." }, 400);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today))
    ? String(body.today)
    : new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10); // IST fallback
  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-6)
    .map((h) => ({ role: String((h as Json).role), text: String((h as Json).text ?? "").slice(0, 800) }))
    .filter((h) => h.text);

  let built: Awaited<ReturnType<typeof buildFacts>>;
  try {
    built = await buildFacts(token, uid, today, question, history.filter((h) => h.role === "user").map((h) => h.text));
  } catch (err) {
    if (err instanceof FirestoreDenied) return json({ error: "Please verify your email and sign in again." }, 403);
    return json({ error: "Could not read your data right now. Try again." }, 502);
  }

  const ai = await askGemini(question, history, built.facts, body.lang);
  const result = ai ?? fallbackAnswer(built.facts, question);
  const chart = result.chart !== "none" ? built.charts[result.chart] ?? null : null;
  return json({ answer: result.answer, chart, source: ai ? "ai" : "app", ...(ai ? { model: ai.model } : {}) });
}

export function GET(): Response {
  return json({ ok: true, service: "dream-ai" });
}
