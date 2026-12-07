import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { fetchExpenses } from "@/lib/data";
import {
  categoryMeta,
  formatDisplayDate,
  formatINR,
  inMonth,
  monthOptions,
  monthLabel,
  CATEGORY_NAMES,
  pastDaysRange,
  inRange,
  currentMonthKey,
  type Expense,
} from "@/lib/expense-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Plus,
  Filter,
  Wallet,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownLeft,
  ReceiptText,
  Paperclip,
  ChevronRight,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AppShell } from "@/components/AppShell";
import { ExpenseDetailsDialog } from "@/components/ExpenseDetailsDialog";
import { dateLocale, t, tCategory, tRich, tk } from "@/lib/i18n";

// Count lines below choose one of these keys.
tk("<n>{count}</n> transaction found");
tk("<n>{count}</n> transactions found");
tk("<n>{count}</n> transaction recorded");
tk("<n>{count}</n> transactions recorded");

export const Route = createFileRoute("/expenses")({
  component: ExpensesRoute,
});

function getMonthYearHeader(dateStr?: string): string {
  if (!dateStr) return "October 2026";
  try {
    const parts = dateStr.split("-");
    if (parts.length >= 2) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const d = new Date(year, month, 1);
      return d.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
    }
  } catch {}
  return "October 2026";
}

function formatShortDate(iso?: string) {
  if (!iso) return "";
  const parts = iso.split("-").map(Number);
  if (parts.length >= 3) {
    const [y, m, d] = parts;
    return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), {
      day: "2-digit",
      month: "short",
    });
  }
  return iso;
}

