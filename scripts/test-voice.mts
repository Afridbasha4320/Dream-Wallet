// Voice expense entry checks (server-side cleaning of the AI reply + handler guards).
// Run: node --experimental-transform-types scripts/test-voice.mts
import { normalizeVoiceResult, POST } from "../api/voice-expense.ts";
import { appendText, joinResults, speechLang } from "../src/lib/speech.ts";
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

const cats = ["Food", "Groceries", "Travel", "Shopping", "Bills", "Healthcare", "Education", "Entertainment", "Home", "EMI", "Utilities", "Other", "Petrol"];
const ctx = { today: "2026-12-07", defaultDate: "2026-12-07", categories: cats, budget: false };
const item = (over: Record<string, unknown>) => ({ name: "Bus", amount: 150, amountClear: true, category: "Travel", customCategory: "", date: "2026-12-07", dateClear: true, paymentType: "", upiApp: "", notes: "", kind: "expense", ...over });
const one = (over: Record<string, unknown>, c = ctx) => normalizeVoiceResult({ transcript: " x ", language: "te", languageName: "Telugu", question: "", expenses: [item(over)] }, c).expenses[0];

// amounts: never guessed
eq("amount kept", one({}).amount, 150);
eq("amount unclear -> null", one({ amountClear: false }).amount, null);
eq("amount 0 -> null", one({ amount: 0 }).amount, null);
eq("amount negative -> null", one({ amount: -5 }).amount, null);
eq("amount string number", one({ amount: "180" }).amount, 180);
eq("amount rounded to paise", one({ amount: 99.999 }).amount, 100);
eq("amount absurd -> null", one({ amount: 1e12 }).amount, null);

// dates
eq("no date said -> default, dateSaid false", [one({ date: "" }).date, one({ date: "" }).dateSaid], ["2026-12-07", false]);
eq("budget default date used", one({ date: "" }, { ...ctx, defaultDate: "2026-11-01" }).date, "2026-11-01");
eq("yesterday kept", one({ date: "2026-12-06" }).date, "2026-12-06");
eq("unclear date -> null (ask)", one({ date: "2026-12-06", dateClear: false }).date, null);
eq("impossible date -> null", one({ date: "2026-02-30" }).date, null);
eq("garbage date -> null", one({ date: "yesterday" }).date, null);
eq("far away year -> null", one({ date: "2019-12-06" }).date, null);

// categories: only the app's own
eq("category exact", one({ category: "Travel" }).category, "Travel");
eq("category case fixed", one({ category: "groceries" }).category, "Groceries");
eq("user's custom category", one({ category: "petrol" }).category, "Petrol");
eq("unknown -> Other + custom", [one({ category: "Gym" }).category, one({ category: "Gym" }).customCategory], ["Other", "Gym"]);
eq("Other with custom", [one({ category: "Other", customCategory: "Gifts" }).category, one({ category: "Other", customCategory: "Gifts" }).customCategory], ["Other", "Gifts"]);
eq("Other custom that is a real category", one({ category: "Other", customCategory: "food" }).category, "Food");
eq("Other without custom stays empty (form asks)", one({ category: "Other", customCategory: "" }).customCategory, "");

// payment
eq("no payment said -> null", one({}).paymentType, null);
eq("cash", one({ paymentType: "cash" }).paymentType, "Cash");
eq("card alone = Debit Card", one({ paymentType: "card" }).paymentType, "Debit Card");
eq("gpay -> UPI + Google Pay", [one({ upiApp: "gpay" }).paymentType, one({ upiApp: "gpay" }).upiApp], ["UPI", "Google Pay"]);
eq("unknown payment ignored", one({ paymentType: "bitcoin" }).paymentType, null);
eq("upi app dropped when paid by cash", one({ paymentType: "Cash", upiApp: "PhonePe" }).upiApp, null);

// names, notes, kind
eq("short name -> category", one({ name: "" }).title, "Travel");
eq("Telugu name kept", one({ name: "బస్ టికెట్" }).title, "బస్ టికెట్");
eq("name trimmed to 60", one({ name: "x".repeat(80) }).title.length, 60);
eq("profit only on budget page", [one({ kind: "profit" }).kind, one({ kind: "profit" }, { ...ctx, budget: true }).kind], ["expense", "profit"]);

// lists
const many = normalizeVoiceResult({ expenses: [item({ name: "Breakfast", amount: 100, category: "Food" }), item({ name: "Bus", amount: 150 })] }, ctx);
eq("two expenses from one sentence", many.expenses.map((e) => [e.title, e.amount]), [["Breakfast", 100], ["Bus", 150]]);
eq("empty item dropped", normalizeVoiceResult({ expenses: [item({ name: "", category: "Other", amount: 0 })] }, ctx).expenses.length, 0);
eq("max 10 items", normalizeVoiceResult({ expenses: Array.from({ length: 14 }, () => item({})) }, ctx).expenses.length, 10);
eq("junk reply is safe", normalizeVoiceResult("oops", ctx), { transcript: "", language: "", languageName: "", question: "", expenses: [] });
eq("transcript trimmed, kept as said", normalizeVoiceResult({ transcript: "  ఈరోజు 150  " }, ctx).transcript, "ఈరోజు 150");

// handler guards (no network: they fail before any Gemini call)
const req = (body: unknown, auth = "") => new Request("http://x/api/voice-expense", { method: "POST", headers: auth ? { authorization: auth } : {}, body: JSON.stringify(body) });
eq("no token -> 401", (await POST(req({ text: "100 food" }))).status, 401);
eq("bad token -> 401", (await POST(req({ text: "100 food" }, "Bearer a.b.c"))).status, 401);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
