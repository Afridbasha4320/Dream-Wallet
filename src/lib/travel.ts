/**
 * Travel Tracker Mode: an optional per-family extension (families/{id}.travel).
 * Pure logic only (no Firebase), so it is easy to test.
 *
 * Model:
 * - Expenses stay in families/{id}/expenses (the same records as always). One added while the
 *   mode is on carries `travel: true`. Old records are never changed.
 * - Weeks run Monday to Sunday by the EXPENSE date (not when it was added). Week id = Monday.
 * - families/{id}/travelWeeks/{weekId} = { paidIds, payments[] }. A payment pays every unpaid
 *   expense of that week (full amount, no amount entry) and lists exactly which ones it paid,
 *   so an expense added later never silently changes a paid week: it shows as
 *   "added after payment" and stays pending until the payer pays it.
 */

export type TravelSettings = {
  enabled: boolean;
  /** Who can mark a week as paid (the person who reimburses, e.g. "Sir"). */
  payerIds: string[];
  enabledAt?: string;
  enabledBy?: string;
  /** UPI ID that receives the weekly payment (owner sets it). The payer's Pay button opens it. */
  upiId?: string;
};

export type TravelPayment = {
  at: string; // ISO time
  by: string; // payer uid
  amount: number;
  ids: string[]; // expense ids this payment covered
  perMember: Record<string, number>; // claimant uid -> amount
  /** Payment screenshot the payer uploaded (https URL). */
  proof?: string;
};

export type TravelWeekDoc = {
  paidIds?: string[];
  payments?: TravelPayment[];
};

export type TravelExpense = {
  id: string;
  date: string;
  amount: number | string;
  addedBy: string;
  title?: string;
  travel?: boolean;
  createdAt?: { seconds: number } | null;
};

export type WeekStatus = "open" | "pending" | "paid" | "late";

export type TravelWeek<T extends TravelExpense = TravelExpense> = {
  id: string; // Monday, yyyy-MM-dd
  from: string;
  to: string; // Sunday
  items: T[]; // expense-date order
  total: number;
  days: { date: string; total: number; count: number }[];
  perMember: { uid: string; total: number }[];
  payments: TravelPayment[];
  paidTotal: number;
  unpaid: T[];
  unpaidTotal: number;
  /** The week is over (today is after its Sunday). */
  ended: boolean;
  status: WeekStatus;
  /** Running week total after each expense, by id. */
  running: Map<string, number>;
};

const DAY = 86_400_000;
const num = (x: unknown) => Number(x) || 0;

