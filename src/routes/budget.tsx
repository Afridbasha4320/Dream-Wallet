import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar as CalendarIcon,
  Plus,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  Loader2,
  Edit3,
  Banknote,
  Check,
  Target,
  BarChart3,
} from "lucide-react";
import { toast } from "sonner";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from "recharts";

import { useAuth } from "@/lib/auth";
import { dateLocale, t, tCategory } from "@/lib/i18n";
import { fetchBudgets, fetchExpenses, saveBudget } from "@/lib/data";
import {
  budgetStatus,
  currentMonthKey,
  formatINR,
  inMonth,
  monthLabel,
  monthOptions,
  sumAmount,
  categoryMeta,
  type Expense,
} from "@/lib/expense-utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppShell } from "@/components/AppShell";
import { ExpenseDetailsDialog } from "@/components/ExpenseDetailsDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/budget")({
  // ?month=YYYY-MM opens that month (after adding a budget expense dated in another month).
  validateSearch: (search: Record<string, unknown>): { month?: string } =>
    typeof search.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month) ? { month: search.month } : {},
  component: BudgetRoute,
});

function stepMonth(monthKey: string, delta: number): string {
  const [yearStr, monthStr] = monthKey.split("-");
  let y = parseInt(yearStr, 10);
  let m = parseInt(monthStr, 10) + delta;
  if (m < 1) {
    m = 12;
    y -= 1;
  } else if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}

function formatExpenseTime(expense: Expense): string {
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
      return `${dateFormatted}, ${new Date(y, m - 1, d, 12).toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase()}`;
    }
  }

  return expense.date || t("Today");
}

