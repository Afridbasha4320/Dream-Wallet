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
 * Env: GEMINI_API_KEY (server only), DREAM_AI_MODEL (default gemini-3.1-flash-lite).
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
const inMonth = (e: Expense, monthKey: string) => e.date?.slice(0, 7) === monthKey;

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
  isBudgetExpense: Boolean(r.isBudgetExpense),
  addedBy: r.addedBy ? String(r.addedBy) : undefined,
});

/* ------------------------------------------------------------- the facts */

async function buildFacts(token: string, uid: string, today: string) {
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

  const families = await Promise.all(
    familyRows.slice(0, 8).map(async (f) => {
      const rows = await runQuery(token, `/families/${f._id}`, "expenses").catch(() => []);
      const list = rows.map(toExpense).filter((e) => inMonth(e, monthKey));
      const total = sumAmount(list);
      const mine = sumAmount(list.filter((e) => e.addedBy === uid));
      return {
        name: String(f.familyName ?? "Family"),
        members: Array.isArray(f.memberIds) ? f.memberIds.length : 0,
        monthTotal: Math.round(total),
        yourShare: Math.round(mine),
        topCategories: categoryTotals(list).slice(0, 3),
      };
    }),
  );

  const lite = (e: Expense) => ({ title: e.title, amount: e.amount, category: e.category, date: e.date });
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
    recent: [...main].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).map(lite),
  };

  const charts: Record<Exclude<ChartKind, "none">, ChartPayload | null> = {
    category: facts.thisMonth.categories.some((c) => c.value > 0)
      ? {
          kind: "pie",
          title: `${facts.thisMonth.month} by category`,
          data: facts.thisMonth.categories.filter((c) => c.value > 0).slice(0, 6),
        }
      : null,
    trend: trend.some((t) => t.spent)
      ? { kind: "bar", title: "Spending, last 6 months", data: trend.map((t) => ({ name: t.month.split(" ")[0]!, value: t.spent })) }
      : null,
    daily: daily.some((d) => d.amount)
      ? { kind: "bar", title: `Daily spending, ${facts.thisMonth.month}`, data: daily.map((d) => ({ name: d.day, value: d.amount })) }
      : null,
    budget:
      budget > 0
        ? {
            kind: "pie",
            title: `Budget ${facts.thisMonth.month}`,
            data: [
              { name: "Spent", value: Math.max(0, Math.round(budgetSpent)) },
              { name: "Remaining", value: Math.round(Math.max(budget - budgetSpent, 0)) },
            ],
          }
        : null,
    family: families.some((f) => f.monthTotal > 0)
      ? { kind: "bar", title: `Family spending, ${facts.thisMonth.month}`, data: families.map((f) => ({ name: f.name, value: f.monthTotal })) }
      : null,
  };
  return { facts, charts };
}

/* ------------------------------------------------------- answer builders */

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
Rules:
- Answer ONLY from the FACTS JSON. Never invent numbers, dates, merchants or people. If the facts do not contain the answer, say so briefly and suggest what the user can check in the app.
- Use the numbers exactly as given (they were calculated by the app). Format money like ₹12,500.
- Be short: 2-5 sentences, warm and practical. Plain text, no markdown tables, no headings. You may use "•" bullets.
- Reply in the same language style the user writes in (English, or Telugu written in English letters).
- You are read-only: you cannot add, edit or delete anything yet. If asked to, say that is coming soon and tell them where in the app to do it.
- Pick one chart that best supports the answer: "category" (this month by category), "trend" (last 6 months), "daily" (this month day by day), "budget" (monthly budget used), "family" (family groups), or "none".`;

async function askGemini(question: string, history: { role: string; text: string }[], facts: unknown) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.DREAM_AI_MODEL || "gemini-3.1-flash-lite";
  const contents = [
    ...history.map((h) => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text }] })),
    { role: "user", parts: [{ text: `FACTS:\n${JSON.stringify(facts)}\n\nQUESTION: ${question}` }] },
  ];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents,
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 700,
            thinkingConfig: { thinkingBudget: 0 },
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
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const parsed = JSON.parse(text) as { answer?: string; chart?: ChartKind };
    if (!parsed.answer) return null;
    return { answer: parsed.answer.trim(), chart: (parsed.chart ?? "none") as ChartKind };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
    built = await buildFacts(token, uid, today);
  } catch (err) {
    if (err instanceof FirestoreDenied) return json({ error: "Please verify your email and sign in again." }, 403);
    return json({ error: "Could not read your data right now. Try again." }, 502);
  }

  const ai = await askGemini(question, history, built.facts);
  const result = ai ?? fallbackAnswer(built.facts, question);
  const chart = result.chart !== "none" ? built.charts[result.chart] ?? null : null;
  return json({ answer: result.answer, chart, source: ai ? "ai" : "app" });
}

export function GET(): Response {
  return json({ ok: true, service: "dream-ai" });
}
