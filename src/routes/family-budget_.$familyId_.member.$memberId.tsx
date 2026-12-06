import { createFileRoute, Link, useParams, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Target, ArrowDownCircle, Info, Calendar, Plus, History } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { historyCutoff, historyLimited, visibleExpenses } from "@/lib/family-history";

import { AppShell, Avatar } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { useAuth } from "@/lib/auth";
import { dateLocale, formatDate, t, tCategory } from "@/lib/i18n";
import { fetchFamilyById, fetchFamilyMembers, fetchFamilyBudgets, fetchFamilyExpenses, fetchUsersByIds, setMemberHistory } from "@/lib/data";
import { currentMonthKey, categoryMeta, formatDisplayDate, formatINR, budgetStatus } from "@/lib/expense-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SetFamilyMemberBudgetDialog } from "@/components/SetFamilyMemberBudgetDialog";
import { AddFamilyExpenseDialog } from "@/components/AddFamilyExpenseDialog";
import { FamilyExpenseDetailsDialog } from "@/components/FamilyExpenseDetailsDialog";

export const Route = createFileRoute("/family-budget_/$familyId_/member/$memberId")({
  component: MemberProfileRoute,
});

function MemberProfileRoute() {
  const { familyId, memberId } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey());
  const [historySaving, setHistorySaving] = useState(false);
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  const { data: family, isLoading: familyLoading } = useQuery({
    queryKey: ["family", familyId],
    queryFn: () => fetchFamilyById(familyId),
  });

  const { data: members = [] } = useQuery({
    queryKey: ["familyMembers", familyId],
    queryFn: () => fetchFamilyMembers(familyId),
  });

  const memberInfo = members.find(m => m.userId === memberId);

  const { data: usersInfo = [] } = useQuery({
    queryKey: ["usersInfo", [memberId]],
    queryFn: () => fetchUsersByIds([memberId]),
    enabled: !!memberId,
  });

  const userInfo = usersInfo.find(u => u["uid"] === memberId);

  const { data: allBudgets = [] } = useQuery({
    queryKey: ["familyBudgets", familyId],
    queryFn: () => fetchFamilyBudgets(familyId),
  });

  const { data: everyExpense = [] } = useQuery({
    queryKey: ["familyExpenses", familyId],
    queryFn: () => fetchFamilyExpenses(familyId),
  });

  if (familyLoading) {
    return (
      <AppShell>
        <div className="fade-in py-12 text-center text-muted-foreground animate-pulse">{t("Loading member profile...")}</div>
      </AppShell>
    );
  }

  if (!family || !memberInfo || !userInfo) {
    return (
      <AppShell>
        <div className="fade-in py-12 text-center text-destructive">{t("Member not found in this family.")}</div>
      </AppShell>
    );
  }

  // Late joiners only see expenses added since they joined (src/lib/family-history.ts)
  const allExpenses = visibleExpenses(everyExpense, historyCutoff(user?.uid, family, members));
  const isOwnerViewing = family.ownerId === user?.uid;
  const canShareHistory = isOwnerViewing && historyLimited(memberInfo, family.ownerId);
  const historyShared = memberInfo.historyFrom === "all";

  async function toggleHistory(share: boolean) {
    setHistorySaving(true);
    try {
      await setMemberHistory(familyId, memberId, share, {
        familyName: family?.familyName || "the family",
        byName: profile?.username || "The owner",
      });
      queryClient.setQueryData(["familyMembers", familyId], (old: any[] = []) =>
        old.map((m) => (m.userId === memberId ? { ...m, historyFrom: share ? "all" : null } : m)),
      );
      toast.success(share ? t("{name} can now see the earlier history", { name: userInfo?.["username"] || t("Member") }) : t("Earlier history hidden again"));
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    } finally {
      setHistorySaving(false);
    }
  }

  // Filter budgets and expenses for this specific member
  const memberBudgets = allBudgets.filter(b => b.userId === memberId);
  const memberMonthBudgetDoc = memberBudgets.find(b => b.month === selectedMonth);
  const memberBudgetAmount = memberMonthBudgetDoc?.budget || 0;

  const memberExpenses = allExpenses.filter(e => e.addedBy === memberId);
  const monthExpenses = memberExpenses.filter(e => e.date.startsWith(selectedMonth));
  const totalSpent = monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const status = budgetStatus(totalSpent, memberBudgetAmount);
  const isMe = user?.uid === memberId;
  
  const statusColor = status.state === "exceeded" ? "text-destructive" : "text-emerald-600";
  const statusBg = status.state === "exceeded" ? "bg-destructive" : status.state === "near" ? "bg-amber-500" : "bg-emerald-500";

  // Build last 6 months for dropdown
  const monthsList = [];
  const d = new Date();
  for (let i = 0; i < 6; i++) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
    monthsList.push({ key, label });
    d.setMonth(d.getMonth() - 1);
  }

  const selectedMonthLabel = monthsList.find(m => m.key === selectedMonth)?.label || selectedMonth;

  return (
    <AppShell>
      <div className="stagger space-y-7 pb-8 md:mx-auto md:max-w-[980px] md:space-y-14 md:pt-4 md:pb-24">
        <div className="flex items-center gap-2 pt-1">
          <BackButton fallback={`/family-budget/${familyId}`} className="h-10 w-10 shrink-0 bg-secondary hover:bg-secondary/80" />
          <div className="flex-1" />
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="chip h-10 w-auto min-w-[172px] gap-2 rounded-full border-0 px-4 text-[15px] shadow-none focus:border-0 data-[state=open]:bg-foreground data-[state=open]:text-background">
              <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                <Calendar className="size-4 shrink-0 opacity-60" />
                <SelectValue className="truncate" />
              </div>
            </SelectTrigger>
            <SelectContent className="rounded-2xl p-1">
              {monthsList.map(m => (
                <SelectItem key={m.key} value={m.key} className="min-h-10 rounded-xl text-[15px]">{m.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Person-centric profile header (contact card) */}
        <div className="flex flex-col items-center text-center md:pt-6">
          <div className="pop-in rounded-full bg-card p-1 shadow-[var(--shadow-card)] md:mb-4 md:scale-[1.3]">
            <Avatar name={userInfo["username"] || t("User")} photoURL={userInfo["photoURL"]} size={92} />
          </div>
          <div className="mt-4 min-w-0 max-w-full">
            <h1 className="truncate text-[28px] leading-tight font-semibold tracking-tight md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">{userInfo["username"]}</h1>
            <p className="mt-1.5 inline-flex rounded-full bg-secondary px-2.5 py-0.5 text-[12px] md:mt-4 md:px-4 md:py-1 md:text-[15px] font-medium text-muted-foreground capitalize">{memberInfo.role === "owner" ? t("Owner") : memberInfo.role === "member" ? t("Member") : memberInfo.role}</p>
          </div>
          {isMe && (
            <SetFamilyMemberBudgetDialog familyId={familyId} month={selectedMonth} currentBudget={memberBudgetAmount} />
          )}
        </div>

        {/* Owner: share the expenses from before this member joined (with this member only) */}
        {canShareHistory && (
          <section className="rounded-[24px] bg-card p-5 shadow-[var(--shadow-card)] md:rounded-[32px] md:p-8">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <History className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="share-history" className="text-[15px] font-semibold md:text-[18px]">{t("Share earlier history")}</label>
                  <Switch id="share-history" checked={historyShared} disabled={historySaving} onCheckedChange={(v) => void toggleHistory(v)} />
                </div>
                <p className="mt-1 text-[13px] leading-snug text-muted-foreground md:text-[15px]">
                  {memberInfo.joinedAt?.seconds
                    ? t("{name} joined on {date}.", { name: userInfo["username"], date: formatDate(memberInfo.joinedAt.seconds * 1000, { day: "2-digit", month: "short", year: "numeric" }) })
                    : t("{name} joined on a later date.", { name: userInfo["username"] })}{" "}
                  {historyShared
                    ? t("They can see all expenses, including the ones added before they joined.")
                    : t("They only see expenses added after that. Turn this on to show them the earlier ones too. Other members are not affected.")}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Budget meter — the screen's light hero */}
        <section className="hero-card p-5 xs:p-6 md:rounded-[36px] md:p-12 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="truncate text-[15px] font-semibold tracking-tight md:text-[28px]">{t("{month} Overview", { month: selectedMonthLabel })}</h2>
            <p className="num shrink-0 rounded-full bg-secondary/70 px-2.5 py-0.5 text-[13px] md:px-4 md:py-1.5 md:text-[15px] font-medium dark:bg-white/5">
              {status.percent.toFixed(1)}% <span className="font-normal text-muted-foreground">{t("Used")}</span>
            </p>
          </div>

          <div className="mt-6 md:mt-12">
            <p className="text-[13px] text-muted-foreground md:text-[17px]">{t("Remaining")}</p>
            <p className={`num mt-1 truncate text-[38px] leading-none font-bold tracking-tight xs:text-[42px] md:mt-2 md:text-[64px] lg:text-[72px] ${status.state === "exceeded" ? "text-destructive" : "text-foreground"}`}>{formatINR(status.remaining)}</p>
          </div>

          <div className="mt-5 h-2 w-full overflow-hidden md:mt-10 md:h-2.5 rounded-full bg-foreground/[0.07] dark:bg-white/10">
            <div
              className={`h-full rounded-full ${status.state === "exceeded" ? "bg-destructive" : status.state === "near" ? "bg-chart-3" : "bg-primary"} transition-[width] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]`}
              style={{ width: `${Math.min(status.percent, 100)}%` }}
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 md:mt-8 md:gap-3">
            <div className="min-w-0 rounded-2xl bg-secondary/70 px-4 py-3 dark:bg-white/5 md:rounded-[22px] md:px-6 md:py-5">
              <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground md:text-[14px]">
                <Target className="size-3.5 text-primary" /> {t("My Budget")}
              </p>
              <p className="num mt-0.5 truncate text-[17px] font-semibold md:mt-1 md:text-[28px]">{formatINR(memberBudgetAmount)}</p>
            </div>
            <div className="min-w-0 rounded-2xl bg-secondary/70 px-4 py-3 dark:bg-white/5 md:rounded-[22px] md:px-6 md:py-5">
              <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground md:text-[14px]">
                <ArrowDownCircle className="size-3.5 text-chart-3" /> {t("Total Spent")}
              </p>
              <p key={totalSpent} className="value-pop num mt-0.5 origin-left truncate text-[17px] font-semibold md:mt-1 md:text-[28px]">{formatINR(totalSpent)}</p>
            </div>
          </div>

          {status.percent >= 100 && (
            <div className="slide-down mt-4 flex items-start gap-2 rounded-2xl bg-destructive/10 p-3 text-[13px] font-medium text-destructive">
              <Info className="mt-0.5 size-4 shrink-0" />
              <p>{t("Budget exceeded by {amount}", { amount: formatINR(totalSpent - memberBudgetAmount) })}</p>
            </div>
          )}
        </section>

        {/* Personal timeline */}
        <section>
          <div className="mb-2.5 flex items-center justify-between gap-3 px-1 md:mb-6">
            <h2 className="section-title min-w-0 truncate md:text-[40px] md:leading-[1.1] md:tracking-[-0.02em]">{t("{name}'s Expenses", { name: userInfo["username"] })}</h2>
            <Calendar className="size-4 shrink-0 text-muted-foreground" />
          </div>

          {monthExpenses.length === 0 ? (
            <div className="fade-in surface flex flex-col items-center justify-center px-6 py-10 text-center md:rounded-[28px] md:py-20">
              <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-secondary text-muted-foreground">
                <ArrowDownCircle className="size-6 stroke-[1.8]" />
              </div>
              <p className="max-w-[260px] text-[15px] text-muted-foreground">{t("No expenses added by {name} for this month.", { name: userInfo["username"] })}</p>
            </div>
          ) : (
            <div className="surface relative p-1.5 md:rounded-[28px] md:p-3">
              <span aria-hidden className="pointer-events-none absolute top-9 bottom-9 left-[36px] w-px bg-border md:top-12 md:bottom-12 md:left-[48px]" />
              <div className="stagger">
              {monthExpenses.map((exp) => {
                const meta = categoryMeta(exp.category);
                return (
                  <FamilyExpenseDetailsDialog key={exp.id} expense={exp} username={userInfo["username"] || t("Member")}>
                    <div className="flex min-h-[64px] items-center gap-3 px-2.5 py-2.5 md:min-h-[80px] md:gap-4 md:px-4">
                      <div className="relative z-[1] shrink-0 rounded-xl bg-card">
                        <div
                          className="grid size-10 place-items-center rounded-xl"
                          style={{ backgroundColor: `color-mix(in oklab, ${meta.color} 14%, transparent)`, color: meta.color }}
                        >
                          <meta.icon className="size-[18px]" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <p className="truncate text-[15px] font-medium tracking-tight text-foreground md:text-[17px]">{exp.title}</p>
                        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                          {tCategory(exp.category)} • {formatDisplayDate(exp.date)}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-primary">
                          {t("Added by {name}", { name: userInfo["username"] })}
                        </p>
                      </div>
                      <p className="num shrink-0 text-right text-[15px] font-semibold text-foreground md:text-[19px]">{formatINR(exp.amount)}</p>
                    </div>
                  </FamilyExpenseDetailsDialog>
                );
              })}
              </div>
            </div>
          )}
        </section>
      </div>
      {/* Floating Add Family Expense Button (Mobile) */}
      {isMe && (
        <div className="pop-in pointer-events-auto fixed right-5 bottom-28 z-50 md:hidden">
          <AddFamilyExpenseDialog
            familyId={familyId}
            customTrigger={
              <button className="group grid size-14 place-items-center rounded-full bg-card text-primary shadow-[0_2px_6px_rgb(0_0_0/0.06),0_12px_32px_-8px_rgb(0_0_0/0.22)] ring-1 ring-black/[0.04] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-90 dark:bg-secondary dark:ring-white/10">
                <Plus className="size-6 stroke-[2.4] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-90" />
              </button>
            }
          />
        </div>
      )}
    </AppShell>
  );
}
