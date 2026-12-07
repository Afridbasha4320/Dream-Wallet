import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Download,
  Loader2,
  BarChart3,
  FileText,
  PlusCircle,
  Receipt,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { historyCutoff, visibleExpenses } from "@/lib/family-history";
import {
  fetchExpenses,
  fetchIncomes,
  fetchBudgets,
  fetchFamilies,
  fetchFamilyExpenses,
  fetchFamilyMembers,
  fetchFamilyBudgets,
} from "@/lib/data";
import {
  todayISO,
  inMonth,
  monthLabel,
  sumAmount,
  BUDGET_RED_AT,
  type Expense,
} from "@/lib/expense-utils";
import { AppShell } from "@/components/AppShell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { generateMonthlyPDFReport, type MonthlyReportData } from "@/lib/pdf-report-generator";
import {
  getFirstExpenseDate,
  getEligibleReportMonths,
  getReportDateRange,
} from "@/lib/report-dates";
import { dateLocale, t } from "@/lib/i18n";

export const Route = createFileRoute("/reports")({
  component: ReportsPage,
});

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  const prevY = d.getFullYear();
  const prevM = String(d.getMonth() + 1).padStart(2, "0");
  return `${prevY}-${prevM}`;
}

function formatINRSpaced(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(abs);
  return `${isNegative ? "- " : ""}₹ ${formatted}`;
}

function formatShortMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(dateLocale(), { month: "short", year: "numeric" });
}

// 3D Emerald Wallet Emblem
function WalletEmblem3D({ className = "size-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="walletFront" x1="6" y1="8" x2="42" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10B981" />
          <stop stopColor="#047857" />
          <stop stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id="walletFlap" x1="6" y1="12" x2="42" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect x="4" y="10" width="40" height="28" rx="8" fill="url(#walletFront)" />
      <path d="M4 18C4 13.5817 7.58172 10 12 10H36C40.4183 10 44 13.5817 44 18V21H4V18Z" fill="url(#walletFlap)" />
      <rect x="28" y="18" width="16" height="12" rx="4" fill="#065F46" />
      <circle cx="35" cy="24" r="2.5" fill="#6EE7B7" />
    </svg>
  );
}

