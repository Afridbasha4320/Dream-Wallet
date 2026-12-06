// Travel Tracker + family chat + push dedupe checks. Run: node --experimental-transform-types scripts/test-travel.mts
import * as T from "../src/lib/travel.ts";
import * as C from "../src/lib/family-chat.ts";
import * as H from "../src/lib/family-history.ts";
import { travelNotices, mondayOf, uniqueDevices } from "../api/cron/notify.ts";
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
eq("weekStart Sunday", T.weekStart("2026-12-06"), "2026-11-30");
eq("weekStart Monday", T.weekStart("2026-12-07"), "2026-12-07");
eq("weekStart Wed", T.weekStart("2026-12-02"), "2026-11-30");
eq("weekLabel cross-month", T.weekLabel("2026-11-30"), "30 Nov – 6 Dec");
eq("weekLabel same month", T.weekLabel("2026-12-07"), "7–13 Dec");
eq("weekLabel year end", T.weekLabel("2026-12-28"), "28 Dec – 3 Jan");
const ex = [
  { id: "a", date: "2026-12-01", amount: 200, addedBy: "u1", travel: true, createdAt: { seconds: 10 } },
  { id: "b", date: "2026-12-01", amount: 100, addedBy: "u2", travel: true, createdAt: { seconds: 5 } },
  { id: "c", date: "2026-12-03", amount: "450", addedBy: "u1", travel: true, createdAt: { seconds: 1 } },
  { id: "n", date: "2026-12-03", amount: 999, addedBy: "u1" }, // not travel: ignored
  { id: "d", date: "2026-12-08", amount: 300, addedBy: "u1", travel: true },
];
let w = T.buildWeeks(ex, {}, "2026-12-09");
eq("two weeks newest first", w.map(x => x.id), ["2026-12-07", "2026-11-30"]);
const w1 = w[1];
eq("week total ignores non-travel", w1.total, 750);
eq("item order (date, then added)", w1.items.map(x => x.id), ["b", "a", "c"]);
eq("running", [...w1.running.values()], [100, 300, 750]);
eq("days", w1.days, [{ date: "2026-12-01", total: 300, count: 2 }, { date: "2026-12-03", total: 450, count: 1 }]);
eq("per member", w1.perMember, [{ uid: "u1", total: 650 }, { uid: "u2", total: 100 }]);
eq("ended past week pending", w1.status, "pending");
eq("current week open", w[0].status, "open");
const pay = T.applyPayment(null, w1.unpaid, "sir", "2026-12-08T10:00:00Z")!;
eq("payment full amount", pay.payment.amount, 750);
eq("payment perMember", pay.payment.perMember, { u2: 100, u1: 650 });
const doc = { paidIds: pay.paidIds, payments: pay.payments };
eq("duplicate confirm pays nothing", T.applyPayment(doc, w1.unpaid, "sir", "x"), null);
w = T.buildWeeks(ex, { "2026-11-30": doc }, "2026-12-09");
eq("paid week status", w[1].status, "paid");
eq("paid week unpaid 0", w[1].unpaidTotal, 0);
const late = [...ex, { id: "e", date: "2026-12-02", amount: 50, addedBy: "u1", travel: true }];
w = T.buildWeeks(late, { "2026-11-30": doc }, "2026-12-09");
eq("late item: status late", w[1].status, "late");
eq("late item: paid amount unchanged", w[1].paidTotal, 750);
eq("late item pending 50", w[1].unpaidTotal, 50);
const pay2 = T.applyPayment(doc, w[1].unpaid, "sir", "y")!;
eq("second payment only the late item", [pay2.payment.amount, pay2.payment.ids], [50, ["e"]]);
eq("guard blocks member in paid week", typeof T.dateGuard("2026-12-02", { "2026-11-30": doc }, false), "string");
eq("guard allows admin", T.dateGuard("2026-12-02", { "2026-11-30": doc }, true), null);
eq("guard allows unpaid week", T.dateGuard("2026-12-09", { "2026-11-30": doc }, false), null);
eq("isPayer", [T.isPayer({ enabled: true, payerIds: ["s"] }, "s"), T.isPayer({ enabled: false, payerIds: ["s"] }, "s"), T.isPayer({ enabled: true, payerIds: [] }, "s")], [true, false, false]);
eq("paid week with no visible items still listed", T.buildWeeks([], { "2026-11-23": doc }, "2026-12-09").map(x => x.status), ["paid"]);
eq("chat running totals", [...C.runningTotals(C.chatOrder(ex)).values()], [100, 300, 750, 1749, 2049]);
eq("day totals", C.dayTotals(ex).get("2026-12-03"), 1449);

