// Bill scanner checks: server-side cleaning of the AI's reading of a bill photo (no network, fake Gemini outputs).
// Run: node --experimental-transform-types scripts/test-receipt.mts
import { normalizeReceiptResult, POST } from "../api/voice-expense.ts";
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

const cats = ["Food", "Groceries", "Travel", "Shopping", "Bills", "Healthcare", "Education", "Entertainment", "Home", "EMI", "Utilities", "Other", "Petrol"];
const ctx = { today: "2026-12-08", defaultDate: "2026-12-08", categories: cats, budget: false };
const bill = (over: Record<string, unknown>) => ({ name: "D-Mart Kukatpally", amount: 1245.5, amountClear: true, category: "Groceries", customCategory: "", date: "2026-12-05", dateClear: true, paymentType: "", upiApp: "", notes: "Rice 5 kg, oil 1 L", ...over });
const read = (over: Record<string, unknown>, top: Record<string, unknown> = {}, c = ctx) => normalizeReceiptResult({ isBill: true, question: "", expenses: [bill(over)], ...top }, c);
const one = (over: Record<string, unknown>, c = ctx) => read(over, {}, c).expenses[0]!;

// a normal bill
const r = read({});
eq("one expense", r.expenses.length, 1);
eq("merchant -> title", r.expenses[0]!.title, "D-Mart Kukatpally");
eq("grand total kept", r.expenses[0]!.amount, 1245.5);
eq("bill date kept", [r.expenses[0]!.date, r.expenses[0]!.dateSaid], ["2026-12-05", true]);
eq("category kept", r.expenses[0]!.category, "Groceries");
eq("notes kept", r.expenses[0]!.notes, "Rice 5 kg, oil 1 L");
eq("transcript says the shop", r.transcript, "Bill from D-Mart Kukatpally");
eq("no question when all read", r.question, "");
eq("never a profit", one({ kind: "profit" }, { ...ctx, budget: true }).kind, "expense");
eq("only the first of several", read({}, { expenses: [bill({}), bill({ name: "Second" })] }).expenses.length, 1);

// amount: never guessed
eq("amount string with digits", one({ amount: "560" }).amount, 560);
eq("rounded to paise", one({ amount: 99.999 }).amount, 100);
eq("amount unclear -> null", one({ amountClear: false }).amount, null);
eq("amount 0 -> null", one({ amount: 0 }).amount, null);
eq("amount unclear -> question", read({ amountClear: false }).question, "Could not read the total on this bill. Please type the amount.");
eq("model question wins", read({ amountClear: false }, { question: "The total is cut off." }).question, "The total is cut off.");

// date: null when missing / unreadable / future (the app keeps its own date and asks to check)
eq("no date printed -> null", [one({ date: "" }).date, one({ date: "" }).dateSaid], [null, false]);
eq("unreadable date -> null", one({ dateClear: false }).date, null);
eq("impossible date -> null", one({ date: "2026-02-30" }).date, null);
eq("garbage date -> null", one({ date: "05/12/26" }).date, null);
eq("future date (day/month swap) -> null", one({ date: "2026-12-20" }).date, null);
eq("tomorrow allowed (time zones)", one({ date: "2026-12-09" }).date, "2026-12-09");
eq("old bill from last year kept", one({ date: "2025-12-31" }).date, "2025-12-31");
eq("very old bill -> null", one({ date: "2023-01-10" }).date, null);

// category: only the app's own
eq("category case fixed", one({ category: "food" }).category, "Food");
eq("user's custom category", one({ category: "petrol" }).category, "Petrol");
eq("unknown -> Other + custom", [one({ category: "Gym" }).category, one({ category: "Gym" }).customCategory], ["Other", "Gym"]);
eq("Other + custom", [one({ category: "Other", customCategory: "Gifts" }).category, one({ category: "Other", customCategory: "Gifts" }).customCategory], ["Other", "Gifts"]);

// payment
eq("UPI app on bill", [one({ paymentType: "UPI", upiApp: "gpay" }).paymentType, one({ paymentType: "UPI", upiApp: "gpay" }).upiApp], ["UPI", "Google Pay"]);
eq("app alone -> UPI", one({ upiApp: "PhonePe" }).paymentType, "UPI");
eq("card -> Debit Card", one({ paymentType: "card" }).paymentType, "Debit Card");
eq("credit card kept", one({ paymentType: "Credit Card" }).paymentType, "Credit Card");
eq("nothing printed -> null", one({}).paymentType, null);
eq("unknown payment -> null", one({ paymentType: "Sodexo" }).paymentType, null);

// name + notes
eq("no shop name -> category word", one({ name: "" }).title, "Groceries");
eq("no shop -> transcript 'Bill'", read({ name: "" }).transcript, "Bill");
eq("long notes cut to 120", one({ notes: "x".repeat(300) }).notes.length, 120);
eq("long name cut to 60", one({ name: "A".repeat(90) }).title.length, 60);

// not a bill / nothing usable
const empty = (raw: unknown) => { const x = normalizeReceiptResult(raw, ctx); return [x.expenses.length, x.question]; };
const NO_BILL = "This photo does not look like a bill. Please take a clear photo of the whole bill.";
eq("isBill false -> empty + question", empty({ isBill: false, question: "", expenses: [] }), [0, NO_BILL]);
eq("isBill false ignores stray items", empty({ isBill: false, question: "", expenses: [bill({})] }), [0, NO_BILL]);
eq("model's reason kept", empty({ isBill: false, question: "This is a selfie, not a bill.", expenses: [] }), [0, "This is a selfie, not a bill."]);
eq("no expenses -> empty", empty({ isBill: true, question: "", expenses: [] }), [0, NO_BILL]);
eq("null reply -> empty", empty(null), [0, NO_BILL]);
eq("garbage reply -> empty", empty("not json"), [0, NO_BILL]);
eq("item with nothing usable -> empty", empty({ isBill: true, expenses: [{ name: "", amount: 0, amountClear: false, category: "", date: "" }] }), [0, NO_BILL]);

// handler guard (no network: no token -> 401 before anything else)
const res = await POST(new Request("http://x/api/voice-expense", { method: "POST", body: JSON.stringify({ mode: "receipt", image: { data: "AAAA", mime: "image/jpeg" } }) }));
eq("receipt without sign-in -> 401", res.status, 401);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
