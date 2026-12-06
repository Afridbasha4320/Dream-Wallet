/**
 * Family chat presentation helpers (pure, no Firebase): the order expenses appear in,
 * the running total shown on each bubble and the total on each day line.
 */

export type ChatExpense = {
  id: string;
  date: string; // expense date, yyyy-MM-dd (what the user picked)
  amount: number | string;
  createdAt?: { seconds: number } | null; // when it was added
};

/** Expense-date order; same day in the order they were added (just-added last). */
export function chatOrder<T extends ChatExpense>(xs: T[]): T[] {
  const added = (e: T) => e.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER;
  return [...xs].sort((a, b) => (a.date === b.date ? added(a) - added(b) : a.date < b.date ? -1 : 1));
}

/** Running total after each expense (same order as given), keyed by id. */
export function runningTotals(ordered: ChatExpense[]): Map<string, number> {
  const out = new Map<string, number>();
  let sum = 0;
  for (const e of ordered) {
    sum += Number(e.amount) || 0;
    out.set(e.id, sum);
  }
  return out;
}

/** Sum per expense date. */
export function dayTotals(xs: ChatExpense[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of xs) out.set(e.date, (out.get(e.date) ?? 0) + (Number(e.amount) || 0));
  return out;
}

/** yyyy-MM-dd in local time. */
export function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** True when the expense was added on a different day than its expense date (back-dated). */
export function addedOnAnotherDay(e: ChatExpense): boolean {
  if (!e.createdAt?.seconds) return false;
  return localISO(new Date(e.createdAt.seconds * 1000)) !== e.date;
}

/** "Wed, 03 Dec" (adds the year when it is not this year). Screens pass dateLocale() as `locale`. */
export function shortDate(iso: string, now = new Date(), locale = "en-IN"): string {
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  const base = d.toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "short" });
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}
