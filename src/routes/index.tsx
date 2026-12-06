import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { useUnreadCount } from "@/lib/notificationHistory";
import { fetchExpenses, fetchIncomes, saveIncome, removeIncome } from "@/lib/data";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { playMoneyAnimation } from "@/components/MoneyAnimation";
import {
  incomeStatus,
  categoryTotals,
  currentMonthKey,
  dailyTotals,
  formatDisplayDate,
  formatINR,
  inMonth,
  sumAmount,
  categoryMeta,
  greeting,
  monthOptions,
  monthLabel,
  CATEGORIES,
  type Expense,
} from "@/lib/expense-utils";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import {
  Calendar,
  Wallet,
  TrendingUp,
  ReceiptText,
  ArrowRight,
  ChevronDown,
  Edit2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Plus,
  Target,
  Trophy,
  PiggyBank,
  Coins,
  Utensils,
  Car,
  Fuel,
  ShoppingBag,
  Home,
  MoreHorizontal,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  Search,
  Bell,
  Sparkles,
  BarChart3,
  Trash2,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip as RechartsTooltip,
  YAxis,
  AreaChart,
  Area,
} from "recharts";
import { AppShell, Avatar } from "@/components/AppShell";
import { ExpenseDetailsDialog } from "@/components/ExpenseDetailsDialog";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { dateLocale, formatDate, t, tCategory, tRich, tk } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  component: Index,
});

function formatExpenseTime(expense: Expense): string {
  const todayStr = new Date().toISOString().slice(0, 10);
  const isToday = expense.date === todayStr;

  if (expense.createdAt?.seconds) {
    const d = new Date(expense.createdAt.seconds * 1000);
    const timeStr = d.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit", hour12: true });
    if (isToday) return t("Today, {time}", { time: timeStr });
    return `${formatDisplayDate(expense.date)}, ${timeStr}`;
  }

  if (isToday) return t("Today");
  return formatDisplayDate(expense.date);
}

