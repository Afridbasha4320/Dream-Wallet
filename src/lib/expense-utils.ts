import {
  Apple,
  Banknote,
  BookOpen,
  Bus,
  Clapperboard,
  CreditCard,
  Home,
  Lightbulb,
  ShoppingBag,
  ShoppingCart,
  Stethoscope,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { dateLocale, t, tk } from "./i18n";

export type Expense = {
  id: string;
  userId: string;
  title: string;
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
  description?: string;
  imageUrl?: string | null;
  isBudgetExpense?: boolean;
  /** yyyy-MM the user chose ("Which month's budget should this expense use?"); unset = the month of `date`. */
  budgetMonth?: string;
  paymentType?: string;
  paymentMethod?: string;
  createdAt?: { seconds: number } | null;
  updatedAt?: { seconds: number } | null;
};

export type Budget = {
  id: string;
  userId: string;
  month: string; // YYYY-MM
  budget: number;
};

export type Income = {
  id: string;
  userId: string;
  month: string; // YYYY-MM
  amount: number;
};

export type Family = {
  id: string;
  familyName: string;
  ownerId: string;
  memberIds: string[]; // For easy querying
  pendingMemberIds?: string[];
  /** Group photo (Cloudinary URL), set by the owner; initials when missing. */
  photoUrl?: string;
  /** Travel Tracker Mode (optional, off when missing). */
  travel?: import("./travel").TravelSettings;
  createdAt?: { seconds: number } | null;
  updatedAt?: { seconds: number } | null;
};

export type FamilyMember = {
  id: string; // Same as userId
  userId: string;
  role: "owner" | "member";
  status: "active" | "pending" | "rejected";
  joinedAt?: { seconds: number } | null;
  /** "all" = the owner shared the expenses from before this member joined. */
  historyFrom?: string | null;
};

export type FamilyBudget = {
  id: string;
  familyId: string;
  userId: string;
  month: string;
  budget: number;
  createdAt?: { seconds: number } | null;
  updatedAt?: { seconds: number } | null;
};

export type FamilyInvitation = {
  id: string;
  familyId: string;
  familyName: string;
  invitedUserId: string;
  invitedBy: string;
  status: "pending" | "accepted" | "declined";
  createdAt?: { seconds: number } | null;
};

export type FamilyExpense = {
  id: string;
  familyId: string;
  addedBy: string; // userId of creator
  title: string;
  amount: number;
  category: string;
  date: string;
  description?: string;
  imageUrl?: string | null;
  /** Added while Travel Tracker Mode was on (counts in the weekly travel claim). */
  travel?: boolean;
  paymentType?: string;
  paymentMethod?: string;
  createdAt?: { seconds: number } | null;
  updatedAt?: { seconds: number } | null;
  /** Set when the person who added it changed it later (bubble shows "Edited"). */
  editedAt?: { seconds: number } | null;
};

// Shown for the "Home" category in other languages (see tCategory in i18n.tsx).
tk("Home (household category)");

export const CATEGORIES = [
  { name: tk("Food"), icon: Apple, color: "var(--chart-1)" },
  { name: tk("Groceries"), icon: ShoppingCart, color: "var(--chart-2)" },
  { name: tk("Travel"), icon: Bus, color: "var(--chart-3)" },
  { name: tk("Shopping"), icon: ShoppingBag, color: "var(--chart-4)" },
  { name: tk("Bills"), icon: Banknote, color: "var(--chart-5)" },
  { name: tk("Healthcare"), icon: Stethoscope, color: "var(--chart-6)" },
  { name: tk("Education"), icon: BookOpen, color: "var(--chart-2)" },
  { name: tk("Entertainment"), icon: Clapperboard, color: "var(--chart-4)" },
  { name: tk("Home"), icon: Home, color: "var(--chart-1)" },
  { name: tk("EMI"), icon: CreditCard, color: "var(--chart-5)" },
  { name: tk("Utilities"), icon: Lightbulb, color: "var(--chart-3)" },
  { name: tk("Other"), icon: Wallet, color: "var(--chart-6)" },
] as const;

export const CATEGORY_NAMES = [
  "Other",
  ...CATEGORIES.map((c) => c.name).filter((name) => name !== "Other"),
];

export function categoryMeta(name: string): { icon: LucideIcon; color: string } {
  const found = CATEGORIES.find((c) => c.name === name);
  return { icon: found?.icon ?? Wallet, color: found?.color ?? "var(--chart-6)" };
}

export function formatINR(value: number, compact = false) {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: compact && Math.abs(safe) >= 1000 ? 1 : 0,
    notation: compact && Math.abs(safe) >= 100000 ? "compact" : "standard",
  }).format(safe);
}