// Circular Donut Progress Ring for Budget Utilisation
function BudgetDonutRing({ percent }: { percent: number }) {
  const cleanPercent = Math.min(Math.max(percent, 0), 100);
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (cleanPercent / 100) * circumference;

  return (
    <div className="relative size-13 flex items-center justify-center shrink-0">
      <svg className="size-full -rotate-90 transform" viewBox="0 0 48 48">
        <circle
          cx="24"
          cy="24"
          r={radius}
          stroke="currentColor"
          strokeWidth="4.5"
          className="text-[#e8e8ed] dark:text-white/10"
          fill="none"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          stroke="currentColor"
          strokeWidth="4.5"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${percent >= BUDGET_RED_AT ? "text-destructive" : percent >= 80 ? "text-chart-3" : "text-primary"} transition-[stroke-dashoffset] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]`}
          fill="none"
        />
      </svg>
      <span className="num absolute text-[11px] font-semibold text-foreground">
        {cleanPercent}%
      </span>
    </div>
  );
}

function ReportsPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  // Queries
  const { data: expenses = [], isLoading: isLoadingExpenses } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });

  const { data: incomes = [] } = useQuery({
    queryKey: ["incomes", user?.uid],
    queryFn: () => fetchIncomes(user!.uid),
    enabled: !!user,
  });

  const { data: budgets = [] } = useQuery({
    queryKey: ["budgets", user?.uid],
    queryFn: () => fetchBudgets(user!.uid),
    enabled: !!user,
  });

  const { data: families = [] } = useQuery({
    queryKey: ["families", user?.uid],
    queryFn: () => fetchFamilies(user!.uid),
    enabled: !!user,
  });

  const primaryFamily = families[0] || null;
  const { data: everyFamilyExpense = [] } = useQuery({
    queryKey: ["familyExpenses", primaryFamily?.id],
    queryFn: () => fetchFamilyExpenses(primaryFamily!.id, user!.uid),
    enabled: !!primaryFamily && !!user,
  });
  const { data: primaryMembers = [] } = useQuery({
    queryKey: ["familyMembers", primaryFamily?.id],
    queryFn: () => fetchFamilyMembers(primaryFamily!.id),
    enabled: !!primaryFamily,
  });
  // Late joiners only see expenses added since they joined (src/lib/family-history.ts)
  const familyExpenses = useMemo(
    () => visibleExpenses(everyFamilyExpense, historyCutoff(user?.uid, primaryFamily, primaryMembers)),
    [everyFamilyExpense, user?.uid, primaryFamily, primaryMembers],
  );

  const { data: familyBudgets = [] } = useQuery({
    queryKey: ["familyBudgets", primaryFamily?.id],
    queryFn: () => fetchFamilyBudgets(primaryFamily!.id),
    enabled: !!primaryFamily,
  });

  // 1. Identify user's first expense date strictly from Firestore expense records
  const firstExpenseDate = useMemo(() => {
    return getFirstExpenseDate(expenses);
  }, [expenses]);

  // 2. Generate eligible calendar months dynamically from first expense month up to current real calendar month
  const eligibleMonths = useMemo(() => {
    return getEligibleReportMonths(firstExpenseDate);
  }, [firstExpenseDate]);

  // Current real calendar month
  const realCurrentMonth = todayISO().slice(0, 7);

  // Selected month state (defaults to real current month, or the latest available eligible month)
  const [selectedMonth, setSelectedMonth] = useState(() => {
    return realCurrentMonth;
  });

  // Sync selectedMonth if it falls outside eligible range
  useEffect(() => {
    if (eligibleMonths.length > 0 && !eligibleMonths.includes(selectedMonth)) {
      setSelectedMonth(eligibleMonths[0]);
    }
  }, [eligibleMonths, selectedMonth]);

  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showAllMonths, setShowAllMonths] = useState(false);

  // Active Month reporting boundaries (cutoff date = today for current month)
  const activeDateRange = useMemo(() => {
    return getReportDateRange(selectedMonth);
  }, [selectedMonth]);

  const activeShortLabel = formatShortMonthLabel(selectedMonth);

  // Filter expenses strictly within the reporting period
  // (Includes all valid expenses - both regular and budget expenses!)
  const monthExpenses = useMemo(() => {
    return expenses
      .filter((e) => e.date >= activeDateRange.startDate && e.date <= activeDateRange.endDate)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }, [expenses, activeDateRange]);

  const spent = sumAmount(monthExpenses);
  const income = incomes.find((i) => i.month === selectedMonth)?.amount || 0;
  const budgetObj = budgets.find((b) => b.month === selectedMonth);
  const budget = budgetObj?.budget || 0;
  const netSavings = income - spent;

  // Authoritative Budget Spending:
  // Check if user has expenses flagged as isBudgetExpense for this month (from Budget page)
  const budgetTrackedExpenses = useMemo(() => {
    return monthExpenses.filter((e) => e.isBudgetExpense);
  }, [monthExpenses]);

  // If user recorded expenses on Budget page, use those; otherwise if budget is set, all month expenses count
  const budgetSpent = useMemo(() => {
    if (budgetTrackedExpenses.length > 0) {
      return sumAmount(budgetTrackedExpenses);
    }
    return spent;
  }, [budgetTrackedExpenses, spent]);

  const budgetPercent = budget > 0 ? Math.min(Math.round((budgetSpent / budget) * 100), 100) : 0;

  // Family summary for selected month
  const familySummary = useMemo(() => {
    if (!primaryFamily || !primaryFamily.familyName) return null;
    const thisMonthFamilyExpenses = familyExpenses.filter(
      (e: any) => e.date >= activeDateRange.startDate && e.date <= activeDateRange.endDate
    );
    const totalFamilySpent = thisMonthFamilyExpenses.reduce((sum, e) => sum + e.amount, 0);
    const userContribution = thisMonthFamilyExpenses
      .filter((e) => (e as any).addedBy === user?.uid || (e as any).userId === user?.uid)
      .reduce((sum, e) => sum + e.amount, 0);

    const fBudgetObj = familyBudgets.find((b) => b.month === selectedMonth && ((b as any).addedBy === user?.uid || (b as any).userId === user?.uid));
    const totalFamilyBudget = fBudgetObj?.budget || 0;

    if (totalFamilySpent === 0 && userContribution === 0 && totalFamilyBudget === 0) {
      return null;
    }

    return {
      familyName: primaryFamily.familyName,
      familyBudget: totalFamilyBudget,
      familySpent: totalFamilySpent,
      userContribution,
    };
  }, [primaryFamily, familyExpenses, familyBudgets, activeDateRange, selectedMonth, user]);

  const visibleMonths = showAllMonths ? eligibleMonths : eligibleMonths.slice(0, 4);

  // PDF Download Trigger
  const handleDownloadReport = async (targetMonth: string = selectedMonth) => {
    try {
      setIsGeneratingPDF(true);

      const range = getReportDateRange(targetMonth);

      // Filter all expenses strictly within the calculated date range
      const targetExpenses = expenses
        .filter((e) => e.date >= range.startDate && e.date <= range.endDate)
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

      const targetSpent = sumAmount(targetExpenses);
      const targetIncome = incomes.find((i) => i.month === targetMonth)?.amount || 0;
      const targetBudgetObj = budgets.find((b) => b.month === targetMonth);
      const targetBudget = targetBudgetObj?.budget || 0;

      // Authoritative budget spent calculation matching the Budget page
      const targetBudgetExpenses = targetExpenses.filter((e) => e.isBudgetExpense);
      const targetBudgetSpent =
        targetBudgetExpenses.length > 0 ? sumAmount(targetBudgetExpenses) : targetSpent;

      // Preceding Month Baseline
      const pMonthKey = getPreviousMonthKey(targetMonth);
      const pRange = getReportDateRange(pMonthKey);
      const pExpenses = expenses.filter((e) => e.date >= pRange.startDate && e.date <= pRange.endDate);
      const pSpent = sumAmount(pExpenses);
      const pIncome = incomes.find((i) => i.month === pMonthKey)?.amount || 0;

      let targetFamilyData: MonthlyReportData["familyData"] = null;
      if (primaryFamily && primaryFamily.familyName) {
        const tfExpenses = familyExpenses.filter(
          (e: any) => e.date >= range.startDate && e.date <= range.endDate
        );
        const tfSpent = tfExpenses.reduce((sum, e) => sum + e.amount, 0);
        const tfUserContrib = tfExpenses
          .filter((e) => (e as any).addedBy === user?.uid || (e as any).userId === user?.uid)
          .reduce((sum, e) => sum + e.amount, 0);
        const tfBudgetObj = familyBudgets.find((b) => b.month === targetMonth && ((b as any).addedBy === user?.uid || (b as any).userId === user?.uid));

        if (tfSpent > 0 || tfUserContrib > 0 || (tfBudgetObj?.budget || 0) > 0) {
          targetFamilyData = {
            familyName: primaryFamily.familyName,
            familyBudget: tfBudgetObj?.budget || 0,
            familySpent: tfSpent,
            userContribution: tfUserContrib,
          };
        }
      }

      await generateMonthlyPDFReport({
        userName: profile?.username || user?.displayName || "Dream Pocket User",
        userEmail: profile?.email || user?.email || "",
        monthKey: targetMonth,
        monthLabel: range.monthLabel,
        startDate: range.startDate,
        endDate: range.endDate,
        statusLabel: range.statusLabel,
        cutoffDay: range.cutoffDay,
        totalDaysInMonth: range.totalDaysInMonth,
        income: targetIncome,
        budget: targetBudget,
        budgetSpent: targetBudgetSpent,
        spent: targetSpent,
        expenses: targetExpenses,
        previousMonthData: {
          monthKey: pMonthKey,
          monthLabel: pRange.monthLabel,
          income: pIncome,
          spent: pSpent,
        },
        familyData: targetFamilyData,
      });

      toast.success(t("{month} statement downloaded successfully!", { month: monthLabel(targetMonth) }));
    } catch (err: any) {
      console.error("PDF generation error:", err);
      toast.error(t("Failed to generate PDF statement. Please try again."));
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  return (
    <AppShell>
      <div className="relative min-h-screen pb-36">
        {/* Header */}
        <div className="relative mx-auto max-w-2xl px-4 pt-3 sm:px-6 md:max-w-[1100px] md:pt-2">
          {/* Top Bar: Back & Calendar Dropdown */}
          <div className="relative flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  navigate({ to: "/profile" });
                }
              }}
              className="group grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
              aria-label={t("Back")}
            >
              <ArrowLeft className="size-[19px] stroke-[2.3] transition-[translate] duration-200 group-hover:-translate-x-0.5" />
            </button>

            {eligibleMonths.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="group pop-in grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[scale,background-color,color] duration-200 hover:bg-secondary/80 active:scale-90 data-[state=open]:bg-foreground data-[state=open]:text-background"
                    aria-label={t("Select Statement Month")}
                  >
                    <Calendar className="size-[18px] stroke-[2]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[280px] overflow-y-auto">
                  {eligibleMonths.map((m) => {
                    const range = getReportDateRange(m);
                    return (
                      <DropdownMenuItem
                        key={m}
                        onClick={() => setSelectedMonth(m)}
                        className={selectedMonth === m ? "bg-primary/10 font-medium text-primary" : ""}
                      >
                        {monthLabel(m)} {range.isCurrentMonth ? t("(Current)") : ""}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {/* Header Title */}
          <div className="slide-down relative mt-4 md:mt-10 md:text-center">
            <h1 className="font-display text-[34px] font-semibold leading-tight tracking-tight text-foreground sm:text-[40px] md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">
              {t("Reports")}
            </h1>
            <p className="mt-0.5 text-[15px] text-muted-foreground md:mt-3 md:text-[21px] md:leading-[1.38]">
              {t("Your Financial Insights")}
            </p>
          </div>
        </div>

        {/* Content Container */}
        <div className="stagger mx-auto max-w-2xl px-4 sm:px-6 md:grid md:max-w-[1100px] md:grid-cols-2 md:items-start md:gap-x-6 md:pb-12">
          {/* Document letterhead — Dream Pocket branded */}
          <div className="surface relative mt-6 flex items-center overflow-hidden p-4 md:col-span-2 md:mx-auto md:mt-10 md:w-full md:max-w-[640px] md:rounded-full md:px-6 md:py-4">
            <div className="flex shrink-0 items-center gap-2.5">
              <WalletEmblem3D className="size-10 drop-shadow-md" />
              <div className="leading-[1.1]">
                <p className="font-display text-[14px] font-semibold tracking-tight text-foreground">Dream</p>
                <p className="font-display text-[14px] font-semibold tracking-tight text-primary">Pocket</p>
              </div>
            </div>

            <div className="mx-4 h-10 w-px shrink-0 bg-border" />

            <div className="min-w-0">
              <div className="mb-0.5 flex items-center gap-1.5">
                <BarChart3 className="size-4 stroke-[2.5] text-primary" />
                <span className="truncate font-display text-[14px] font-semibold tracking-tight text-foreground">
                  {t("Monthly Financial Report")}
                </span>
              </div>
              <p className="line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">
                {t("Detailed insights of your income, expenses, budget and family spending.")}
              </p>
            </div>
          </div>

          {/* Check: If User Has No Expense History, Show Empty State */}
          {eligibleMonths.length === 0 ? (
            <div className="surface mt-6 space-y-4 p-8 text-center md:col-span-2 md:rounded-[36px] md:px-16 md:py-20">
              <div className="mx-auto grid size-16 place-items-center rounded-[18px] bg-secondary text-muted-foreground">
                <Receipt className="size-7 stroke-[1.8]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-[19px] font-semibold tracking-tight text-foreground">
                  {t("No Expense Records Found")}
                </h3>
                <p className="mx-auto max-w-sm text-[14px] leading-relaxed text-muted-foreground">
                  {t("Monthly financial statements and reports are generated from your actual expense activity. Record your first expense to unlock automated monthly reports.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ to: "/add-expense" })}
                className="group btn-pill btn-primary h-12 cursor-pointer px-6 text-[16px] font-semibold"
              >
                <PlusCircle className="size-[18px]" />
                <span>{t("Record First Expense")}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Section: This Month at a Glance */}
              <div className="mt-8 space-y-3 md:mt-14 md:space-y-5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="section-title text-[20px] md:text-[32px] md:leading-[1.125] md:tracking-[-0.02em]">
                    {t("This Month at a Glance")}
                  </h2>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="chip group cursor-pointer">
                        <span>{activeShortLabel}</span>
                        <ChevronDown className="size-3.5 opacity-60 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-data-[state=open]:rotate-180" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-[280px] overflow-y-auto">
                      {eligibleMonths.map((m) => {
                        const range = getReportDateRange(m);
                        return (
                          <DropdownMenuItem
                            key={m}
                            onClick={() => setSelectedMonth(m)}
                            className={selectedMonth === m ? "bg-primary/10 font-medium text-primary" : ""}
                          >
                            {monthLabel(m)} {range.isCurrentMonth ? t("(Current)") : ""}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Glance Card — forest ink */}
                <div className="hero-card space-y-4 p-4 xs:p-5 md:space-y-8 md:rounded-[36px] md:p-10 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">

                  {/* Row 1: 3 Financial Metrics */}
                  <div className="stagger grid grid-cols-3 gap-1.5 xs:gap-2 md:grid-cols-1 md:gap-3">
                    <div className="min-w-0 rounded-2xl bg-secondary/70 px-2.5 py-3 dark:bg-white/5 xs:px-3 md:rounded-[22px] md:px-6 md:py-5">
                      <p className="truncate whitespace-nowrap text-[11px] text-muted-foreground xs:text-[11.5px] md:text-[15px]" title={t("Total Income")}>{t("Total Income")}</p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span key={`inc-${income}`} className="value-pop num origin-left truncate text-[15px] font-semibold tracking-tight text-foreground sm:text-[17px] md:text-[40px] md:font-bold md:tracking-[-0.025em]">
                          {formatINRSpaced(income)}
                        </span>
                        <span className="pop-in grid size-[18px] shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
                          <ArrowUp className="size-2.5 stroke-[3]" />
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 rounded-2xl bg-secondary/70 px-2.5 py-3 dark:bg-white/5 xs:px-3 md:rounded-[22px] md:px-6 md:py-5">
                      <p className="truncate whitespace-nowrap text-[11px] text-muted-foreground xs:text-[11.5px] md:text-[15px]" title={t("Total Expenses")}>{t("Total Expenses")}</p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span key={`exp-${spent}`} className="value-pop num origin-left truncate text-[15px] font-semibold tracking-tight text-foreground sm:text-[17px] md:text-[40px] md:font-bold md:tracking-[-0.025em]">
                          {formatINRSpaced(spent)}
                        </span>
                        <span className="pop-in grid size-[18px] shrink-0 place-items-center rounded-full bg-[#ff3b30]/12 text-[#ff3b30]">
                          <ArrowDown className="size-2.5 stroke-[3]" />
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 rounded-2xl bg-primary/10 px-2.5 py-3 text-primary xs:px-3 md:rounded-[22px] md:px-6 md:py-5">
                      <p className="truncate whitespace-nowrap text-[11px] text-primary/80 xs:text-[11.5px] md:text-[15px]" title={t("Net Savings")}>{t("Net Savings")}</p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span key={`net-${netSavings}`} className="value-pop num origin-left truncate text-[15px] font-semibold tracking-tight text-primary sm:text-[17px] md:text-[40px] md:font-bold md:tracking-[-0.025em]">
                          {formatINRSpaced(netSavings)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Horizontal Divider */}
                  <div className="h-px w-full bg-border" />

                  {/* Row 2: Budget Utilisation */}
                  <div
                    onClick={() => navigate({ to: "/budget" })}
                    className="group -mx-2 flex cursor-pointer items-center justify-between rounded-2xl px-2 py-1.5 transition-[background-color,scale] duration-200 hover:bg-secondary/60 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <BudgetDonutRing percent={budgetPercent} />
                      <div>
                        <p className="font-display text-[15px] font-semibold tracking-tight text-foreground">
                          {t("Budget Utilisation")}
                        </p>
                        <p className="num mt-0.5 text-[13px] text-muted-foreground">
                          {budget > 0 ? t("{spent} of {budget}", { spent: formatINRSpaced(budgetSpent), budget: formatINRSpaced(budget) }) : t("No budget set — tap to set one")}
                        </p>
                      </div>
                    </div>

                    <ChevronRight className="size-[17px] stroke-[2.4] text-muted-foreground/50 transition-[translate] duration-200 group-hover:translate-x-0.5" />
                  </div>
                </div>
              </div>

              {/* Section: Monthly Reports — statement timeline */}
              <div className="mt-8 space-y-3 md:mt-14 md:space-y-5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="section-title text-[20px] md:text-[32px] md:leading-[1.125] md:tracking-[-0.02em]">
                    {t("Monthly Reports")}
                  </h2>

                  {eligibleMonths.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllMonths(!showAllMonths)}
                      className="group -mr-2 flex min-h-10 cursor-pointer items-center gap-0.5 rounded-full px-3 text-[15px] text-primary transition-[background-color,scale] duration-200 hover:bg-primary/10 active:scale-95"
                    >
                      <span>{showAllMonths ? t("Show Less") : t("View All")}</span>
                      <ChevronRight className="size-3.5 stroke-[2.5] transition-[translate] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-x-0.5" />
                    </button>
                  )}
                </div>

                {/* List of Eligible Months */}
                <div className="stagger group-list md:rounded-[28px] md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.05)]">
                  {visibleMonths.map((m) => {
                    const isSelected = selectedMonth === m;

                    return (
                      <div
                        key={m}
                        onClick={() => setSelectedMonth(m)}
                        className={`group relative flex min-h-[64px] cursor-pointer items-center justify-between px-4 py-2.5 shadow-none md:min-h-[84px] md:px-6 md:after:left-[84px] transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:left-[68px] after:right-0 after:h-px after:bg-border last:after:hidden active:bg-secondary/80 ${
                          isSelected
                            ? "bg-primary/[0.06]"
                            : "hover:bg-muted/70"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`relative grid size-10 shrink-0 place-items-center rounded-[11px] transition-[background-color,color] duration-200 ${
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            <FileText className="size-5 stroke-[2]" />
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-[16px] font-medium tracking-[-0.012em] text-foreground">
                              {monthLabel(m)}
                            </p>
                            <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
                              {t("Income • Expense • Budget • Family")}
                            </p>
                          </div>
                        </div>

                        <div className="ml-2 flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium transition-colors duration-200 ${
                              isSelected
                                ? "bg-primary text-primary-foreground"
                                : "bg-primary/10 text-primary"
                            }`}
                          >
                            {t("Ready")}
                          </span>
                          <ChevronRight
                            className={`size-[17px] stroke-[2.4] transition-[translate] duration-200 group-hover:translate-x-0.5 ${
                              isSelected ? "text-primary" : "text-muted-foreground/45"
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom Pinned Action — frosted bar */}
        {eligibleMonths.length > 0 && (
          <div className="frosted slide-up-nav fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-[0_-1px_0_var(--border)] md:left-[248px] md:pb-4">
            <div className="mx-auto max-w-2xl md:flex md:max-w-[1100px] md:justify-center">
              <button
                type="button"
                onClick={() => handleDownloadReport(selectedMonth)}
                disabled={isGeneratingPDF}
                className="group btn-pill btn-primary h-12 w-full cursor-pointer px-4 text-[16px] md:h-auto md:w-auto md:px-[22px] md:py-[11px] md:text-[17px] md:font-normal font-semibold outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-60"
              >
                {isGeneratingPDF ? (
                  <>
                    <Loader2 className="size-5 animate-spin" />
                    <span>{t("Generating Report…")}</span>
                  </>
                ) : (
                  <>
                    <Download className="size-[18px] stroke-[2.2]" />
                    <span className="truncate">{t("Generate & Download Report (PDF)")}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