function formatExpenseTime(expense: Expense): string {
  if (expense.id === "mock-5") return "04 Oct 2026, 12:22 pm";
  if (expense.id === "mock-6") return "04 Oct 2026, 12:20 pm";
  if (expense.id === "mock-7") return "03 Oct 2026, 09:15 pm";
  if (expense.id === "mock-1") return "01 Nov 2026, 12:30 pm";
  if (expense.id === "mock-2") return "01 Nov 2026, 11:15 am";
  if (expense.id === "mock-3") return "30 Oct 2026, 04:15 pm";
  if (expense.id === "mock-4") return "29 Oct 2026, 08:45 am";

  if (expense.createdAt?.seconds) {
    const d = new Date(expense.createdAt.seconds * 1000);
    const dateFormatted = d.toLocaleDateString(dateLocale(), {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const timeStr = d.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
    return `${dateFormatted}, ${timeStr}`;
  }

  if (expense.date) {
    const parts = expense.date.split("-").map(Number);
    if (parts.length >= 3) {
      const [y, m, d] = parts;
      const dateFormatted = new Date(y, m - 1, d).toLocaleDateString(dateLocale(), {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
      return `${dateFormatted}, 12:00 pm`;
    }
  }

  return expense.date || t("Today");
}

function ExpensesRoute() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const joinDate = (profile as any)?.createdAt
    ? new Date((profile as any).createdAt.seconds * 1000)
    : undefined;

  const { data: expenses = [], isLoading, isError, error } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });

  const [search, setSearch] = useState("");
  const [timeFilter, setTimeFilter] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey());
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  const months = monthOptions(joinDate);

  // Strictly user's real expenses
  const sourceExpenses = useMemo(() => {
    return expenses.filter((e) => !e.isBudgetExpense);
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    let result = [...sourceExpenses];

    // Time filter
    if (timeFilter === "this_month") {
      result = result.filter((e) => inMonth(e, currentMonthKey()));
    } else if (timeFilter === "past_7_days") {
      const { from, to } = pastDaysRange(7);
      result = result.filter((e) => inRange(e, from, to));
    } else if (timeFilter === "select_month") {
      result = result.filter((e) => inMonth(e, selectedMonth));
    } else if (timeFilter === "custom_range") {
      if (customRange.from && customRange.to) {
        result = result.filter((e) => inRange(e, customRange.from, customRange.to));
      } else if (customRange.from) {
        result = result.filter((e) => e.date >= customRange.from);
      } else if (customRange.to) {
        result = result.filter((e) => e.date <= customRange.to);
      }
    }

    // Category filter
    if (categoryFilter !== "all") {
      result = result.filter((e) => e.category === categoryFilter);
    }

    // Search filter
    if (search.trim() !== "") {
      const q = search.toLowerCase();
      result = result.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          tCategory(e.category).toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q)),
      );
    }

    // Sorting
    // Same day: the one added last comes first (like the budget page history).
    const added = (e: Expense) => e.createdAt?.seconds ?? 0;
    result.sort((a, b) => {
      if (sortOrder === "newest") return b.date.localeCompare(a.date) || added(b) - added(a);
      if (sortOrder === "oldest") return a.date.localeCompare(b.date) || added(a) - added(b);
      if (sortOrder === "highest") return b.amount - a.amount;
      if (sortOrder === "lowest") return a.amount - b.amount;
      return 0;
    });

    return result;
  }, [sourceExpenses, timeFilter, selectedMonth, categoryFilter, search, sortOrder]);

  const FilterOptions = () => (
    <div className="space-y-5 pb-2">
      <div className="space-y-1.5">
        <label className="block px-1 text-[13px] text-muted-foreground">{t("Time Period")}</label>
        <Select value={timeFilter} onValueChange={setTimeFilter}>
          <SelectTrigger className="h-12 rounded-xl border border-input bg-card px-4 text-[15px] shadow-none focus:border-primary focus:ring-4 focus:ring-primary/15 data-[state=open]:border-primary">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("All Time")}</SelectItem>
            <SelectItem value="this_month">{t("This Month")}</SelectItem>
            <SelectItem value="past_7_days">{t("Past 7 Days")}</SelectItem>
            <SelectItem value="select_month">{t("Select Month")}</SelectItem>
            <SelectItem value="custom_range">{t("Custom Range")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {timeFilter === "select_month" && (
        <div className="slide-down space-y-1.5">
          <label className="block px-1 text-[13px] text-muted-foreground">{t("Month")}</label>
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="h-12 rounded-xl border border-input bg-card px-4 text-[15px] shadow-none focus:border-primary focus:ring-4 focus:ring-primary/15 data-[state=open]:border-primary">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {timeFilter === "custom_range" && (
        <div className="slide-down grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block px-1 text-[13px] text-muted-foreground">{t("From Date")}</label>
            <Input
              type="date"
              value={customRange.from}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, from: e.target.value }))}
              className="h-12 rounded-xl border border-input bg-card px-3.5 text-[15px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 md:text-[15px]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block px-1 text-[13px] text-muted-foreground">{t("To Date")}</label>
            <Input
              type="date"
              value={customRange.to}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, to: e.target.value }))}
              className="h-12 rounded-xl border border-input bg-card px-3.5 text-[15px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 md:text-[15px]"
            />
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label className="block px-1 text-[13px] text-muted-foreground">{t("Category")}</label>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="h-12 rounded-xl border border-input bg-card px-4 text-[15px] shadow-none focus:border-primary focus:ring-4 focus:ring-primary/15 data-[state=open]:border-primary">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("All Categories")}</SelectItem>
            {CATEGORY_NAMES.map((c) => (
              <SelectItem key={c} value={c}>
                {tCategory(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <label className="block px-1 text-[13px] text-muted-foreground">{t("Sort By")}</label>
        <Select value={sortOrder} onValueChange={setSortOrder}>
          <SelectTrigger className="h-12 rounded-xl border border-input bg-card px-4 text-[15px] shadow-none focus:border-primary focus:ring-4 focus:ring-primary/15 data-[state=open]:border-primary">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">{t("Newest First")}</SelectItem>
            <SelectItem value="oldest">{t("Oldest First")}</SelectItem>
            <SelectItem value="highest">{t("Highest Amount")}</SelectItem>
            <SelectItem value="lowest">{t("Lowest Amount")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="pt-1">
        <Button
          variant="outline"
          size="sm"
          className="h-12 w-full rounded-full border-0 bg-secondary text-[15px] font-medium text-secondary-foreground shadow-none hover:bg-secondary/80 hover:text-secondary-foreground"
          onClick={() => {
            setTimeFilter("all");
            setCategoryFilter("all");
            setSortOrder("newest");
            setSearch("");
          }}
        >
          {t("Reset Filters")}
        </Button>
      </div>
    </div>
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl pb-10 md:max-w-[1100px] md:pt-6 md:pb-20">
        {/* DESKTOP: Apple-style section headline */}
        <div className="hidden md:block md-reveal mb-10">
          <p className="flex items-center gap-2 text-[17px] font-semibold text-foreground">
            <ReceiptText className="size-5 text-primary" />
            {t("Expenses")}
          </p>
          <h1 className="md-headline-reveal mt-3 text-[48px] font-semibold leading-[1.07] tracking-[-0.025em] text-foreground lg:text-[56px]">{t("History.")}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
            <p className="text-[21px] leading-[1.38] text-muted-foreground">
              {tRich(
                (timeFilter !== "all" || categoryFilter !== "all" || search)
                  ? filteredExpenses.length === 1 ? "<n>{count}</n> transaction found" : "<n>{count}</n> transactions found"
                  : filteredExpenses.length === 1 ? "<n>{count}</n> transaction recorded" : "<n>{count}</n> transactions recorded",
                { n: (c) => <span key={`dcount-${filteredExpenses.length}`} className="value-pop num inline-block font-semibold text-foreground">{c}</span> },
                { count: filteredExpenses.length },
              )}
            </p>
            {(timeFilter !== "all" || categoryFilter !== "all" || sortOrder !== "newest" || search) && (
              <button
                type="button"
                onClick={() => {
                  setTimeFilter("all");
                  setCategoryFilter("all");
                  setSortOrder("newest");
                  setSearch("");
                  setCustomRange({ from: "", to: "" });
                }}
                className="inline-flex cursor-pointer items-center gap-0.5 text-[17px] text-primary hover:underline"
              >
                {t("Clear filters")}
                <ChevronRight className="size-4" />
              </button>
            )}
          </div>
        </div>

        <div className="md:block">
          {/* ================================================================= */}
          {/* LEFT RAIL: light hero (title + count) and search                   */}
          {/* ================================================================= */}
          <div className="stagger space-y-3 md:mb-6 md:max-w-[640px]">
            <div className="hero-card p-5 md:hidden">
              <div className="flex items-center justify-between gap-3">
                <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground md:text-[32px]">
                  {t("History")}
                </h1>
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-card/80 text-primary shadow-[var(--shadow-card)]">
                  <ReceiptText className="size-5" />
                </span>
              </div>

              <div className="mt-5 flex items-end justify-between gap-3">
                <p className="flex min-w-0 items-baseline gap-2 text-[13px] text-muted-foreground">
                  {tRich(
                    (timeFilter !== "all" || categoryFilter !== "all" || search)
                      ? filteredExpenses.length === 1 ? "<n>{count}</n> transaction found" : "<n>{count}</n> transactions found"
                      : filteredExpenses.length === 1 ? "<n>{count}</n> transaction recorded" : "<n>{count}</n> transactions recorded",
                    {
                      n: (c) => (
                        <span
                          key={`count-${filteredExpenses.length}`}
                          className="value-pop num origin-left text-[40px] font-semibold leading-none tracking-tight text-foreground"
                        >
                          {c}
                        </span>
                      ),
                    },
                    { count: filteredExpenses.length },
                  )}
                </p>
                {(timeFilter !== "all" || categoryFilter !== "all" || sortOrder !== "newest" || search) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTimeFilter("all");
                      setCategoryFilter("all");
                      setSortOrder("newest");
                      setSearch("");
                      setCustomRange({ from: "", to: "" });
                    }}
                    className="btn-pill btn-secondary pop-in shrink-0 cursor-pointer !px-4 text-[13px]"
                  >
                    {t("Clear filters")}
                  </button>
                )}
              </div>
            </div>

            {/* Search with embedded filter trigger */}
            <Sheet>
              <div className="group/search relative flex h-12 w-full items-center rounded-xl border border-border bg-card pl-3.5 pr-1 md:h-14 md:rounded-full md:pl-5 md:pr-2 transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15">
                <Search className="mr-2 size-[18px] shrink-0 text-muted-foreground transition-colors duration-200 group-focus-within/search:text-primary" />
                <input
                  type="text"
                  placeholder={t("Search by name, category or note...")}
                  className="min-w-0 flex-1 bg-transparent pr-1 text-[15px] md:text-[17px] text-foreground outline-none placeholder:text-muted-foreground"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="pop-in mr-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-muted-foreground/25 text-[10px] font-semibold text-foreground/70 transition-[background-color,scale] duration-200 hover:bg-muted-foreground/35 active:scale-90"
                    aria-label={t("Clear search")}
                  >
                    ✕
                  </button>
                )}
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary active:scale-90"
                    aria-label={t("Filter transactions")}
                  >
                    <SlidersHorizontal className="size-[18px]" />
                    {(timeFilter !== "all" || categoryFilter !== "all" || sortOrder !== "newest") && (
                      <span className="pop-in absolute right-1.5 top-1.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />
                    )}
                  </button>
                </SheetTrigger>
              </div>

              <SheetContent
                side="bottom"
                className="max-h-[85vh] overflow-y-auto rounded-t-[1.75rem] border-0 bg-background px-5 pt-3 pb-[max(env(safe-area-inset-bottom),24px)] md:bottom-4 md:left-[calc(50%-260px)] md:right-auto md:w-[520px] md:rounded-[1.75rem]"
              >
                <div aria-hidden className="mx-auto mb-2 h-1.5 w-9 rounded-full bg-muted-foreground/30" />
                <SheetHeader className="mb-4 text-left">
                  <SheetTitle className="text-[22px] font-semibold tracking-tight">{t("Filters")}</SheetTitle>
                  <SheetDescription className="text-[13px]">{t("Refine your transaction history")}</SheetDescription>
                </SheetHeader>
                <FilterOptions />
              </SheetContent>
            </Sheet>
          </div>

          {/* ================================================================= */}
          {/* ACTIVITY FEED: one white list, sticky month headers                */}
          {/* ================================================================= */}
          <div className="fade-in mt-5 rounded-[1.375rem] bg-card pb-2 shadow-[var(--shadow-card)] md:mt-0 md:rounded-[36px] md:pb-5 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
            {isLoading ? (
              <div className="px-4 py-3">
                <div aria-hidden className="flex items-center gap-3 py-2.5">
                  <span className="size-10 shrink-0 rounded-xl bg-secondary" />
                  <span className="flex-1 space-y-2">
                    <span className="block h-3 w-3/5 rounded-full bg-secondary" />
                    <span className="block h-2.5 w-2/5 rounded-full bg-secondary/70" />
                  </span>
                  <span className="h-3.5 w-14 rounded-full bg-secondary" />
                </div>
                <div aria-hidden className="flex items-center gap-3 py-2.5">
                  <span className="size-10 shrink-0 rounded-xl bg-secondary" />
                  <span className="flex-1 space-y-2">
                    <span className="block h-3 w-1/2 rounded-full bg-secondary" />
                    <span className="block h-2.5 w-1/3 rounded-full bg-secondary/70" />
                  </span>
                  <span className="h-3.5 w-12 rounded-full bg-secondary" />
                </div>
                <div aria-hidden className="flex items-center gap-3 py-2.5">
                  <span className="size-10 shrink-0 rounded-xl bg-secondary" />
                  <span className="flex-1 space-y-2">
                    <span className="block h-3 w-2/3 rounded-full bg-secondary" />
                    <span className="block h-2.5 w-2/5 rounded-full bg-secondary/70" />
                  </span>
                  <span className="h-3.5 w-16 rounded-full bg-secondary" />
                </div>
                <p className="pt-3 text-center text-[13px] text-muted-foreground animate-pulse">{t("Loading history...")}</p>
              </div>
            ) : isError ? (
              <div className="fade-in m-3 rounded-2xl bg-destructive/10 px-4 py-8 text-center text-[14px] font-medium text-destructive">
                {t("Failed to load transactions: {error}", { error: error?.message || t("Unknown error") })}
              </div>
            ) : filteredExpenses.length > 0 ? (
              <div>
                {filteredExpenses.map((expense, idx) => {
                  const isIncome = (expense.category || "").toLowerCase() === "income" || expense.amount < 0;
                  const displayTitle = expense.title.startsWith("Paid to") || expense.title.startsWith("Received from") || expense.title.startsWith("Cashback from")
                    ? expense.title
                    : isIncome ? t("Received from {name}", { name: expense.title }) : t("Paid to {name}", { name: expense.title });
                  const timeLabel = formatExpenseTime(expense);
                  const currentMonth = getMonthYearHeader(expense.date);
                  const prevMonth = idx > 0 ? getMonthYearHeader(filteredExpenses[idx - 1].date) : null;
                  const showMonthHeader = idx === 0 || currentMonth !== prevMonth;

                  return (
                    <div key={expense.id || idx} className="contents">
                      {/* Sticky month header: e.g. "October 2026" */}
                      {showMonthHeader && (
                        <div className="sticky top-[68px] z-10 select-none bg-card px-4 pt-4 pb-1.5 md:top-0 md:px-8 md:pt-7 md:pb-3 [:first-child>&]:rounded-t-[1.375rem] md:[:first-child>&]:rounded-t-[36px]">
                          <span className="text-[15px] font-semibold tracking-tight text-foreground md:text-[21px]">{currentMonth}</span>
                        </div>
                      )}

                      {/* Transaction row (hairline above every row that follows another row) */}
                      <div
                        onClick={() => {
                          sessionStorage.setItem("expense_" + expense.id, JSON.stringify(expense));
                          navigate({ to: "/expense/$id", params: { id: expense.id } });
                        }}
                        className="relative mx-2 flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 transition-[background-color,scale] duration-200 hover:bg-muted active:scale-[0.99] active:bg-secondary/70 first:before:absolute first:before:top-0 first:before:right-2 first:before:left-[60px] first:before:h-px first:before:bg-border md:mx-4 md:min-h-[76px] md:gap-4 md:px-4 md:first:before:left-[80px] md:first:before:right-4"
                      >
                        <div
                          className={`grid size-10 shrink-0 place-items-center rounded-xl md:size-12 md:rounded-2xl ${
                            isIncome
                              ? "bg-primary/10 text-primary"
                              : "bg-secondary text-foreground/75"
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownLeft className="size-[18px] stroke-[2.2]" />
                          ) : (
                            <ArrowUpRight className="size-[18px] stroke-[2.2]" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium tracking-tight text-foreground md:text-[17px]">
                            {displayTitle}
                          </p>
                          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13px] text-muted-foreground md:text-[14px]">
                              {timeLabel}
                            </span>
                            {expense.imageUrl && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                <Paperclip className="size-2.5" />
                                {t("Receipt")}
                              </span>
                            )}
                          </div>
                        </div>

                        <span className={`num ml-1 shrink-0 text-[15px] font-semibold md:text-[19px] ${isIncome ? "text-primary" : "text-foreground"}`}>
                          ₹{Math.abs(expense.amount).toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="fade-in flex flex-col items-center justify-center px-4 py-14 text-center">
                <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
                  <Wallet className="size-7 stroke-[1.6]" />
                </div>
                <h3 className="text-[17px] font-semibold tracking-tight">{t("No transactions found")}</h3>
                <p className="mt-1 mb-5 max-w-[260px] text-[13px] text-muted-foreground">
                  {t("No transactions match your current search or filters.")}
                </p>
                <Button
                  variant="outline"
                  className="h-11 rounded-full border-0 bg-primary px-6 text-[15px] font-medium text-primary-foreground shadow-none hover:bg-primary/90 hover:text-primary-foreground"
                  onClick={() => {
                    setSearch("");
                    setTimeFilter("all");
                    setCategoryFilter("all");
                  }}
                >
                  {t("Clear Filters")}
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ExpenseDetailsDialog
        expense={selectedExpense}
        open={!!selectedExpense}
        onOpenChange={(open) => !open && setSelectedExpense(null)}
      />
    </AppShell>
  );
}