export function todayISO() {
  const now = new Date();
  return toISODate(now);
}

export function toISODate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function currentMonthKey() {
  return todayISO().slice(0, 7);
}

export function monthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
}

export function formatDisplayDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function daysInMonth(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y!, m!, 0).getDate();
}

export function pastDaysRange(days: number) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { from: toISODate(start), to: toISODate(end) };
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return t("Good Morning");
  if (hour < 17) return t("Good Afternoon");
  return t("Good Evening");
}

export function sumAmount(expenses: Expense[]) {
  return expenses.reduce((total, e) => total + (Number(e.amount) || 0), 0);
}

/** The month an expense counts in: the month the user chose for it, else the month of its date. */
export function expenseMonth(expense: Pick<Expense, "date" | "budgetMonth">) {
  return expense.budgetMonth || expense.date?.slice(0, 7) || "";
}

/** yyyy-MM moved by `delta` months. */
export function shiftMonth(monthKey: string, delta: number) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y!, m! - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function inMonth(expense: Expense, monthKey: string) {
  return expenseMonth(expense) === monthKey;
}

export function inRange(expense: Expense, from: string, to: string) {
  return expense.date >= from && expense.date <= to;
}

export function categoryTotals(expenses: Expense[]) {
  const map = new Map<string, number>();
  for (const e of expenses) {
    map.set(e.category, (map.get(e.category) ?? 0) + (Number(e.amount) || 0));
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value, color: categoryMeta(name).color }))
    .sort((a, b) => b.value - a.value);
}

export function dailyTotals(expenses: Expense[], monthKey: string) {
  const total = daysInMonth(monthKey);
  const buckets = Array.from({ length: total }, (_, i) => ({
    day: String(i + 1),
    amount: 0,
  }));
  for (const e of expenses) {
    const day = Number(e.date.slice(8, 10));
    if (day >= 1 && day <= total) buckets[day - 1]!.amount += Number(e.amount) || 0;
  }
  return buckets;
}

export function budgetStatus(spent: number, budget: number) {
  if (!budget || budget <= 0) {
    return { percent: 0, remaining: 0, over: 0, state: "unset" as const, tone: "green" as const };
  }
  const percent = (spent / budget) * 100;
  const remaining = Math.max(budget - spent, 0);
  const over = Math.max(spent - budget, 0);
  const state =
    over > 0 ? ("exceeded" as const) : percent >= 80 ? ("near" as const) : ("normal" as const);
  // Colour of rings and bars: red from BUDGET_RED_AT % (founder, 2026-12-07), amber from 80 %.
  const tone =
    over > 0 || percent >= BUDGET_RED_AT ? ("red" as const) : percent >= 80 ? ("amber" as const) : ("green" as const);
  return { percent, remaining, over, state, tone };
}

/** Budget rings and bars turn red from this share of the budget. */
export const BUDGET_RED_AT = 85;

export function incomeStatus(spent: number, income: number) {
  const percent = income > 0 ? (spent / income) * 100 : 0;
  const remaining = income - spent; // can be negative
  const over = Math.max(spent - income, 0);
  let state: "normal" | "unset" | "exceeded" | "near" = "normal";
  if (income <= 0) {
    state = spent > 0 ? "exceeded" : "unset";
  } else {
    state = over > 0 ? "exceeded" : percent >= 80 ? "near" : "normal";
  }
  return { percent, remaining, over, state };
}

export function monthOptions(startDate?: Date) {
  const out: string[] = [];
  const now = new Date();
  
  // Set a safe fallback if no startDate is provided (September 2026 as per original logic)
  const safeStartDate = startDate instanceof Date && !isNaN(startDate.getTime()) 
    ? startDate 
    : new Date(2026, 8, 1); // September 2026 default fallback for very old data
  
  const startYear = safeStartDate.getFullYear();
  const startMonth = safeStartDate.getMonth();

  // We want to generate months starting from 3 months ahead of now
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 3;
  
  // Normalize if currentMonth > 11
  while (currentMonth > 11) {
    currentMonth -= 12;
    currentYear += 1;
  }
  
  // Keep generating backwards as long as we haven't passed the start date
  while (currentYear > startYear || (currentYear === startYear && currentMonth >= startMonth)) {
    const d = new Date(currentYear, currentMonth, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    
    currentMonth--;
    if (currentMonth < 0) {
      currentMonth = 11;
      currentYear--;
    }
  }

  return out;
}