function getMonthYearLabel(dateStr?: string): string {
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

function getCategoryIconAndStyle(category: string, title?: string) {
  const c = (category || "").toLowerCase();
  const t = (title || "").toLowerCase();

  if (
    c.includes("food") ||
    c.includes("dining") ||
    c.includes("grocer") ||
    c.includes("restaurant") ||
    t.includes("lunch") ||
    t.includes("dinner") ||
    t.includes("food") ||
    t.includes("meal")
  ) {
    return {
      icon: Utensils,
      bg: "bg-[#ffebe8] dark:bg-rose-950/40",
      text: "text-[#f43f5e] dark:text-rose-400",
      color: "#10b981",
    };
  }
  if (
    c.includes("transport") ||
    c.includes("fuel") ||
    c.includes("travel") ||
    c.includes("commute") ||
    t.includes("fuel") ||
    t.includes("petrol") ||
    t.includes("diesel") ||
    t.includes("gas") ||
    t.includes("cab") ||
    t.includes("uber") ||
    t.includes("auto")
  ) {
    return {
      icon: Fuel,
      bg: "bg-[#e8f1ff] dark:bg-blue-950/40",
      text: "text-[#3b82f6] dark:text-blue-400",
      color: "#3b82f6",
    };
  }
  if (
    c.includes("shop") ||
    c.includes("cloth") ||
    c.includes("mall") ||
    t.includes("cloth") ||
    t.includes("shoes") ||
    t.includes("amazon")
  ) {
    return {
      icon: ShoppingBag,
      bg: "bg-[#fff3e5] dark:bg-orange-950/40",
      text: "text-[#f97316] dark:text-orange-400",
      color: "#f97316",
    };
  }
  if (
    c.includes("house") ||
    c.includes("rent") ||
    c.includes("home") ||
    c.includes("bill") ||
    c.includes("utility")
  ) {
    return {
      icon: Home,
      bg: "bg-[#f5eeff] dark:bg-purple-950/40",
      text: "text-[#8b5cf6] dark:text-purple-400",
      color: "#8b5cf6",
    };
  }
  return {
    icon: MoreHorizontal,
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
    color: "#94a3b8",
  };
}

function Index() {
  const { user, profile } = useAuth();
  const unreadCount = useUnreadCount(user?.uid);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const name = profile?.username?.split(" ")[0] || t("User");
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? t("Good Morning") : hour < 17 ? t("Good Afternoon") : t("Good Evening");
  const userGreetingName = profile?.username?.split(" ")[0] || user?.displayName?.split(" ")[0] || t("User");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey());
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [showBalance, setShowBalance] = useState(true);

  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [incomeInput, setIncomeInput] = useState("");
  const [isDeleteIncomeOpen, setIsDeleteIncomeOpen] = useState(false);

  const joinDate = (profile as any)?.createdAt
    ? new Date((profile as any).createdAt.seconds * 1000)
    : undefined;

  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });

  const { data: incomes = [] } = useQuery({
    queryKey: ["incomes", user?.uid],
    queryFn: () => fetchIncomes(user!.uid),
    enabled: !!user,
  });

  const incomeMutation = useMutation({
    mutationFn: async (amount: number) => {
      await saveIncome(user!.uid, monthKey, amount);
    },
    onSuccess: (_data, amount) => {
      queryClient.invalidateQueries({ queryKey: ["incomes"] });
      setIsIncomeModalOpen(false);
      toast.success(t("Income updated successfully"));
      playMoneyAnimation({ type: "income", amount });
    },
    onError: () => {
      toast.error(t("Failed to update income"));
    },
  });

  const deleteIncomeMutation = useMutation({
    mutationFn: async () => {
      await removeIncome(user!.uid, monthKey);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["incomes"] });
      setIsDeleteIncomeOpen(false);
      setIsIncomeModalOpen(false);
      setIncomeInput("");
      toast.success(t("Income deleted"));
    },
    onError: () => {
      toast.error(t("Failed to delete income"));
    },
  });

  const handleSaveIncome = () => {
    const amount = Number(incomeInput);
    if (!isNaN(amount) && amount >= 0) {
      incomeMutation.mutate(amount);
    } else {
      toast.error(t("Please enter a valid amount"));
    }
  };

  const monthKey = selectedMonth; // e.g. "2026-10"
  const monthName = monthLabel(monthKey);
  const [selY, selM] = monthKey.split("-").map(Number);
  const selMonthDate = new Date(selY || 2000, (selM || 1) - 1, 1);
  const shortMonthName = formatDate(selMonthDate, { month: "short", year: "numeric" });
  const shortMonthOnly = formatDate(selMonthDate, { month: "short" });
  const longMonthOnly = formatDate(selMonthDate, { month: "long" });

  const monthExpenses = expenses.filter((e) => inMonth(e, monthKey));
  const mainMonthExpenses = monthExpenses.filter((e) => !e.isBudgetExpense);

  const currentIncome = incomes.find((i) => i.month === monthKey)?.amount || 0;
  const mainSpent = sumAmount(mainMonthExpenses);
  const status = incomeStatus(mainSpent, currentIncome);

  const recentExpenses = [...expenses]
    .filter((e) => !e.isBudgetExpense)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 15);
  const catTotals = categoryTotals(mainMonthExpenses);
  const dTotals = dailyTotals(mainMonthExpenses, monthKey);

  // Sorting categories by amount
  const sortedCategories = [...catTotals].sort((a, b) => b.value - a.value);

  // Dynamic user-specific amounts
  const balanceAmount = currentIncome > 0 ? currentIncome - mainSpent : -mainSpent;
  const incomeAmount = currentIncome;
  const expenseAmount = mainSpent;
  const savingsAmount = Math.max(0, currentIncome - mainSpent);

  // Comparison with previous month
  const [currY, currM] = monthKey.split("-").map(Number);
  const prevMonthKey = currM === 1 ? `${currY - 1}-12` : `${currY}-${String(currM - 1).padStart(2, "0")}`;
  const prevMonthExpenses = expenses.filter((e) => inMonth(e, prevMonthKey) && !e.isBudgetExpense);
  const prevMonthSpent = sumAmount(prevMonthExpenses);
  const hasComparison = prevMonthExpenses.length > 0 && prevMonthSpent > 0;
  const spentChangePercent = hasComparison ? Math.round(((mainSpent - prevMonthSpent) / prevMonthSpent) * 100) : 0;

  // Overview categories computation (strictly real data)
  const overviewCategories =
    mainSpent > 0 && sortedCategories.length > 0
      ? sortedCategories.slice(0, 4).map((cat) => {
          const percent = Math.round((cat.value / mainSpent) * 100);
          const { icon } = getCategoryIconAndStyle(cat.name);
          return {
            name: cat.name,
            percent,
            color: cat.color,
            icon,
          };
        })
      : [];

  if (mainSpent > 0 && sortedCategories.length > 4) {
    const top4Percent = overviewCategories.reduce((sum, c) => sum + c.percent, 0);
    overviewCategories.push({
      name: tk("Others"),
      percent: Math.max(0, 100 - top4Percent),
      color: "#94a3b8",
      icon: MoreHorizontal,
    });
  }

  const chartData =
    overviewCategories.length > 0
      ? overviewCategories.map((c) => ({
          name: c.name,
          value: c.percent > 0 ? c.percent : 1,
          color: c.color,
        }))
      : [{ name: tk("No expenses"), value: 1, color: "#cbd5e1" }];

  // Display transactions: purely user's real transactions
  const displayRecentExpenses = recentExpenses.map((e) => {
    const isIncome = (e.category || "").toLowerCase() === "income" || e.amount < 0;
    const displayTitle = e.title.startsWith("Paid to") || e.title.startsWith("Received from") || e.title.startsWith("Cashback from")
      ? e.title
      : isIncome ? t("Received from {name}", { name: e.title }) : t("Paid to {name}", { name: e.title });
    return {
      id: e.id,
      title: displayTitle,
      category: e.category,
      amount: Math.abs(e.amount),
      amountDisplay: Math.abs(e.amount).toLocaleString("en-IN"),
      timeLabel: formatExpenseTime(e),
      date: e.date,
      iconType: isIncome ? "received-up" : "paid",
      isReal: true,
      rawExpense: e,
    };
  });

  return (
    <AppShell>
      {/* ========================================================================= */}
      {/* MOBILE HOME — Forest Ink                                                    */}
      {/* ========================================================================= */}
      <div className="md:hidden -mx-4 relative min-h-screen bg-[#f5f5f7] font-[Poppins,ui-sans-serif,system-ui,sans-serif] dark:bg-background [&_h1]:font-[Poppins,ui-sans-serif,system-ui,sans-serif] [&_h3]:font-[Poppins,ui-sans-serif,system-ui,sans-serif]">
        {/* Hero (owner mockup, mobile) */}
        <section className="relative overflow-hidden rounded-b-[30px] bg-card shadow-[0_18px_40px_-28px_rgb(60_70_120/0.45)]">
          {/* Mountain sunrise photo */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[430px] select-none overflow-hidden" aria-hidden>
            <img src="/hero-mountains.jpg" alt="" className="ken-burns size-full object-cover object-[62%_40%]" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#1d2556]/35 via-[#25306a]/15 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#25306a]/45 via-[#3b3f86]/10 to-transparent" />
          </div>

          {/* Greeting + headline */}
          <div className="relative z-10 h-[372px] px-5 pt-[68px]">
            <p className="text-[14px] font-medium text-white/95 drop-shadow-sm">
              {timeGreeting}, {userGreetingName} <span className="wave inline-block">👋</span>
            </p>
            <h1 className="mt-4 text-[42px] font-medium leading-[1.05] tracking-[-0.015em] text-white drop-shadow-[0_2px_12px_rgb(0_0_0/0.25)] xs:text-[46px]">
              {t("Understand.")}
              <br />
              {t("Plan. Grow.")}
            </h1>
            <p className="mt-3 max-w-[270px] text-[14px] leading-snug text-white/90 drop-shadow-sm">
              {t("Take control of your money and build a more secure tomorrow.")}
            </p>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/85 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] shadow-[0_8px_24px_-10px_rgb(0_0_0/0.4)] backdrop-blur-md active:scale-95 [&>svg:last-child]:transition-transform data-[state=open]:[&>svg:last-child]:rotate-180">
                  <Calendar className="size-3.5" />
                  {shortMonthName}
                  <ChevronDown className="size-3.5 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-[280px] overflow-y-auto">
                {monthOptions(joinDate).map((m) => (
                  <DropdownMenuItem key={m} onClick={() => setSelectedMonth(m)}>
                    {monthLabel(m)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Frosted glass wave (two soft humps) */}
          <div className="relative z-10 -mt-[58px] h-[76px]" aria-hidden>
            <svg width="0" height="0" className="absolute">
              <defs>
                <clipPath id="dpWaveClipM" clipPathUnits="objectBoundingBox">
                  <path d="M0.0000,0.8000 C0.0917,0.7692 0.1750,0.7077 0.2500,0.5385 C0.3250,0.3538 0.3667,0.2615 0.4167,0.2615 C0.4750,0.2615 0.5167,0.4923 0.5750,0.5538 C0.6333,0.6154 0.6917,0.4615 0.7500,0.3385 C0.8000,0.2308 0.8417,0.2000 0.8833,0.2308 C0.9333,0.2692 0.9750,0.3385 1.0000,0.3692 L1,1 L0,1 Z" />
                </clipPath>
              </defs>
            </svg>
            <div className="absolute inset-0 bg-gradient-to-b from-white/50 via-white/85 to-white backdrop-blur-xl backdrop-saturate-150 [clip-path:url(#dpWaveClipM)] dark:from-[#1c1c1e]/50 dark:via-[#1c1c1e]/85 dark:to-card" />
            <svg viewBox="0 0 1200 130" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <path d="M0,104 C110,100 210,92 300,70 C390,46 440,34 500,34 C570,34 620,64 690,72 C760,80 830,60 900,44 C960,30 1010,26 1060,30 C1120,35 1170,44 1200,48" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>

          {/* Panel */}
          <div className="relative z-10 -mt-px bg-card px-5 pb-6">
            {/* This month + eye */}
            <div data-tour="summary" className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-[13.5px] font-medium text-foreground/80">{t("This Month")}</p>
                  <button
                    type="button"
                    onClick={() => setShowBalance(!showBalance)}
                    className="rounded-full p-0.5 text-muted-foreground transition-colors hover:text-foreground active:scale-90"
                    aria-label={t("Toggle balance visibility")}
                  >
                    {showBalance ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                  </button>
                </div>
                <p key={`mbal-${balanceAmount}`} className="value-pop num mt-1 truncate text-[32px] font-bold leading-none tracking-[-0.02em]">
                  {showBalance ? formatINR(balanceAmount) : "••••••••"}
                </p>
                {hasComparison ? (
                  <p className="mt-2 flex flex-wrap items-center gap-1 text-[12.5px] text-muted-foreground">
                    {tRich(
                      spentChangePercent <= 0 ? "<pct>{percent}%</pct> less spending than last month" : "<pct>{percent}%</pct> more spending than last month",
                      {
                        pct: (c) => (
                          <span className={cn("inline-flex items-center gap-0.5 font-semibold", spentChangePercent <= 0 ? "text-[#16a34a]" : "text-[#e5484d]")}>
                            {spentChangePercent <= 0 ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />}
                            {c}
                          </span>
                        ),
                      },
                      { percent: Math.abs(spentChangePercent) },
                    )}
                  </p>
                ) : (
                  <p className="mt-2 text-[12.5px] text-muted-foreground">{monthName}</p>
                )}
              </div>
            </div>

            {/* Cumulative spend chart */}
            <div className="mt-4 flex items-baseline justify-between gap-3">
              <p className="text-[12.5px] font-medium text-muted-foreground">{t("Spending this month")}</p>
              <p className="num text-[13px] font-semibold">{showBalance ? formatINR(mainSpent) : "••••"}</p>
            </div>
            <div className="relative mt-1 h-[96px] rounded-2xl bg-gradient-to-b from-[#f4f2ff] to-transparent dark:from-white/[0.04]">
              {mainSpent === 0 && (
                <p className="pointer-events-none absolute inset-x-0 top-[34%] text-center text-[12px] text-muted-foreground">
                  {t("No spending yet in {month}", { month: shortMonthName })}
                </p>
              )}
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={dTotals.map((d, i, arr) => ({ day: d.day, total: arr.slice(0, i + 1).reduce((s, x) => s + x.amount, 0) }))}
                  margin={{ top: 10, right: 6, left: 6, bottom: 4 }}
                >
                  <XAxis dataKey="day" hide />
                  <YAxis hide domain={[0, (dataMax: number) => Math.max(dataMax * 1.1, 1)]} />
                  <defs>
                    <linearGradient id="dpAreaM" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8b7cf6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#8b7cf6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="dpLineM" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#a5b4fc" />
                      <stop offset="100%" stopColor="#7c3aed" />
                    </linearGradient>
                  </defs>
                  <RechartsTooltip
                    formatter={(value: number) => [formatINR(value), t("Spent so far")]}
                    labelFormatter={(label) => t("Day {day}", { day: label })}
                    contentStyle={{ borderRadius: "14px", border: "none", boxShadow: "var(--shadow-float)", backgroundColor: "var(--color-card)", color: "var(--color-foreground)", fontSize: "12px" }}
                  />
                  <Area type="monotone" dataKey="total" stroke={mainSpent > 0 ? "url(#dpLineM)" : "#c4b5fd"} strokeWidth={2.5} isAnimationActive={mainSpent > 0} fill="url(#dpAreaM)" dot={false} activeDot={{ r: 4, fill: "#7c3aed", stroke: "#fff", strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {/* Day labels under the chart: the chart itself runs left to right in every language. */}
            <div dir="ltr" className="mt-1 flex justify-between px-1.5 text-[10.5px] text-muted-foreground">
              <span>1 {shortMonthOnly}</span>
              <span>{Math.ceil((dTotals.length || 30) / 2)} {shortMonthOnly}</span>
              <span>{dTotals.length || 30} {shortMonthOnly}</span>
            </div>

            {/* Gauge + breakdown */}
            <div className="mt-4 grid grid-cols-[120px_minmax(0,1fr)] items-center gap-5">
              <div className="relative size-[120px]">
                <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
                  <defs>
                    <linearGradient id="dpGaugeM" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="55%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#8b5cf6" />
                    </linearGradient>
                  </defs>
                  <circle cx="100" cy="100" r="84" fill="none" stroke="var(--color-secondary)" strokeWidth="16" />
                  <circle
                    cx="100"
                    cy="100"
                    r="84"
                    fill="none"
                    stroke="url(#dpGaugeM)"
                    strokeWidth="16"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${currentIncome > 0 ? Math.max(Math.min(status.percent, 100), 0.5) : 0} 100`}
                    strokeOpacity={currentIncome > 0 && status.percent > 0 ? 1 : 0}
                    className="transition-[stroke-dasharray] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  />
                </svg>
                <div className="absolute inset-[18px] grid place-items-center rounded-full bg-gradient-to-br from-white to-[#eef2f7] shadow-[inset_0_1px_0_#fff,0_10px_24px_-12px_rgb(60_70_120/0.45)] dark:from-[#2c2c2e] dark:to-[#1c1c1e]">
                  <div className="grid size-[44px] place-items-center rounded-[14px] bg-gradient-to-br from-white/90 to-[#dfe7f5] shadow-[0_6px_14px_-6px_rgb(40_60_120/0.5)] ring-1 ring-white dark:from-[#3a3a3c] dark:to-[#2c2c2e] dark:ring-white/10">
                    <Wallet className="size-5 text-[#2f4a7a] dark:text-[#c7d2fe]" />
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-[13.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-foreground/80"><span className="size-2 rounded-full bg-[#16a34a]" />{t("Income")}</span>
                  <span key={`mi-${incomeAmount}`} className="value-pop num truncate font-bold">{showBalance ? formatINR(incomeAmount) : "••••••"}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-foreground/80"><span className="size-2 rounded-full bg-[#f05252]" />{t("Expenses")}</span>
                  <span key={`me-${expenseAmount}`} className="value-pop num truncate font-bold">{showBalance ? formatINR(expenseAmount) : "••••••"}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-foreground/80"><span className="size-2 rounded-full bg-[#8b5cf6]" />{t("Income Used")}</span>
                  <span className="num font-bold">{currentIncome > 0 ? `${Math.round(status.percent)}%` : "—"}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-6 grid grid-cols-4 gap-1">
              <Link to="/add-expense" className="group flex flex-col items-center gap-2 active:scale-95">
                <span className="grid size-12 place-items-center rounded-full bg-[#fde8e8] text-[#ef4444] dark:bg-[#ef4444]/15">
                  <Plus className="size-5" />
                </span>
                <span className="text-center text-[11.5px] font-medium leading-tight">{t("Add Expense")}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setIncomeInput(currentIncome > 0 ? String(currentIncome) : "");
                  setIsIncomeModalOpen(true);
                }}
                className="group flex cursor-pointer flex-col items-center gap-2 active:scale-95"
              >
                <span className="grid size-12 place-items-center rounded-full bg-[#dcfce7] text-[#16a34a] dark:bg-[#16a34a]/15">
                  <ArrowUpRight className="size-5" />
                </span>
                <span className="text-center text-[11.5px] font-medium leading-tight">{t("Add Income")}</span>
              </button>
              <Link to="/budget" className="group flex flex-col items-center gap-2 active:scale-95">
                <span className="grid size-12 place-items-center rounded-full bg-[#ffedd5] text-[#ea580c] dark:bg-[#ea580c]/15">
                  <Target className="size-5" />
                </span>
                <span className="text-center text-[11.5px] font-medium leading-tight">{t("Set Budget")}</span>
              </Link>
              <Link to="/reports" className="group flex flex-col items-center gap-2 active:scale-95">
                <span className="grid size-12 place-items-center rounded-full bg-[#ede9fe] text-[#7c3aed] dark:bg-[#7c3aed]/15">
                  <BarChart3 className="size-5" />
                </span>
                <span className="text-center text-[11.5px] font-medium leading-tight">{t("View Reports")}</span>
              </Link>
            </div>

            {/* Insight */}
            <div className="mt-5 flex items-center gap-3 rounded-[20px] bg-card px-4 py-3 shadow-[0_10px_30px_-14px_rgb(60_70_120/0.35)] ring-1 ring-black/[0.05] dark:ring-white/10">
              <Sparkles className="size-4.5 shrink-0 text-[#8b5cf6]" />
              <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-foreground/80">
                <span className="font-semibold text-foreground">{t("Insight")} </span>
                {currentIncome > 0
                  ? mainSpent <= currentIncome
                    ? t("You saved {percent}% of your income this month.", { percent: (((currentIncome - mainSpent) / currentIncome) * 100).toFixed(1) })
                    : t("You spent {percent}% more than your income this month.", { percent: (((mainSpent - currentIncome) / currentIncome) * 100).toFixed(1) })
                  : t("Add your monthly income to see how much you save.")}
              </p>
              <div className="flex h-5 shrink-0 items-end gap-[3px]" aria-hidden>
                {dTotals.slice(-8).map((d, i, arr) => {
                  const max = Math.max(...arr.map((x) => x.amount), 1);
                  return (
                    <span
                      key={i}
                      className="w-[3px] rounded-full bg-[#22c55e]"
                      style={{ height: `${Math.max(18, (d.amount / max) * 100)}%`, opacity: 0.45 + (i / arr.length) * 0.55 }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <div className="stagger relative z-10 px-4 pt-4 space-y-3.5 pb-8">

          {/* This month overview */}
          <section className="surface p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="section-title">{t("This Month Overview")}</h3>
                <p className="eyebrow mt-0.5">{monthName}</p>
              </div>
              <div className="text-right">
                <p key={`sp-${expenseAmount}`} className="value-pop num origin-right text-[22px] font-semibold leading-none">
                  {formatINR(expenseAmount, true)}
                </p>
                <p className="eyebrow mt-1">{t("Spent")}</p>
              </div>
            </div>

            {expenseAmount > 0 && overviewCategories.length > 0 ? (
              <>
                <div className="mt-5 flex h-3 w-full gap-1">
                  {overviewCategories.map((cat, idx) => (
                    <div
                      key={idx}
                      className="h-full rounded-full animate-in fade-in-0 zoom-in-50 duration-700 [animation-fill-mode:backwards]"
                      style={{ width: `${Math.max(cat.percent, 3)}%`, backgroundColor: cat.color, animationDelay: `${200 + idx * 90}ms` }}
                    />
                  ))}
                </div>
                <div className="mt-5 space-y-3.5">
                  {overviewCategories.map((cat, idx) => {
                    const Icon = cat.icon;
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-3 animate-in fade-in-0 slide-in-from-right-3 duration-500 [animation-fill-mode:backwards]"
                        style={{ animationDelay: `${250 + idx * 70}ms` }}
                      >
                        <span
                          className="grid size-9 shrink-0 place-items-center rounded-xl"
                          style={{ backgroundColor: `color-mix(in oklab, ${cat.color} 15%, transparent)`, color: cat.color }}
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold" title={tCategory(cat.name)}>{tCategory(cat.name)}</span>
                        <div className="h-1.5 w-16 xs:w-20 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full" style={{ width: `${cat.percent}%`, backgroundColor: cat.color }} />
                        </div>
                        <span className="num w-10 text-right text-[13.5px] font-bold">{cat.percent}%</span>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="mt-4 flex flex-col items-center justify-center rounded-2xl bg-muted/60 py-7 text-center">
                <div className="mb-2.5 grid size-11 place-items-center rounded-full bg-card text-primary shadow-[var(--shadow-card)]">
                  <TrendingUp className="size-5 stroke-[1.9]" />
                </div>
                <p className="text-[13px] font-semibold">{t("No expenses recorded for {month}", { month: shortMonthName })}</p>
                <p className="mt-0.5 max-w-[250px] text-[12px] text-muted-foreground">
                  {t("Your category breakdown will appear here once you add expenses.")}
                </p>
              </div>
            )}
          </section>

          {/* Spending by Category (owner mockup, mobile) */}
          <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#e8ebfb] via-[#f0eefb] to-[#e6e8f9] p-3 dark:from-[#1d1f2e] dark:via-[#1c1c28] dark:to-[#1a1c2a]">
            {/* soft wave + mountain decor */}
            <svg className="pointer-events-none absolute inset-x-0 top-0 h-[110px] w-full" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden>
              <path d="M0,28 C70,8 120,80 200,60 C270,42 320,0 400,20 L400,0 L0,0 Z" fill="#c9d3f6" fillOpacity="0.55" />
              <path d="M0,48 C80,20 140,100 220,78 C290,60 340,26 400,42 L400,0 L0,0 Z" fill="#ffffff" fillOpacity="0.35" />
            </svg>
            <svg className="pointer-events-none absolute bottom-0 left-0 h-[110px] w-[260px]" viewBox="0 0 520 180" preserveAspectRatio="none" aria-hidden>
              <path d="M0,120 L70,70 L120,98 L190,40 L270,104 L330,82 L420,130 L520,150 L520,180 L0,180 Z" fill="#e7c8d6" fillOpacity="0.45" />
              <path d="M0,150 L90,108 L160,132 L240,96 L330,140 L520,165 L520,180 L0,180 Z" fill="#c4c4e8" fillOpacity="0.55" />
            </svg>

            <div className="relative rounded-[24px] bg-white/75 p-4 xs:p-5 shadow-[0_20px_40px_-24px_rgb(80_90_160/0.35)] ring-1 ring-white backdrop-blur-xl dark:bg-card/75 dark:ring-white/10">
              {/* Header */}
              <div className="flex items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#efeafe] to-[#ddd6fe] text-[#7c3aed] shadow-[0_8px_18px_-8px_rgb(124_58_237/0.5)] dark:from-[#2e2a55] dark:to-[#3b3570] dark:text-[#c4b5fd]">
                    <BarChart3 className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-semibold tracking-tight">{t("Spending by Category")}</h3>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">{t("Where your money went this month.")}</p>
                  </div>
                </div>
              </div>

              {(() => {
                const PALETTE = [
                  { from: "#c4a8fb", to: "#8b5cf6", tint: "#efe9fe", text: "#7c3aed" },
                  { from: "#a5c8fd", to: "#3b82f6", tint: "#e6efff", text: "#2563eb" },
                  { from: "#fed7a1", to: "#f59e0b", tint: "#fff3df", text: "#d97706" },
                  { from: "#a7f0d4", to: "#10b981", tint: "#e3f8f0", text: "#059669" },
                  { from: "#fbc0dc", to: "#ec4899", tint: "#fde7f2", text: "#db2777" },
                  { from: "#d3d8ee", to: "#94a3b8", tint: "#eef0f6", text: "#64748b" },
                ];
                const top = sortedCategories.slice(0, 5);
                const rest = sortedCategories.slice(5).reduce((s, c) => s + c.value, 0);
                const rows = [
                  ...top.map((c, i) => ({ name: c.name, value: c.value, p: PALETTE[i]!, Icon: categoryMeta(c.name).icon })),
                  ...(rest > 0 ? [{ name: tk("Others"), value: rest, p: PALETTE[5]!, Icon: MoreHorizontal }] : []),
                ];
                const maxVal = Math.max(...rows.map((r) => r.value), 1);
                return (
                  <>
                    {/* Total */}
                    <div className="mt-5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p key={`mtot-${mainSpent}`} className="value-pop num text-[34px] font-bold leading-none tracking-[-0.02em]">
                        {formatINR(mainSpent)}
                      </p>
                      <p className="mt-2 text-[13.5px] text-muted-foreground">{t("Total Spending in {month}", { month: longMonthOnly })}</p>
                      {hasComparison && (
                        <span
                          className={cn(
                            "mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold shadow-[0_6px_16px_-10px_rgb(0_0_0/0.3)]",
                            spentChangePercent > 0 ? "bg-[#fdecef] text-[#e5484d]" : "bg-[#e3f8ec] text-[#16a34a]"
                          )}
                        >
                          {spentChangePercent > 0 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
                          {spentChangePercent > 0 ? `+${spentChangePercent}%` : `${spentChangePercent}%`}
                          <span className="font-normal text-foreground/70">{t("vs last month")}</span>
                        </span>
                      )}
                    </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-medium shadow-[0_6px_16px_-8px_rgb(60_70_120/0.4)] ring-1 ring-black/[0.04] dark:bg-[#2c2c2e] [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180">
                        {selectedMonth === currentMonthKey() ? t("This Month") : shortMonthName}
                        <ChevronDown className="size-3.5 opacity-70" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-[280px] overflow-y-auto">
                      {monthOptions(joinDate).map((m) => (
                        <DropdownMenuItem key={m} onClick={() => setSelectedMonth(m)}>
                          {monthLabel(m)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                    </div>

                    {/* Donut */}
                    <div className="relative mx-auto mt-4 size-[236px] drop-shadow-[0_18px_24px_rgb(99_102_241/0.22)]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <defs>
                            {PALETTE.map((p, i) => (
                              <linearGradient key={i} id={`dpSegM${i}`} x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor={p.from} />
                                <stop offset="100%" stopColor={p.to} />
                              </linearGradient>
                            ))}
                          </defs>
                          <Pie
                            data={rows.length > 0 ? rows : [{ name: tk("None"), value: 1 }]}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={62}
                            outerRadius={112}
                            paddingAngle={rows.length > 1 ? 1.5 : 0}
                            cornerRadius={8}
                            stroke="rgba(255,255,255,0.9)"
                            strokeWidth={2}
                            startAngle={90}
                            endAngle={-270}
                          >
                            {(rows.length > 0 ? rows : [{ name: tk("None"), value: 1 }]).map((_, i) => (
                              <Cell key={i} fill={rows.length > 0 ? `url(#dpSegM${Math.min(i, 5)})` : "#e5e7f0"} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-[57px] grid place-items-center rounded-full bg-white shadow-[0_10px_24px_-10px_rgb(60_70_140/0.35),inset_0_1px_0_#fff] dark:bg-[#1c1c1e]">
                        <div className="text-center">
                          <p className="num text-[19px] font-bold leading-none">{formatINR(mainSpent)}</p>
                          <p className="mt-1.5 text-[12px] text-muted-foreground">{t("Total Spent")}</p>
                        </div>
                      </div>
                    </div>

                    <div className="my-5 h-px w-full bg-border/80" />

                    {/* Category list */}
                    <div className="space-y-4">
                      {rows.length > 0 ? (
                        rows.map((r) => (
                          <div key={r.name} className="grid grid-cols-[40px_minmax(0,1fr)_48px] items-center gap-3">
                            <span className="grid size-10 place-items-center rounded-[14px] shadow-[0_6px_14px_-8px_rgb(0_0_0/0.25)]" style={{ backgroundColor: r.p.tint, color: r.p.text }}>
                              <r.Icon className="size-[18px]" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="truncate text-[14px] font-semibold" title={tCategory(r.name)}>{tCategory(r.name)}</span>
                                <span className="num shrink-0 text-[14px] font-semibold">{formatINR(r.value)}</span>
                              </div>
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e8e9f1] dark:bg-white/10">
                                <div
                                  className="h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                                  style={{ width: `${Math.max((r.value / maxVal) * 100, 4)}%`, backgroundImage: `linear-gradient(90deg, ${r.p.from}, ${r.p.to})` }}
                                />
                              </div>
                            </div>
                            <span className="num text-right text-[12.5px] text-foreground/80">
                              {mainSpent > 0 ? ((r.value / mainSpent) * 100).toFixed(1) : "0.0"}%
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="flex flex-col items-center justify-center py-6 text-center">
                          <Wallet className="mb-2 size-7 text-muted-foreground/40" />
                          <p className="text-[13px] text-muted-foreground">{t("No spending data this month")}</p>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </section>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* DESKTOP HOME — dashboard (owner mockup)                                    */}
      {/* ========================================================================= */}
      <div className="hidden md:block font-[Poppins,ui-sans-serif,system-ui,sans-serif] [&_h1]:font-[Poppins,ui-sans-serif,system-ui,sans-serif] [&_h2]:font-[Poppins,ui-sans-serif,system-ui,sans-serif]">
        <section className="md-hero-in relative overflow-hidden bg-white dark:bg-card">
          {/* Mountain sunrise photo */}
          <div className="absolute inset-x-0 top-0 h-[540px] overflow-hidden" aria-hidden>
            <img src="/hero-mountains.jpg" alt="" className="ken-burns size-full object-cover object-[center_40%]" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#25306a]/45 via-[#3b3f86]/10 to-transparent" />
          </div>

          {/* Top bar */}
          <div className="relative z-10 flex items-center justify-between px-10 pt-7">
            <p className="text-[17px] font-medium text-white">
              {timeGreeting}, {userGreetingName} <span className="wave inline-block">👋</span>
            </p>
            <div className="flex items-center gap-2">
              <Link to="/expenses" aria-label={t("Search transactions")} className="grid size-11 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15">
                <Search className="size-[21px]" />
              </Link>
              <Link to="/notifications" data-tour="bell" aria-label={unreadCount ? t("Notifications, {count} unread", { count: unreadCount }) : t("Notifications")} className="relative grid size-11 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15">
                <Bell className="size-[21px]" />
                {unreadCount > 0 && (
                  <span key={unreadCount} className="pop-in absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white/80">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
              <Link to="/profile" aria-label={t("Profile")} className="ml-2 rounded-full ring-2 ring-white/70 transition-transform hover:scale-105">
                <Avatar photoURL={profile?.photoURL} name={profile?.username || t("User")} size={46} />
              </Link>
            </div>
          </div>

          {/* Headline */}
          <div className="relative z-10 h-[360px] px-10 pt-9">
            <h1 className="text-[66px] font-medium leading-[1.04] tracking-[-0.015em] text-white drop-shadow-[0_2px_12px_rgb(0_0_0/0.25)] lg:text-[76px]">
              {t("Understand.")}
              <br />
              {t("Plan. Grow.")}
            </h1>
            <p className="mt-4 max-w-[400px] text-[18px] leading-snug text-white/90">
              {t("Take control of your money and build a more secure tomorrow.")}
            </p>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/85 px-5 py-2.5 text-[15px] font-medium text-[#1d1d1f] shadow-[0_8px_24px_-10px_rgb(0_0_0/0.4)] backdrop-blur-md transition-colors hover:bg-white [&>svg:last-child]:transition-transform data-[state=open]:[&>svg:last-child]:rotate-180">
                  <Calendar className="size-4" />
                  {shortMonthName}
                  <ChevronDown className="size-4 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-[300px] overflow-y-auto">
                {monthOptions(joinDate).map((m) => (
                  <DropdownMenuItem key={m} onClick={() => setSelectedMonth(m)}>
                    {monthLabel(m)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Frosted glass wave (two soft humps, like the reference) */}
          <div className="relative z-10 -mt-[88px] h-[130px]" aria-hidden>
            <svg width="0" height="0" className="absolute">
              <defs>
                <clipPath id="dpWaveClip" clipPathUnits="objectBoundingBox">
                  <path d="M0.0000,0.8000 C0.0917,0.7692 0.1750,0.7077 0.2500,0.5385 C0.3250,0.3538 0.3667,0.2615 0.4167,0.2615 C0.4750,0.2615 0.5167,0.4923 0.5750,0.5538 C0.6333,0.6154 0.6917,0.4615 0.7500,0.3385 C0.8000,0.2308 0.8417,0.2000 0.8833,0.2308 C0.9333,0.2692 0.9750,0.3385 1.0000,0.3692 L1,1 L0,1 Z" />
                </clipPath>
              </defs>
            </svg>
            <div className="absolute inset-0 bg-gradient-to-b from-white/50 via-white/85 to-white backdrop-blur-xl backdrop-saturate-150 [clip-path:url(#dpWaveClip)] dark:from-[#1c1c1e]/50 dark:via-[#1c1c1e]/85 dark:to-card" />
            <svg viewBox="0 0 1200 130" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <path d="M0,104 C110,100 210,92 300,70 C390,46 440,34 500,34 C570,34 620,64 690,72 C760,80 830,60 900,44 C960,30 1010,26 1060,30 C1120,35 1170,44 1200,48" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>

          {/* Panel */}
          <div className="relative z-10 -mt-px bg-card px-10 pb-9">
            {/* Row 1: this month + chart | breakdown */}
            <div className="grid grid-cols-[minmax(0,1fr)_1px_300px] items-center gap-10">
              <div className="flex items-end gap-8">
                <div className="shrink-0">
                  <p className="text-[15px] font-medium text-foreground/80">{t("This Month")}</p>
                  <p key={`bal-${balanceAmount}`} className="value-pop num mt-1 text-[44px] font-bold leading-none tracking-[-0.02em]">
                    {formatINR(balanceAmount)}
                  </p>
                  {hasComparison ? (
                    <p className="mt-3 flex items-center gap-1 text-[14px] text-muted-foreground">
                      {tRich(
                        spentChangePercent <= 0 ? "<pct>{percent}%</pct> less spending than last month" : "<pct>{percent}%</pct> more spending than last month",
                        {
                          pct: (c) => (
                            <span className={cn("inline-flex items-center gap-0.5 font-semibold", spentChangePercent <= 0 ? "text-[#16a34a]" : "text-[#e5484d]")}>
                              {spentChangePercent <= 0 ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />}
                              {c}
                            </span>
                          ),
                        },
                        { percent: Math.abs(spentChangePercent) },
                      )}
                    </p>
                  ) : (
                    <p className="mt-3 text-[14px] text-muted-foreground">{monthName}</p>
                  )}
                </div>
                <div className="h-[110px] min-w-0 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={dTotals.map((d, i, arr) => ({ day: d.day, total: arr.slice(0, i + 1).reduce((s, x) => s + x.amount, 0) }))}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                    >
                      <XAxis dataKey="day" hide />
                      <YAxis hide domain={[0, (dataMax: number) => Math.max(dataMax * 1.1, 1)]} />
                      <defs>
                        <linearGradient id="dpArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#8b7cf6" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#8b7cf6" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="dpLine" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#a5b4fc" />
                          <stop offset="100%" stopColor="#7c3aed" />
                        </linearGradient>
                      </defs>
                      <RechartsTooltip
                        formatter={(value: number) => [formatINR(value), t("Spent so far")]}
                        labelFormatter={(label) => t("Day {day}", { day: label })}
                        contentStyle={{ borderRadius: "14px", border: "none", boxShadow: "var(--shadow-float)", backgroundColor: "var(--color-card)", color: "var(--color-foreground)", fontSize: "12px" }}
                      />
                      <Area type="monotone" dataKey="total" stroke={mainSpent > 0 ? "url(#dpLine)" : "#c4b5fd"} strokeWidth={3} isAnimationActive={mainSpent > 0} fill="url(#dpArea)" dot={false} activeDot={{ r: 5, fill: "#7c3aed", stroke: "#fff", strokeWidth: 2 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="h-24 w-px bg-border" />

              <div className="space-y-4 text-[15px]">
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-3 text-foreground/80"><span className="size-2.5 rounded-full bg-[#16a34a]" />{t("Income")}</span>
                  <span key={`i-${incomeAmount}`} className="value-pop num font-bold">{formatINR(incomeAmount)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-3 text-foreground/80"><span className="size-2.5 rounded-full bg-[#f05252]" />{t("Expenses")}</span>
                  <span key={`e-${expenseAmount}`} className="value-pop num font-bold">{formatINR(expenseAmount)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-3 text-foreground/80"><span className="size-2.5 rounded-full bg-[#8b5cf6]" />{t("Income Used")}</span>
                  <span className="num font-bold">{currentIncome > 0 ? `${Math.round(status.percent)}%` : "—"}</span>
                </div>
              </div>
            </div>

            {/* Row 2: gauge | actions + insight */}
            <div className="mt-8 grid grid-cols-[220px_1px_minmax(0,1fr)] items-center gap-10">
              <div className="relative mx-auto size-[210px]">
                <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
                  <defs>
                    <linearGradient id="dpGauge" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="55%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#8b5cf6" />
                    </linearGradient>
                  </defs>
                  <circle cx="100" cy="100" r="84" fill="none" stroke="var(--color-secondary)" strokeWidth="14" />
                  <circle
                    cx="100"
                    cy="100"
                    r="84"
                    fill="none"
                    stroke="url(#dpGauge)"
                    strokeWidth="14"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${currentIncome > 0 ? Math.max(Math.min(status.percent, 100), 0.5) : 0} 100`}
                    strokeOpacity={currentIncome > 0 && status.percent > 0 ? 1 : 0}
                    className="transition-[stroke-dasharray] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  />
                </svg>
                <div className="absolute inset-[30px] grid place-items-center rounded-full bg-gradient-to-br from-white to-[#eef2f7] shadow-[inset_0_1px_0_#fff,0_12px_30px_-12px_rgb(60_70_120/0.45)] dark:from-[#2c2c2e] dark:to-[#1c1c1e]">
                  <div className="grid size-[74px] place-items-center rounded-[22px] bg-gradient-to-br from-white/90 to-[#dfe7f5] shadow-[0_8px_20px_-8px_rgb(40_60_120/0.5)] ring-1 ring-white dark:from-[#3a3a3c] dark:to-[#2c2c2e] dark:ring-white/10">
                    <Wallet className="size-9 text-[#2f4a7a] dark:text-[#c7d2fe]" />
                  </div>
                </div>
              </div>

              <div className="h-28 w-px bg-border" />

              <div>
                <div className="grid grid-cols-4 gap-4">
                  <Link to="/add-expense" className="group flex flex-col items-center gap-3">
                    <span className="grid size-14 place-items-center rounded-full bg-[#fde8e8] text-[#ef4444] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-1 group-hover:scale-105 dark:bg-[#ef4444]/15">
                      <Plus className="size-6" />
                    </span>
                    <span className="text-[15px] font-medium">{t("Add Expense")}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setIncomeInput(currentIncome > 0 ? String(currentIncome) : "");
                      setIsIncomeModalOpen(true);
                    }}
                    className="group flex cursor-pointer flex-col items-center gap-3"
                  >
                    <span className="grid size-14 place-items-center rounded-full bg-[#dcfce7] text-[#16a34a] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-1 group-hover:scale-105 dark:bg-[#16a34a]/15">
                      <ArrowUpRight className="size-6" />
                    </span>
                    <span className="text-[15px] font-medium">{t("Add Income")}</span>
                  </button>
                  <Link to="/budget" className="group flex flex-col items-center gap-3">
                    <span className="grid size-14 place-items-center rounded-full bg-[#ffedd5] text-[#ea580c] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-1 group-hover:scale-105 dark:bg-[#ea580c]/15">
                      <Target className="size-6" />
                    </span>
                    <span className="text-[15px] font-medium">{t("Set Budget")}</span>
                  </Link>
                  <Link to="/reports" className="group flex flex-col items-center gap-3">
                    <span className="grid size-14 place-items-center rounded-full bg-[#ede9fe] text-[#7c3aed] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-1 group-hover:scale-105 dark:bg-[#7c3aed]/15">
                      <BarChart3 className="size-6" />
                    </span>
                    <span className="text-[15px] font-medium">{t("View Reports")}</span>
                  </Link>
                </div>

                <div className="mt-7 flex items-center gap-4 rounded-full bg-card px-6 py-3.5 shadow-[0_10px_30px_-14px_rgb(60_70_120/0.35)] ring-1 ring-black/[0.05] dark:ring-white/10">
                  <Sparkles className="size-5 shrink-0 text-[#8b5cf6]" />
                  <span className="text-[15px] font-semibold">{t("Insight")}</span>
                  <span className="min-w-0 flex-1 truncate text-[15px] text-foreground/80">
                    {currentIncome > 0
                      ? mainSpent <= currentIncome
                        ? t("You saved {percent}% of your income this month.", { percent: (((currentIncome - mainSpent) / currentIncome) * 100).toFixed(1) })
                        : t("You spent {percent}% more than your income this month.", { percent: (((mainSpent - currentIncome) / currentIncome) * 100).toFixed(1) })
                      : t("Add your monthly income to see how much you save.")}
                  </span>
                  <div className="flex h-6 shrink-0 items-end gap-[3px]" aria-hidden>
                    {dTotals.slice(-10).map((d, i, arr) => {
                      const max = Math.max(...arr.map((x) => x.amount), 1);
                      return (
                        <span
                          key={i}
                          className="w-[4px] rounded-full bg-[#22c55e]"
                          style={{ height: `${Math.max(18, (d.amount / max) * 100)}%`, opacity: 0.45 + (i / arr.length) * 0.55 }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Spending by Category (owner mockup) */}
        <section className="md-reveal relative mx-8 mb-10 mt-8 overflow-hidden rounded-[36px] bg-gradient-to-br from-[#e8ebfb] via-[#f0eefb] to-[#e6e8f9] p-8 dark:from-[#1d1f2e] dark:via-[#1c1c28] dark:to-[#1a1c2a]">
          {/* soft wave + mountain decor */}
          <svg className="pointer-events-none absolute inset-x-0 top-0 h-[170px] w-full" viewBox="0 0 1200 170" preserveAspectRatio="none" aria-hidden>
            <path d="M0,40 C200,10 360,120 600,90 C820,62 960,0 1200,30 L1200,0 L0,0 Z" fill="#c9d3f6" fillOpacity="0.55" />
            <path d="M0,70 C240,30 420,150 660,118 C860,92 1000,40 1200,64 L1200,0 L0,0 Z" fill="#ffffff" fillOpacity="0.35" />
          </svg>
          <svg className="pointer-events-none absolute bottom-0 left-0 h-[180px] w-[520px]" viewBox="0 0 520 180" preserveAspectRatio="none" aria-hidden>
            <path d="M0,120 L70,70 L120,98 L190,40 L270,104 L330,82 L420,130 L520,150 L520,180 L0,180 Z" fill="#e7c8d6" fillOpacity="0.45" />
            <path d="M0,150 L90,108 L160,132 L240,96 L330,140 L520,165 L520,180 L0,180 Z" fill="#c4c4e8" fillOpacity="0.55" />
          </svg>

          <div className="relative rounded-[30px] bg-white/70 p-8 xl:p-10 shadow-[0_30px_60px_-30px_rgb(80_90_160/0.35)] ring-1 ring-white backdrop-blur-xl dark:bg-card/70 dark:ring-white/10">
            {/* Header */}
            <div className="flex items-start justify-between gap-6">
              <div className="flex items-center gap-5">
                <span className="grid size-16 place-items-center rounded-[20px] bg-gradient-to-br from-[#efeafe] to-[#ddd6fe] text-[#7c3aed] shadow-[0_10px_24px_-10px_rgb(124_58_237/0.5)] dark:from-[#2e2a55] dark:to-[#3b3570] dark:text-[#c4b5fd]">
                  <BarChart3 className="size-7" />
                </span>
                <div>
                  <h2 className="text-[28px] font-semibold tracking-tight">{t("Spending by Category")}</h2>
                  <p className="mt-1 text-[16px] text-muted-foreground">{t("Where your money went this month.")}</p>
                </div>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[15px] font-medium shadow-[0_8px_20px_-10px_rgb(60_70_120/0.4)] ring-1 ring-black/[0.04] transition-colors hover:bg-[#f7f7fb] dark:bg-[#2c2c2e] [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180">
                    {selectedMonth === currentMonthKey() ? t("This Month") : shortMonthName}
                    <ChevronDown className="size-4 opacity-70" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[300px] overflow-y-auto">
                  {monthOptions(joinDate).map((m) => (
                    <DropdownMenuItem key={m} onClick={() => setSelectedMonth(m)}>
                      {monthLabel(m)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {(() => {
              const PALETTE = [
                { from: "#c4a8fb", to: "#8b5cf6", tint: "#efe9fe", text: "#7c3aed" },
                { from: "#a5c8fd", to: "#3b82f6", tint: "#e6efff", text: "#2563eb" },
                { from: "#fed7a1", to: "#f59e0b", tint: "#fff3df", text: "#d97706" },
                { from: "#a7f0d4", to: "#10b981", tint: "#e3f8f0", text: "#059669" },
                { from: "#fbc0dc", to: "#ec4899", tint: "#fde7f2", text: "#db2777" },
                { from: "#d3d8ee", to: "#94a3b8", tint: "#eef0f6", text: "#64748b" },
              ];
              const top = sortedCategories.slice(0, 5);
              const rest = sortedCategories.slice(5).reduce((s, c) => s + c.value, 0);
              const rows = [
                ...top.map((c, i) => ({ name: c.name, value: c.value, p: PALETTE[i]!, Icon: categoryMeta(c.name).icon })),
                ...(rest > 0 ? [{ name: tk("Others"), value: rest, p: PALETTE[5]!, Icon: MoreHorizontal }] : []),
              ];
              const maxVal = Math.max(...rows.map((r) => r.value), 1);
              return (
                <div className="mt-10 grid grid-cols-[auto_1px_minmax(0,1fr)] items-center gap-x-10 gap-y-8 2xl:grid-cols-[minmax(0,0.9fr)_auto_1px_minmax(0,1.25fr)]">
                  {/* Total */}
                  <div className="col-span-3 2xl:col-span-1">
                    <p key={`tot-${mainSpent}`} className="value-pop num text-[56px] font-bold leading-none tracking-[-0.02em]">
                      {formatINR(mainSpent)}
                    </p>
                    <p className="mt-3 text-[17px] text-muted-foreground">{t("Total Spending in {month}", { month: longMonthOnly })}</p>
                    {hasComparison && (
                      <span
                        className={cn(
                          "mt-6 inline-flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-semibold shadow-[0_8px_20px_-12px_rgb(0_0_0/0.3)]",
                          spentChangePercent > 0 ? "bg-[#fdecef] text-[#e5484d]" : "bg-[#e3f8ec] text-[#16a34a]"
                        )}
                      >
                        {spentChangePercent > 0 ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
                        {spentChangePercent > 0 ? `+${spentChangePercent}%` : `${spentChangePercent}%`}
                        <span className="font-normal text-foreground/70">{t("vs last month")}</span>
                      </span>
                    )}
                  </div>

                  {/* Donut */}
                  <div className="relative size-[300px] drop-shadow-[0_24px_30px_rgb(99_102_241/0.22)]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <defs>
                          {PALETTE.map((p, i) => (
                            <linearGradient key={i} id={`dpSeg${i}`} x1="0" y1="0" x2="1" y2="1">
                              <stop offset="0%" stopColor={p.from} />
                              <stop offset="100%" stopColor={p.to} />
                            </linearGradient>
                          ))}
                        </defs>
                        <Pie
                          data={rows.length > 0 ? rows : [{ name: tk("None"), value: 1 }]}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={78}
                          outerRadius={142}
                          paddingAngle={rows.length > 1 ? 1.5 : 0}
                          cornerRadius={10}
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={2}
                          startAngle={90}
                          endAngle={-270}
                        >
                          {(rows.length > 0 ? rows : [{ name: tk("None"), value: 1 }]).map((_, i) => (
                            <Cell key={i} fill={rows.length > 0 ? `url(#dpSeg${Math.min(i, 5)})` : "#e5e7f0"} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          formatter={(value: number, name) => [formatINR(value), tCategory(String(name))]}
                          contentStyle={{ borderRadius: "14px", border: "none", boxShadow: "var(--shadow-float)", backgroundColor: "var(--color-card)", color: "var(--color-foreground)" }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-[72px] grid place-items-center rounded-full bg-white shadow-[0_12px_30px_-10px_rgb(60_70_140/0.35),inset_0_1px_0_#fff] dark:bg-[#1c1c1e]">
                      <div className="text-center">
                        <p className="num text-[26px] font-bold leading-none">{formatINR(mainSpent)}</p>
                        <p className="mt-2 text-[15px] text-muted-foreground">{t("Total Spent")}</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-[300px] w-px bg-border/80" />

                  {/* Category list */}
                  <div className="space-y-5">
                    {rows.length > 0 ? (
                      rows.map((r) => (
                        <div key={r.name} className="grid grid-cols-[48px_minmax(0,1fr)_64px] items-center gap-4">
                          <span className="grid size-12 place-items-center rounded-2xl shadow-[0_6px_14px_-8px_rgb(0_0_0/0.25)]" style={{ backgroundColor: r.p.tint, color: r.p.text }}>
                            <r.Icon className="size-[22px]" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="truncate text-[16px] font-semibold" title={tCategory(r.name)}>{tCategory(r.name)}</span>
                              <span className="num shrink-0 text-[16px] font-semibold">{formatINR(r.value)}</span>
                            </div>
                            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8e9f1] dark:bg-white/10">
                              <div
                                className="h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
                                style={{ width: `${Math.max((r.value / maxVal) * 100, 4)}%`, backgroundImage: `linear-gradient(90deg, ${r.p.from}, ${r.p.to})` }}
                              />
                            </div>
                          </div>
                          <span className="num text-right text-[15px] text-foreground/80">
                            {mainSpent > 0 ? ((r.value / mainSpent) * 100).toFixed(1) : "0.0"}%
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="flex h-[260px] flex-col items-center justify-center text-center">
                        <Wallet className="mb-3 size-8 text-muted-foreground/40" />
                        <p className="text-[15px] text-muted-foreground">{t("No spending data this month")}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      </div>

      <ExpenseDetailsDialog
        expense={selectedExpense}
        open={!!selectedExpense}
        onOpenChange={(open) => !open && setSelectedExpense(null)}
      />

      <Dialog open={isIncomeModalOpen} onOpenChange={setIsIncomeModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{currentIncome > 0 ? t("Edit Monthly Income") : t("Add Monthly Income")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-1.5">
              <Label className="text-muted-foreground font-normal">{t("Month")}</Label>
              <div className="font-semibold text-lg">{monthName}</div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="income" className="font-semibold">
                {t("Monthly Income")}
              </Label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-muted-foreground">₹</span>
                <Input
                  id="income"
                  type="number"
                  placeholder="0"
                  className="pl-7 text-lg font-display"
                  value={incomeInput}
                  onChange={(e) => setIncomeInput(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 mt-4">
            {currentIncome > 0 && (
              <Button
                variant="ghost"
                onClick={() => setIsDeleteIncomeOpen(true)}
                disabled={deleteIncomeMutation.isPending || incomeMutation.isPending}
                className="mr-auto gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-4" />
                {t("Delete")}
              </Button>
            )}
            <Button variant="outline" onClick={() => setIsIncomeModalOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button
              onClick={handleSaveIncome}
              disabled={incomeMutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {incomeMutation.isPending ? t("Saving...") : t("Save")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDeleteIncomeOpen} onOpenChange={setIsDeleteIncomeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete income for {month}?", { month: monthName })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("This removes your {amount} income for {month}. Your expenses are not affected. You can add the income again anytime.", { amount: formatINR(currentIncome), month: monthName })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteIncomeMutation.isPending}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                deleteIncomeMutation.mutate();
              }}
              disabled={deleteIncomeMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteIncomeMutation.isPending ? t("Deleting...") : t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