export function shiftISO(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Monday of the week the date falls in. */
export function weekStart(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return shiftISO(iso, -((dow + 6) % 7));
}

export const weekEnd = (weekId: string) => shiftISO(weekId, 6);

/** "1–7 Dec", "29 Dec – 4 Jan". Screens pass dateLocale() for the month name (kept free of i18n imports so tests run in Node). */
export function weekLabel(weekId: string, locale = "en-IN"): string {
  const a = new Date(`${weekId}T00:00:00Z`);
  const b = new Date(`${weekEnd(weekId)}T00:00:00Z`);
  const mon = (d: Date) => d.toLocaleDateString(locale, { month: "short", timeZone: "UTC" });
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${mon(b)}`
    : `${a.getUTCDate()} ${mon(a)} – ${b.getUTCDate()} ${mon(b)}`;
}

/** A UPI ID such as 9121055512@ybl or name.surname@okhdfcbank. */
export const isUpiId = (x: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(x.trim());

/**
 * UPI payment link with the amount filled in (any UPI app: PhonePe, Google Pay, Paytm…).
 * `upi://pay?pa=<id>&am=<amount>&cu=INR` plus a payee name and a note when given.
 */
export function upiPayLink(upiId: string, amount: number, note?: string, name?: string): string {
  const q = [`pa=${encodeURIComponent(upiId.trim())}`];
  if (name) q.push(`pn=${encodeURIComponent(name.slice(0, 40))}`);
  q.push(`am=${(Math.round(Math.max(0, amount) * 100) / 100).toFixed(2)}`, "cu=INR");
  if (note) q.push(`tn=${encodeURIComponent(note.slice(0, 60))}`);
  return `upi://pay?${q.join("&")}`;
}

/**
 * The week Travel Tracker was turned on. Only expenses with the travel mark count; an unmarked
 * expense from this week on (added before the mode was on) is shown as "Not in travel total",
 * and the person who added it can count it in (never automatic: a household expense must not
 * end up in a payment).
 */
export function travelFromWeek(t: Partial<TravelSettings> | null | undefined): string | null {
  const day = String(t?.enabledAt ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? weekStart(day) : null;
}

export const isTravelOn = (t: Partial<TravelSettings> | null | undefined): t is TravelSettings => !!t?.enabled;

export const isPayer = (t: Partial<TravelSettings> | null | undefined, uid?: string | null) =>
  !!uid && !!t?.enabled && Array.isArray(t.payerIds) && t.payerIds.includes(uid);

function order<T extends TravelExpense>(xs: T[]): T[] {
  const added = (e: T) => e.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER;
  return [...xs].sort((a, b) => (a.date === b.date ? added(a) - added(b) : a.date < b.date ? -1 : 1));
}

/** All weeks that have travel expenses, newest first. `today` is yyyy-MM-dd (local). */
export function buildWeeks<T extends TravelExpense>(
  expenses: T[],
  docs: Record<string, TravelWeekDoc | undefined>,
  today: string,
): TravelWeek<T>[] {
  const byWeek = new Map<string, T[]>();
  for (const e of expenses) {
    if (!e.travel || typeof e.date !== "string") continue;
    const w = weekStart(e.date.slice(0, 10));
    byWeek.set(w, [...(byWeek.get(w) ?? []), e]);
  }
  // A week that was paid keeps showing even if its expenses are gone from view.
  for (const id of Object.keys(docs)) if (docs[id]?.payments?.length && !byWeek.has(id)) byWeek.set(id, []);

  const weeks: TravelWeek<T>[] = [];
  for (const [id, raw] of byWeek) {
    const items = order(raw);
    const doc = docs[id] ?? {};
    const paid = new Set(doc.paidIds ?? []);
    const payments = [...(doc.payments ?? [])].sort((a, b) => (a.at < b.at ? -1 : 1));
    const unpaid = items.filter((e) => !paid.has(e.id));
    const days = new Map<string, { total: number; count: number }>();
    const members = new Map<string, number>();
    const running = new Map<string, number>();
    let total = 0;
    for (const e of items) {
      total += num(e.amount);
      running.set(e.id, total);
      const d = days.get(e.date) ?? { total: 0, count: 0 };
      days.set(e.date, { total: d.total + num(e.amount), count: d.count + 1 });
      members.set(e.addedBy, (members.get(e.addedBy) ?? 0) + num(e.amount));
    }
    const ended = today > weekEnd(id);
    const unpaidTotal = unpaid.reduce((s, e) => s + num(e.amount), 0);
    const paidTotal = payments.reduce((s, p) => s + num(p.amount), 0);
    const status: WeekStatus = payments.length
      ? unpaid.length
        ? "late"
        : "paid"
      : ended
        ? "pending"
        : "open";
    weeks.push({
      id,
      from: id,
      to: weekEnd(id),
      items,
      total,
      days: [...days].map(([date, v]) => ({ date, ...v })).sort((a, b) => (a.date < b.date ? -1 : 1)),
      perMember: [...members].map(([uid, t]) => ({ uid, total: t })).sort((a, b) => b.total - a.total),
      payments,
      paidTotal,
      unpaid,
      unpaidTotal,
      ended,
      status,
      running,
    });
  }
  return weeks.sort((a, b) => (a.id < b.id ? 1 : -1));
}

/**
 * "Payment Done" inside a transaction: pays every expense of the week that is not paid yet
 * (full amount; the payer never types an amount). Expenses already paid are skipped, so a
 * second confirmation (double tap, two payers at once) pays nothing and returns null.
 */
export function applyPayment(
  doc: TravelWeekDoc | null | undefined,
  items: Pick<TravelExpense, "id" | "amount" | "addedBy">[],
  by: string,
  at: string,
  proof?: string,
): { paidIds: string[]; payments: TravelPayment[]; payment: TravelPayment } | null {
  const paid = new Set(doc?.paidIds ?? []);
  const fresh = items.filter((e) => !paid.has(e.id));
  if (!fresh.length) return null;
  const perMember: Record<string, number> = {};
  for (const e of fresh) perMember[e.addedBy] = (perMember[e.addedBy] ?? 0) + num(e.amount);
  const payment: TravelPayment = {
    at,
    by,
    amount: fresh.reduce((s, e) => s + num(e.amount), 0),
    ids: fresh.map((e) => e.id),
    perMember,
    ...(proof ? { proof } : {}), // Firestore rejects undefined fields
  };
  return {
    paidIds: [...paid, ...payment.ids],
    payments: [...(doc?.payments ?? []), payment],
    payment,
  };
}

/**
 * Can this date take a new travel expense? A week that is already paid is closed: only the
 * group admin may add to it (a correction), and it then shows as "added after payment".
 */
export function dateGuard(
  date: string,
  docs: Record<string, TravelWeekDoc | undefined>,
  isAdmin: boolean,
  /** Builds the shown message from the week id (screens pass a translated one). */
  message?: (weekId: string) => string,
): string | null {
  const id = weekStart(date);
  if (!docs[id]?.payments?.length || isAdmin) return null;
  if (message) return message(id);
  return `The week of ${weekLabel(id)} is already paid. Pick a date in an unpaid week, or ask the group admin to add it.`;
}

/** Event ids for notifications (one per event, so a retry never sends twice). */
export const travelEventId = {
  expense: (expenseId: string, to: string) => `travel-exp-${expenseId}-${to}`,
  paid: (familyId: string, weekId: string, n: number, to: string) => `travel-paid-${familyId}-${weekId}-${n}-${to}`,
  summary: (familyId: string, weekId: string, to: string) => `travel-week-${familyId}-${weekId}-${to}`,
  reminder: (familyId: string, weekId: string, to: string) => `travel-remind-${familyId}-${weekId}-${to}`,
};