// ---- cron travel notices
const tfam = { familyName: "Office", memberIds: ["u1", "sir"], travel: { enabled: true, payerIds: ["sir"], enabledAt: "2026-11-25T10:00:00Z" } };
const tex = [
  { id: "a", data: { travel: true, date: "2026-12-01", amount: 200, addedBy: "u1" } },
  { id: "b", data: { travel: true, date: "2026-12-03", amount: 450.5, addedBy: "u1" } },
  { id: "c", data: { date: "2026-12-03", amount: 999, addedBy: "u1" } },
  { id: "d", data: { travel: true, date: "2026-12-08", amount: 300, addedBy: "u1" } }, // current week
];
eq("mondayOf", mondayOf("2026-12-07"), "2026-12-07");
let r = travelNotices("f1", tfam, tex, [], "2026-12-08", () => false);
eq("summary for ended week only", r.map(x => [x.to, x.id]), [["sir", "travel-week-f1-2026-11-30-sir"]]);
eq("amount in body", r[0].body.includes("₹651"), true);
eq("route deep link", r[0].route, "/family-budget/f1?week=2026-11-30");
const sent = new Set(["travel-week-f1-2026-11-30-sir"]);
r = travelNotices("f1", tfam, tex, [], "2026-12-09", (id) => sent.has(id));
eq("reminder from day 3 after Sunday", r.length, 1);
eq("no reminder before day 3", travelNotices("f1", tfam, tex, [], "2026-12-08", (id) => sent.has(id)).length, 0);
r = travelNotices("f1", tfam, tex, [], "2026-12-10", (id) => sent.has(id));
eq("reminder on day 3", r.map(x => x.id), ["travel-remind-f1-2026-11-30-sir"]);
sent.add("travel-remind-f1-2026-11-30-sir");
eq("no repeat reminder", travelNotices("f1", tfam, tex, [], "2026-12-12", (id) => sent.has(id)).length, 0);
eq("paid week: nothing", travelNotices("f1", tfam, tex, [{ id: "2026-11-30", data: { paidIds: ["a", "b"] } }], "2026-12-08", () => false).length, 0);
eq("mode off: nothing", travelNotices("f1", { ...tfam, travel: { ...tfam.travel, enabled: false } }, tex, [], "2026-12-08", () => false).length, 0);
eq("no payer: nothing", travelNotices("f1", { ...tfam, travel: { ...tfam.travel, payerIds: [] } }, tex, [], "2026-12-08", () => false).length, 0);
eq("payer not member: nothing", travelNotices("f1", { ...tfam, memberIds: ["u1"] }, tex, [], "2026-12-08", () => false).length, 0);
eq("week before mode turned on: nothing", travelNotices("f1", { ...tfam, travel: { ...tfam.travel, enabledAt: "2026-12-07T00:00:00Z" } }, tex, [], "2026-12-08", () => false).length, 0);


// ---- one push per device
eq("uniqueDevices", uniqueDevices([
  { id: "a", data: { token: "a", deviceId: "d1", updatedAt: "2026-12-01" } },
  { id: "b", data: { token: "b", deviceId: "d1", updatedAt: "2026-12-06" } },
  { id: "c", data: { token: "c", updatedAt: "2026-12-02" } },
  { id: "c2", data: { token: "c", updatedAt: "2026-12-01" } },
]).map((x) => x.id), ["b", "c"]);
// ---- late joiners (family history)
const J = H.HISTORY_RULE_START + 1000;
const famH = { ownerId: "own" };
const mem = [{ userId: "own", role: "owner" }, { userId: "late", role: "member", joinedAt: { seconds: J } }, { userId: "old", role: "member", joinedAt: { seconds: H.HISTORY_RULE_START - 99 } }];
const hx = [{ id: "before", createdAt: { seconds: J - 10 } }, { id: "after", createdAt: { seconds: J + 10 } }, { id: "saving", createdAt: null }];
eq("owner sees all", H.historyCutoff("own", famH, mem), null);
eq("member who joined before the rule sees all", H.historyCutoff("old", famH, mem), null);
eq("late joiner cutoff = joinedAt", H.historyCutoff("late", famH, mem), J);
eq("late joiner sees only after + saving", H.visibleExpenses(hx, J).map((e) => e.id), ["after", "saving"]);
eq("shared history: sees all", H.historyCutoff("late", famH, [mem[0], { ...mem[1], historyFrom: "all" }]), null);
eq("sharing with one member leaves others limited", H.historyCutoff("late", famH, [mem[0], mem[1], { userId: "x", historyFrom: "all" }]), J);
eq("historyLimited", [H.historyLimited(mem[1] as any, "own"), H.historyLimited(mem[2] as any, "own"), H.historyLimited(mem[0] as any, "own")], [true, false, false]);

// UPI pay link + payment proof
eq("upi link has the amount and INR", T.upiPayLink("9121055512@ybl", 1250, "Travel 1–7 Dec"), "upi://pay?pa=9121055512%40ybl&am=1250.00&cu=INR&tn=Travel%201%E2%80%937%20Dec");
eq("upi link rounds paise", T.upiPayLink(" a.b@okhdfcbank ", 99.999), "upi://pay?pa=a.b%40okhdfcbank&am=100.00&cu=INR");
eq("upi ids", ["9121055512@ybl", "name.surname@okhdfcbank", "bad", "a@", "@ybl", "x y@ybl", "9121055512@ybl "].map(T.isUpiId), [true, true, false, false, false, false, true]);
const proofPay = T.applyPayment(null, [{ id: "p1", amount: 100, addedBy: "u" }], "sir", "z", "https://res.cloudinary.com/x/proof.png")!;
eq("payment keeps the screenshot", proofPay.payment.proof, "https://res.cloudinary.com/x/proof.png");
eq("payment without a screenshot has no proof field", "proof" in T.applyPayment(null, [{ id: "p1", amount: 100, addedBy: "u" }], "sir", "z")!.payment, false);

console.log(fails ? `${fails} FAILED` : "ALL PASS");
if (fails) process.exit(1);