function BudgetRoute() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [selectedMonth, setSelectedMonth] = useState(search.month ?? currentMonthKey());

  const joinDate = (profile as any)?.createdAt
    ? new Date((profile as any).createdAt.seconds * 1000)
    : undefined;

  const [isEditing, setIsEditing] = useState(false);
  const [editAmount, setEditAmount] = useState("");
  const [selectedExpense, setSelectedExpense] = useState<any | null>(null);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);

  const months = monthOptions(joinDate);

  const { data: budgets = [], isLoading: isLoadingBudgets } = useQuery({
    queryKey: ["budgets", user?.uid],
    queryFn: () => fetchBudgets(user!.uid),
    enabled: !!user,
  });

  const { data: expenses = [], isLoading: isLoadingExpenses } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });

  const currentBudgetObj = budgets.find((b) => b.month === selectedMonth);
  const currentBudget = currentBudgetObj?.budget || 0;

  const monthExpenses = expenses.filter((e) => inMonth(e, selectedMonth));
  // Newest first: same timestamp the list shows (createdAt, else the date field).
  const expenseTime = (e: Expense): number => {
    if (e.createdAt?.seconds) return e.createdAt.seconds * 1000;
    if (e.date) {
      const [y, m, d] = e.date.split("-").map(Number);
      if (y && m && d) return new Date(y, m - 1, d).getTime();
    }
    return 0;
  };
  const budgetMonthExpenses = monthExpenses
    .filter((e) => e.isBudgetExpense)
    .sort((a, b) => expenseTime(b) - expenseTime(a));
  const spent = sumAmount(budgetMonthExpenses);
  const status = budgetStatus(spent, currentBudget);
  const remainingBudget = Math.max(0, currentBudget - spent);
  const spentPercentage = currentBudget > 0 ? Math.min(Math.round((spent / currentBudget) * 100), 100) : 0;

  // Donut circumference for r=50 is ~314.16
  const circumference = 314.16;
  const strokeDashoffset = circumference * (1 - Math.min(status.percent, 100) / 100);

  // Category breakdown for budget expenses
  // Profit entries (negative amounts) add to the budget; they are not a spending category.
  const categoryTotals = budgetMonthExpenses.filter((e) => e.amount > 0).reduce<Record<string, number>>((acc, exp) => {
    const cat = exp.category || "Other";
    acc[cat] = (acc[cat] || 0) + exp.amount;
    return acc;
  }, {});

  const PALETTE = [
    // Matches the category rows (and the home page card) so chart and list agree.
    "#8b5cf6", // Purple
    "#3b82f6", // Blue
    "#f59e0b", // Amber
    "#10b981", // Emerald
    "#ec4899", // Pink
    "#94a3b8", // Slate
  ];

  const categoryEntries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  const categorySpent = categoryEntries.reduce((sum, [, v]) => sum + v, 0);
  const categoryChartData = categoryEntries.map(([name, value], idx) => {
    const meta = categoryMeta(name);
    return {
      name,
      value,
      color: PALETTE[idx % PALETTE.length],
      icon: meta.icon,
      percentOfBudget: currentBudget > 0 ? (value / currentBudget) * 100 : 0,
    };
  });

  const pieChartData =
    categoryChartData.length > 0
      ? [
        ...categoryChartData.map((c) => ({
          name: c.name,
          value: c.value,
          color: c.color,
        })),
        ...(remainingBudget > 0 && currentBudget > 0
          ? [
            {
              name: "Remaining",
              value: remainingBudget,
              color: "#e2e8f0",
            },
          ]
          : []),
      ]
      : currentBudget > 0
        ? [
          {
            name: "Remaining",
            value: currentBudget,
            color: "#d1fae5",
          },
        ]
        : [];

  const saveMutation = useMutation({
    mutationFn: async (amount: number) => {
      if (!user) throw new Error(t("Not logged in"));
      await saveBudget(user.uid, selectedMonth, amount);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets", user?.uid] });
      toast.success(t("Budget saved successfully!"));
      setIsEditing(false);
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to save budget"));
    },
  });

  const handleOpenEdit = () => {
    setEditAmount(currentBudget > 0 ? String(currentBudget) : "");
    setIsEditing(true);
  };

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(editAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error(t("Please enter a valid amount greater than 0"));
      return;
    }
    saveMutation.mutate(amount);
  };

  if (isLoadingBudgets || isLoadingExpenses) {
    return (
      <AppShell>
        <div className="fade-in flex h-[50vh] flex-col items-center justify-center py-20 text-center text-muted-foreground">
          <Loader2 className="mb-3 size-7 animate-spin text-primary" />
          <p className="text-[15px]">{t("Loading budget details...")}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="stagger mx-auto max-w-md space-y-6 pb-16 font-sans select-none sm:max-w-xl md:max-w-[980px] md:space-y-12 md:pt-4 md:pb-24 lg:max-w-[1080px]">
        {/* ========================================================================= */}
        {/* 1. NAV — round grey back · menu, then iOS large title                     */}
        {/* ========================================================================= */}
        <div className="pt-1">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  navigate({ to: "/" });
                }
              }}
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
              aria-label={t("Back")}
            >
              <ArrowLeft className="size-[18px] stroke-[2.2]" />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,color,scale] duration-200 hover:bg-secondary/80 active:scale-90 data-[state=open]:bg-foreground data-[state=open]:text-background"
                  aria-label={t("More options")}
                >
                  <MoreVertical className="size-[18px] stroke-[2.2]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5">
                <DropdownMenuItem onClick={handleOpenEdit} className="cursor-pointer gap-2.5 rounded-xl py-2.5 text-[15px]">
                  <Edit3 className="size-4 text-primary" />
                  {currentBudget > 0 ? t("Edit Budget Amount") : t("Set Budget Amount")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    navigate({
                      to: "/add-expense",
                      search: { source: "budget", isBudget: true, month: selectedMonth },
                    });
                  }}
                  className="cursor-pointer gap-2.5 rounded-xl py-2.5 text-[15px]"
                >
                  <Plus className="size-4 text-primary" />
                  {t("Add Budget Expense")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div aria-hidden className="hidden md:mt-10 md:flex md:items-center md:gap-2 md:text-[17px] md:font-semibold"><Target className="size-5 text-primary" />{t("Budget")}</div>
          <h1 className="mt-4 text-[28px] leading-tight font-semibold tracking-tight md:mt-2 md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">
            {t("Monthly Budget")}
          </h1>

          {/* ========================================================================= */}
          {/* 2. MONTH SWITCHER — grey pills                                            */}
          {/* ========================================================================= */}
          <p className="hidden md:mt-3 md:block md:text-[21px] md:leading-[1.38] md:text-muted-foreground">{monthLabel(selectedMonth)}</p>
          <div className="mt-3 flex items-center gap-2 md:mt-8">
            <button
              type="button"
              onClick={() => setSelectedMonth((curr) => stepMonth(curr, -1))}
              className="chip !size-10 cursor-pointer justify-center !p-0"
              aria-label={t("Previous month")}
            >
              <ChevronLeft className="size-[18px] stroke-[2.2]" />
            </button>

            <Popover open={isMonthPickerOpen} onOpenChange={setIsMonthPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="group chip !h-10 cursor-pointer justify-center !px-4 !text-[15px]"
                >
                  <CalendarIcon className="size-4 opacity-60" />
                  <span key={selectedMonth} className="value-pop num inline-block">{monthLabel(selectedMonth)}</span>
                  <ChevronDown className="size-3.5 opacity-50 transition-transform duration-300 group-data-[state=open]:rotate-180" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="max-h-64 w-60 overflow-y-auto rounded-2xl p-1.5" align="center">
                <div className="stagger space-y-0.5">
                  {months.map((m) => {
                    const isSelected = m === selectedMonth;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setSelectedMonth(m);
                          setIsMonthPickerOpen(false);
                        }}
                        className={`flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-[15px] transition-colors duration-200 ${isSelected
                            ? "bg-primary font-medium text-primary-foreground"
                            : "text-foreground hover:bg-secondary"
                          }`}
                      >
                        <span>{monthLabel(m)}</span>
                        {isSelected && <Check className="size-4 stroke-[2.6]" />}
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>

            <button
              type="button"
              onClick={() => setSelectedMonth((curr) => stepMonth(curr, 1))}
              className="chip !size-10 cursor-pointer justify-center !p-0"
              aria-label={t("Next month")}
            >
              <ChevronRight className="size-[18px] stroke-[2.2]" />
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 3. HERO — Apple-Fitness-style ring on a light hero card                   */}
        {/* ========================================================================= */}
        <section className="hero-card px-5 pt-7 pb-5 xs:px-6 md:rounded-[36px] md:p-12 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] lg:p-14">
          <div className="flex flex-col items-center md:flex-row md:items-center md:gap-12 lg:gap-16">
            {/* Ring */}
            <div className="pop-in relative grid size-[196px] shrink-0 place-items-center xs:size-[208px] md:size-[240px] lg:size-[280px]">
              <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 120 120">
                {/* Track */}
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="var(--secondary)"
                  strokeWidth="9"
                />
                {/* Progress arc */}
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke={status.tone === "red" ? "var(--destructive)" : status.tone === "amber" ? "var(--chart-3)" : "url(#budgetGreenGradient)"}
                  strokeWidth="9"
                  strokeDasharray="301.6"
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  strokeOpacity={strokeDashoffset >= 301.5 ? 0 : 1}
                  className="transition-[stroke-dashoffset,stroke-opacity] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                />
                <defs>
                  <linearGradient id="budgetGreenGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                </defs>
              </svg>

              {/* Centre readout */}
              <div className="pointer-events-none relative flex flex-col items-center justify-center text-center">
                <span key={`${spent}-${currentBudget}`} className="value-pop num text-[40px] leading-none font-semibold tracking-tight xs:text-[44px] md:text-[52px] lg:text-[60px]">
                  {currentBudget > 0 ? `${Math.round(status.percent)}%` : "0%"}
                </span>
                <span className="mt-1.5 text-[13px] text-muted-foreground">
                  {t("Used")}
                </span>
              </div>
            </div>

            {/* Figures */}
            <div className="mt-6 w-full min-w-0 md:mt-0 md:flex-1">
              <div className="text-center md:text-left">
                <div key={spent} className="value-pop num origin-center truncate text-[34px] leading-none font-bold tracking-tight xs:text-[36px] md:origin-left md:text-[56px] lg:text-[64px]">
                  ₹{spent.toLocaleString("en-IN")}
                </div>
                <div className="mt-2 truncate text-[15px] text-muted-foreground md:mt-3 md:text-[21px]">
                  {t("of {amount}", { amount: `₹${currentBudget.toLocaleString("en-IN")}` })}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-3 gap-2 md:mt-10 md:gap-3">
                {/* 1. Total Budget (tap to edit) */}
                <div
                  className="min-w-0 cursor-pointer rounded-2xl bg-secondary/70 px-3 py-3 md:relative md:rounded-[22px] md:px-5 md:py-5 md:pb-12 transition-[background-color,scale] duration-200 hover:bg-secondary active:scale-95 dark:bg-white/5"
                  onClick={handleOpenEdit}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="truncate text-[11.5px] whitespace-nowrap text-muted-foreground xs:text-[12px] md:text-[14px]">
                      {t("Total Budget")}
                    </div>
                    <Edit3 className="size-3 shrink-0 text-primary md:hidden" />
                  </div>
                  <span aria-hidden className="hidden size-7 place-items-center rounded-full bg-[#1d1d1f] text-white md:absolute md:right-4 md:bottom-4 md:grid md:dark:bg-white md:dark:text-black"><Plus className="size-4" /></span>
                  <div className="num mt-1 truncate text-[15px] font-semibold md:mt-2 md:text-[26px]">
                    ₹{currentBudget.toLocaleString("en-IN")}
                  </div>
                </div>

                {/* 2. Total Spent */}
                <div className="min-w-0 rounded-2xl bg-secondary/70 px-3 py-3 dark:bg-white/5 md:rounded-[22px] md:px-5 md:py-5">
                  <div className="truncate text-[11.5px] whitespace-nowrap text-muted-foreground xs:text-[12px] md:text-[14px]">
                    {t("Total Spent")}
                  </div>
                  <div className="num mt-1 truncate text-[15px] font-semibold md:mt-2 md:text-[26px]">
                    ₹{spent.toLocaleString("en-IN")}
                  </div>
                </div>

                {/* 3. Remaining */}
                <div className="min-w-0 rounded-2xl bg-secondary/70 px-3 py-3 dark:bg-white/5 md:rounded-[22px] md:px-5 md:py-5">
                  <div className="truncate text-[11.5px] whitespace-nowrap text-muted-foreground xs:text-[12px] md:text-[14px]">
                    {t("Remaining")}
                  </div>
                  <div className="num mt-1 truncate text-[15px] font-semibold text-primary md:mt-2 md:text-[26px]">
                    ₹{Math.max(0, currentBudget - spent).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* If no budget set yet, show quick banner to set it */}
        {currentBudget === 0 && (
          <div className="surface flex items-center gap-3 p-4 md:gap-5 md:rounded-[28px] md:p-8">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Target className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold tracking-tight md:text-[21px]">{t("No budget set for {month}", { month: monthLabel(selectedMonth) })}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{t("Set a target to monitor monthly spending.")}</p>
            </div>
            <Button
              size="sm"
              onClick={handleOpenEdit}
              className="btn-pill btn-primary h-9 shrink-0 rounded-full px-4 text-[14px] md:h-11 md:px-[22px] md:text-[17px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100"
            >
              {t("Set Budget")}
            </Button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 4. CATEGORY PERFORMANCE — Apple-Card-style tiles with tiny bars           */}
        {/* ========================================================================= */}
        {categoryChartData.length > 0 && (
          <section>
            {(() => {
              // Same list style as the home page "Spending by Category" card.
              const ROW_PALETTE = [
                { from: "#c4a8fb", to: "#8b5cf6", tint: "#efe9fe", text: "#7c3aed" },
                { from: "#a5c8fd", to: "#3b82f6", tint: "#e6efff", text: "#2563eb" },
                { from: "#fed7a1", to: "#f59e0b", tint: "#fff3df", text: "#d97706" },
                { from: "#a7f0d4", to: "#10b981", tint: "#e3f8f0", text: "#059669" },
                { from: "#fbc0dc", to: "#ec4899", tint: "#fde7f2", text: "#db2777" },
                { from: "#d3d8ee", to: "#94a3b8", tint: "#eef0f6", text: "#64748b" },
              ];
              const maxVal = Math.max(...categoryChartData.map((c) => c.value), 1);
              return (
                <div className="rounded-[24px] bg-card p-4 shadow-[0_20px_40px_-24px_rgb(80_90_160/0.35)] ring-1 ring-black/[0.04] xs:p-5 md:rounded-[28px] md:p-7 dark:ring-white/10">
                  {/* Header (same as home "Spending by Category") */}
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#efeafe] to-[#ddd6fe] text-[#7c3aed] shadow-[0_8px_18px_-8px_rgb(124_58_237/0.5)] dark:from-[#2e2a55] dark:to-[#3b3570] dark:text-[#c4b5fd]">
                      <BarChart3 className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-semibold tracking-tight md:text-[22px]">{t("Category Performance")}</h3>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground md:text-[14px]">{t("Where your budget went this month.")}</p>
                    </div>
                  </div>

                  {/* Total */}
                  <div className="mt-5">
                    <p key={`btot-${categorySpent}`} className="value-pop num text-[34px] font-bold leading-none tracking-[-0.02em]">
                      {formatINR(categorySpent)}
                    </p>
                    <p className="mt-2 text-[13.5px] text-muted-foreground">{t("Total Budget Spending")}</p>
                  </div>

                  {/* Donut */}
                  <div className="relative mx-auto mt-4 size-[236px] drop-shadow-[0_18px_24px_rgb(99_102_241/0.22)]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <defs>
                          {ROW_PALETTE.map((p, i) => (
                            <linearGradient key={i} id={`bdSeg${i}`} x1="0" y1="0" x2="1" y2="1">
                              <stop offset="0%" stopColor={p.from} />
                              <stop offset="100%" stopColor={p.to} />
                            </linearGradient>
                          ))}
                        </defs>
                        <Pie
                          data={categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={62}
                          outerRadius={112}
                          paddingAngle={categoryChartData.length > 1 ? 1.5 : 0}
                          cornerRadius={8}
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={2}
                          startAngle={90}
                          endAngle={-270}
                        >
                          {categoryChartData.map((_, i) => (
                            <Cell key={i} fill={`url(#bdSeg${i % ROW_PALETTE.length})`} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-[57px] grid place-items-center rounded-full bg-white shadow-[0_10px_24px_-10px_rgb(60_70_140/0.35),inset_0_1px_0_#fff] dark:bg-[#1c1c1e]">
                      <div className="text-center">
                        <p className="num text-[19px] font-bold leading-none">{formatINR(categorySpent)}</p>
                        <p className="mt-1.5 text-[12px] text-muted-foreground">{t("Total Spent")}</p>
                      </div>
                    </div>
                  </div>

                  <div className="my-5 h-px w-full bg-border/80" />

                  <div className="space-y-4 md:space-y-5">
                    {categoryChartData.map((cat, i) => {
                      const p = ROW_PALETTE[i % ROW_PALETTE.length]!;
                      return (
                        <div key={cat.name} className="grid grid-cols-[40px_minmax(0,1fr)_48px] items-center gap-3">
                          <span
                            className="grid size-10 place-items-center rounded-[14px] shadow-[0_6px_14px_-8px_rgb(0_0_0/0.25)]"
                            style={{ backgroundColor: p.tint, color: p.text }}
                          >
                            <cat.icon className="size-[18px]" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[14px] font-semibold" title={tCategory(cat.name)}>{tCategory(cat.name)}</span>
                              <span key={`cat-${cat.name}-${cat.value}`} className="value-pop num shrink-0 text-[14px] font-semibold">
                                {formatINR(cat.value)}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e8e9f1] dark:bg-white/10">
                              <div
                                className="h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                                style={{
                                  width: `${Math.max((cat.value / maxVal) * 100, 4)}%`,
                                  backgroundImage: `linear-gradient(90deg, ${p.from}, ${p.to})`,
                                }}
                              />
                            </div>
                          </div>
                          <span className="num text-right text-[12.5px] text-foreground/80">
                            {categorySpent > 0 ? ((cat.value / categorySpent) * 100).toFixed(1) : "0.0"}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* ========================================================================= */}
        {/* 5. BUDGET EXPENSES — iOS inset-grouped list                               */}
        {/* ========================================================================= */}
        <section>
          <div className="mb-2.5 flex items-end justify-between gap-3 px-1 md:mb-6">
            <div>
              <h3 className="section-title md:text-[40px] md:leading-[1.1] md:tracking-[-0.02em]">{t("Budget Expenses")}</h3>
              <p className="eyebrow mt-0.5 md:mt-2 md:text-[17px]">
                {t(budgetMonthExpenses.length === 1 ? "{n} expense tracked" : "{n} expenses tracked", { n: budgetMonthExpenses.length })}
              </p>
            </div>
            <Banknote className="mb-1 size-[18px] text-muted-foreground" />
          </div>

          {budgetMonthExpenses.length > 0 ? (
            <div className="stagger group-list md:rounded-[28px] md:py-2">
              {budgetMonthExpenses.map((expense) => {
                const isIncome = (expense.category || "").toLowerCase() === "income" || expense.amount < 0;
                // Saved titles may already start with "Paid to" etc. (kept English in the data); shown translated.
                const rest = (prefix: string) => expense.title.slice(prefix.length).trim();
                const displayTitle =
                  expense.title.startsWith("Paid to")
                    ? t("Paid to {name}", { name: rest("Paid to") })
                    : expense.title.startsWith("Received from")
                    ? t("Received from {name}", { name: rest("Received from") })
                    : expense.title.startsWith("Cashback from")
                    ? t("Cashback from {name}", { name: rest("Cashback from") })
                    : isIncome
                      ? t("Received from {name}", { name: expense.title })
                      : t("Paid to {name}", { name: expense.title });
                const timeLabel = formatExpenseTime(expense);

                return (
                  <div
                    key={expense.id}
                    className="flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2.5 md:min-h-[76px] md:gap-4 md:px-8 transition-colors duration-200 hover:bg-secondary/50 active:bg-secondary"
                    onClick={() => {
                      sessionStorage.setItem("expense_" + expense.id, JSON.stringify(expense));
                      navigate({ to: "/expense/$id", params: { id: expense.id } });
                    }}
                  >
                    <div
                      className={`grid size-10 shrink-0 place-items-center rounded-xl ${isIncome
                          ? "bg-primary/10 text-primary"
                          : "bg-secondary text-foreground"
                        }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="size-[18px] stroke-[2.2]" />
                      ) : (
                        <ArrowUpRight className="size-[18px] stroke-[2.2]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium tracking-tight md:text-[17px]">
                        {displayTitle}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                        {timeLabel}
                      </p>
                    </div>

                    <span className={`num shrink-0 text-[15px] font-semibold md:text-[17px] ${isIncome ? "text-[#0a8a5f] dark:text-[#34d399]" : ""}`}>
                      {isIncome ? "+" : ""}₹{Math.abs(expense.amount).toLocaleString("en-IN")}
                    </span>
                    <ChevronRight className="-mr-1 size-4 shrink-0 text-muted-foreground/50" />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="fade-in surface flex flex-col items-center justify-center px-6 py-12 text-center md:rounded-[28px] md:py-20">
              <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-secondary text-muted-foreground">
                <Wallet className="size-6 stroke-[1.8]" />
              </div>
              <p className="text-[17px] font-semibold tracking-tight md:text-[28px]">{t("No budget expenses yet")}</p>
              <p className="mt-1 mb-5 max-w-[280px] text-[13px] text-muted-foreground">
                {t("Track your expenses against this month's budget by clicking the + button below.")}
              </p>
              <Button
                onClick={() => {
                  navigate({
                    to: "/add-expense",
                    search: { source: "budget", isBudget: true, month: selectedMonth },
                  });
                }}
                className="btn-pill btn-primary h-11 cursor-pointer rounded-full px-5 text-[15px] md:px-[22px] md:text-[17px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100"
              >
                <Plus className="size-4" /> {t("Add First Expense")}
              </Button>
            </div>
          )}
        </section>
      </div>

      {/* ========================================================================= */}
      {/* FLOATING ACTION BUTTON (+) FOR BUDGET PAGE                                */}
      {/* ========================================================================= */}
      <button
        type="button"
        onClick={() => {
          navigate({
            to: "/add-expense",
            search: { source: "budget", isBudget: true, month: selectedMonth },
          });
        }}
        aria-label={t("Add budget expense")}
        className="group pop-in pointer-events-auto fixed right-5 bottom-[128px] z-50 grid size-14 cursor-pointer place-items-center rounded-full bg-card text-primary shadow-[0_2px_6px_rgb(0_0_0/0.06),0_12px_32px_-8px_rgb(0_0_0/0.22)] ring-1 ring-black/[0.04] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-90 dark:bg-secondary dark:ring-white/10 md:right-8 md:bottom-8"
      >
        <Plus className="size-6 stroke-[2.4] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-90" />
        <span aria-hidden className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background">
          <Target className="size-3.5 stroke-[2.4]" />
        </span>
      </button>

      {/* Expense Details Dialog */}
      <ExpenseDetailsDialog
        expense={selectedExpense}
        open={!!selectedExpense}
        onOpenChange={(open) => !open && setSelectedExpense(null)}
      />

      {/* Edit / Set Budget Dialog — amount-first sheet */}
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent className="gap-5 rounded-[1.75rem] border-0 p-5 sm:max-w-[420px] sm:p-6 md:max-w-[520px] md:gap-7 md:rounded-[28px] md:p-10 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)]">
          <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
          <DialogHeader className="space-y-0 text-left">
            <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">
              {currentBudget > 0 ? t("Edit Monthly Budget") : t("Set Monthly Budget")}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveBudget} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="budgetInput" className="px-1 text-[13px] font-normal text-muted-foreground">
                {t("Budget Target for {month}", { month: monthLabel(selectedMonth) })}
              </Label>
              <div className="relative">
                <span className="absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-medium text-muted-foreground">
                  ₹
                </span>
                <Input
                  id="budgetInput"
                  type="number"
                  autoFocus
                  placeholder={t("e.g. 15000")}
                  className="num h-16 rounded-xl border border-input bg-card pl-11 text-4xl font-semibold tracking-tight shadow-none placeholder:text-xl placeholder:font-normal focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 md:text-4xl"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter className="grid grid-cols-2 gap-2.5 sm:space-x-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsEditing(false)}
                className="btn-pill btn-secondary h-12 rounded-full text-[15px] font-medium hover:bg-secondary/80"
              >
                {t("Cancel")}
              </Button>
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="btn-pill btn-primary h-12 rounded-full text-[15px] font-semibold shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100"
              >
                {saveMutation.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
                {t("Save Target")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
