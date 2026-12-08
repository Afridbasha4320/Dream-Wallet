import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GroupAvatar } from "@/components/GroupAvatar";
import { EditGroupDialog } from "@/components/EditGroupDialog";
import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Luggage, ArrowLeft, Target, Calendar, Search, Filter, Users, Home, Sprout, Wallet, TrendingUp, PieChart as PieChartIcon, Heart, Leaf, AlertCircle, ChevronRight, Plus, CalendarDays, MoreVertical, X, Pin, Lock, BadgeCheck, Paperclip, ShieldCheck, UserPlus, Camera, Pencil } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { AppShell, Avatar } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { dateLocale, formatDate, t, tCategory, tRich } from "@/lib/i18n";
import { fetchFamilyById, fetchFamilyMembers, fetchFamilyBudgets, fetchFamilyExpenses, fetchUsersByIds, subscribeFamilyLive } from "@/lib/data";
import { currentMonthKey, categoryMeta, formatDisplayDate, formatINR, budgetStatus, type FamilyMember } from "@/lib/expense-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

import { AddFamilyMemberDialog } from "@/components/AddFamilyMemberDialog";
import { DeleteFamilyButton } from "@/components/DeleteFamilyButton";
import { toast } from "sonner";
import { AddFamilyExpenseDialog } from "@/components/AddFamilyExpenseDialog";
import { FamilyExpenseDetailsDialog } from "@/components/FamilyExpenseDetailsDialog";
import { BackButton } from "@/components/BackButton";
import { historyCutoff, visibleExpenses } from "@/lib/family-history";
import { chatOrder, runningTotals, dayTotals, shortDate } from "@/lib/family-chat";
import { todayISO } from "@/lib/expense-utils";
import { buildWeeks, dateGuard, isPayer, isTravelOn, travelFromWeek, weekLabel, weekStart, type TravelWeekDoc } from "@/lib/travel";
import { PaymentProofSheet, TravelSettingsSection, TravelWeeksSheet, WeekActivity, WeekSummaryCard } from "@/components/TravelTracker";

export const Route = createFileRoute("/family-budget/$familyId")({
  // ?week=<monday> (from a travel notification) opens that week's summary
  validateSearch: (s: Record<string, unknown>): { week?: string } =>
    typeof s.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.week) ? { week: s.week } : {},
  component: FamilyDetailsRoute,
});

function FamilyDetailsRoute() {
  const { familyId } = Route.useParams();
  const { week: weekParam } = Route.useSearch();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey());
  const [searchQuery, setSearchQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [infoOpen, setInfoOpen] = useState(false);
  const [editGroup, setEditGroup] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** The expense just added: the chat scrolls to it and flashes it once. */
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [weekDocs, setWeekDocs] = useState<Record<string, TravelWeekDoc>>({});
  const [weeksOpen, setWeeksOpen] = useState(false);
  // Travel payer: the "+" sheet to upload the payment screenshot. After tapping Pay (the UPI app
  // opens), coming back to the app opens it by itself for that week.
  const [proofOpen, setProofOpen] = useState(false);
  const [proofWeek, setProofWeek] = useState<string | null>(null);
  const awaitingProof = useRef<string | null>(null);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible" || !awaitingProof.current) return;
      setProofWeek(awaitingProof.current);
      awaitingProof.current = null;
      setProofOpen(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const onPay = (weekId: string) => {
    awaitingProof.current = weekId;
    setProofWeek(weekId);
    setWeeksOpen(false);
  };
  const [focusWeek, setFocusWeek] = useState<string | null>(null);

  // Queries
  const { data: family, isLoading: familyLoading } = useQuery({
    queryKey: ["family", familyId],
    queryFn: () => fetchFamilyById(familyId),
    enabled: !!familyId && !!user,
  });

  const { data: members = [], isLoading: membersLoading } = useQuery({
    queryKey: ["familyMembers", familyId],
    queryFn: () => fetchFamilyMembers(familyId),
    enabled: !!familyId && !!user,
  });

  const queryClient = useQueryClient();

  useEffect(() => {
    // Wait for sign-in (Firebase ready) before listening — fixes crash on refresh / direct link
    if (!familyId || !user) return;
    
    // Live: family (pendingMemberIds, travel settings), members, expenses, travel weeks
    return subscribeFamilyLive(familyId, user.uid, {
      family: (f) => queryClient.setQueryData(["family", familyId], f),
      members: (m) => queryClient.setQueryData(["familyMembers", familyId], m),
      expenses: (e) => queryClient.setQueryData(["familyExpenses", familyId], e),
      travelWeeks: setWeekDocs,
      gone: () => {
        toast(t("This group was deleted."));
        void queryClient.invalidateQueries({ queryKey: ["families"] });
        void navigate({ to: "/family-budget", replace: true });
      },
    });
  }, [familyId, queryClient, user, navigate]);

  const activeMembers = members.filter(m => m.status === "active");
  const activeMemberIds = activeMembers.map(m => m.userId);
  const pendingIds = (family?.pendingMemberIds as string[]) || [];
  const allUserIds = [...new Set([...activeMemberIds, ...pendingIds])];

  const { data: usersInfo = [] } = useQuery({
    queryKey: ["usersInfo", allUserIds],
    queryFn: () => fetchUsersByIds(allUserIds),
    enabled: allUserIds.length > 0,
  });

  const { data: budgets = [] } = useQuery({
    queryKey: ["familyBudgets", familyId],
    queryFn: () => fetchFamilyBudgets(familyId),
    enabled: !!familyId && !!user,
  });

  const { data: allExpenses = [], isLoading: expensesLoading } = useQuery({
    queryKey: ["familyExpenses", familyId],
    queryFn: () => fetchFamilyExpenses(familyId, user!.uid),
    enabled: !!familyId && !!user,
  });

  // A member who joined later sees only expenses added since they joined (unless the owner shared more)
  const historyFrom = historyCutoff(user?.uid, family, members);
  const expenses = visibleExpenses(allExpenses, historyFrom);
  const hiddenHistory = allExpenses.length - expenses.length;

  // Derived State
  const monthBudgets = budgets.filter(b => b.month === selectedMonth);
  // Total Family Budget = SUM of all active members' budgets for the month
  const totalFamilyBudget = activeMembers.reduce((sum, member) => {
    const b = monthBudgets.find(bud => bud.userId === member.userId);
    return sum + (b?.budget || 0);
  }, 0);
  
  const monthExpenses = expenses.filter(e => e.date.startsWith(selectedMonth));
  const totalFamilySpent = monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const status = budgetStatus(totalFamilySpent, totalFamilyBudget);
  const isOwner = family?.ownerId === user?.uid;

  // Travel Tracker Mode (optional; nothing below changes when it is off)
  const travel = family?.travel;
  const travelOn = isTravelOn(travel);
  const fromWeek = travelOn ? travelFromWeek(travel) : null;
  const weeks = travelOn ? buildWeeks(expenses, weekDocs, todayISO()) : [];
  // Expenses already paid in Travel Tracker can't be deleted (the payment record lists them)
  const travelPaidIds = new Set(Object.values(weekDocs).flatMap((w) => w.paidIds ?? []));
  const travelGuard = (d: string) =>
    dateGuard(d, weekDocs, isOwner, (id) => t("The week of {week} is already paid. Pick a date in an unpaid week, or ask the group admin to add it.", { week: weekLabel(id, dateLocale()) }));
  const weekById = new Map(weeks.map((w) => [w.id, w]));
  const canPay = isPayer(travel, user?.uid);
  const thisWeek = weekById.get(weekStart(todayISO()));
  const travelPending = weeks.reduce((sum, w) => sum + w.unpaidTotal, 0);
  
  const statusColor = status.state === "exceeded" ? "text-destructive" : "text-emerald-600";
  const statusBg = status.tone === "red" ? "bg-destructive" : status.tone === "amber" ? "bg-amber-500" : "bg-emerald-500";

  const COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#ef4444"];
  const pieData = activeMembers.map((member, i) => {
    const memExps = monthExpenses.filter(e => e.addedBy === member.userId);
    const spent = memExps.reduce((sum, e) => sum + Number(e.amount), 0);
    const u = usersInfo.find(ui => ui["uid"] === member.userId);
    return {
      name: u?.["username"] || t("Member"),
      value: spent,
      color: COLORS[i % COLORS.length]
    };
  }).filter(d => d.value > 0);
  // Group info: every active member's share of this month's spending (zero included), biggest first.
  const contributions = activeMembers
    .map((member, i) => ({
      userId: member.userId,
      color: COLORS[i % COLORS.length],
      amount: monthExpenses.filter(e => e.addedBy === member.userId).reduce((sum, e) => sum + Number(e.amount), 0),
    }))
    .sort((a, b) => b.amount - a.amount);

  // Build last 6 months for dropdown
  const monthsList = [];
  const d = new Date();
  for (let i = 0; i < 6; i++) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
    monthsList.push({ key, label });
    d.setMonth(d.getMonth() - 1);
  }

  // A back-dated expense can open an older month than the list shows.
  if (!monthsList.some(m => m.key === selectedMonth)) {
    const [yy, mm] = selectedMonth.split("-").map(Number);
    monthsList.push({ key: selectedMonth, label: new Date(yy, mm - 1, 1).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" }) });
    monthsList.sort((a, b) => (a.key < b.key ? 1 : -1));
  }

  const selectedMonthLabel = monthsList.find(m => m.key === selectedMonth)?.label || selectedMonth;

  let filteredExpenses = monthExpenses;
  if (searchQuery.trim()) {
    const lowerQ = searchQuery.toLowerCase();
    filteredExpenses = filteredExpenses.filter(e => e.title.toLowerCase().includes(lowerQ) || e.category.toLowerCase().includes(lowerQ));
  }
  if (memberFilter !== "all") {
    filteredExpenses = filteredExpenses.filter(e => e.addedBy === memberFilter);
  }

  // Group info behaves like a screen: the phone/browser Back button closes it (WhatsApp style)
  useEffect(() => {
    if (!infoOpen) return;
    const openedAt = window.location.pathname;
    window.history.pushState(window.history.state, "", window.location.href);
    let popped = false;
    const onPop = () => {
      popped = true;
      setInfoOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      // Closed with the back arrow / overlay: drop the extra history entry we added
      if (!popped && window.location.pathname === openedAt) window.history.back();
    };
  }, [infoOpen]);

  // Chat view: keep the newest expense in view (like a messaging app), or the one just added
  const justAddedShown = !!justAdded && filteredExpenses.some(e => e.id === justAdded);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (justAdded) {
      const node = el.querySelector<HTMLElement>(`[data-expense-id="${justAdded}"]`);
      if (node) {
        node.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
    }
    el.scrollTop = el.scrollHeight;
  }, [filteredExpenses.length, selectedMonth, expensesLoading, familyLoading, justAdded, justAddedShown]);

  // Opened from a travel notification: show that week
  useEffect(() => {
    if (!weekParam || !travelOn) return;
    setFocusWeek(weekParam);
    setWeeksOpen(true);
  }, [weekParam, travelOn]);

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(null), 2600);
    return () => window.clearTimeout(timer);
  }, [justAdded, justAddedShown]);

  if (familyLoading) {
    return (
      <AppShell>
        <div className="fade-in py-12 text-center text-muted-foreground animate-pulse">{t("Loading family details...")}</div>
      </AppShell>
    );
  }

  if (!family) {
    return (
      <AppShell>
        <div className="fade-in py-12 text-center text-destructive">{t("Family not found.")}</div>
      </AppShell>
    );
  }

  // ---- Chat presentation (display only) ----
  const memberName = (uid: string) => usersInfo.find(ui => ui["uid"] === uid)?.["username"] || t("Member");
  const memberPhoto = (uid: string) => usersInfo.find(ui => ui["uid"] === uid)?.["photoURL"];
  const NAME_COLORS = ["#06a77d", "#3b82f6", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#dc2626"];
  const nameColor = (uid: string) => {
    const i = activeMembers.findIndex(m => m.userId === uid);
    return NAME_COLORS[(i < 0 ? 0 : i) % NAME_COLORS.length];
  };
  const chatMessages = chatOrder(filteredExpenses);
  const runningTotal = runningTotals(chatMessages);
  const dayTotal = dayTotals(chatMessages);
  const shownTotal = chatMessages.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const isFiltered = !!searchQuery.trim() || memberFilter !== "all";
  const [msYear, msMonth] = selectedMonth.split("-").map(Number);
  const monthShort = new Date(msYear, msMonth - 1, 1).toLocaleDateString(dateLocale(), { month: "long" });
  // The weekly summary card goes right after the last travel expense of each week in view.
  const lastOfWeek = new Map<string, string>();
  if (travelOn && !isFiltered) for (const e of chatMessages) if (e.travel) lastOfWeek.set(weekStart(e.date), e.id);
  const payerNames = (travel?.payerIds ?? []).map((u) => (u === user?.uid ? t("You") : memberName(u)));
  const dayLabel = (iso: string) => {
    const dt = new Date(`${iso}T00:00:00`);
    if (isNaN(dt.getTime())) return iso;
    const today = new Date();
    const y = new Date();
    y.setDate(today.getDate() - 1);
    if (dt.toDateString() === today.toDateString()) return t("Today");
    if (dt.toDateString() === y.toDateString()) return t("Yesterday");
    return formatDate(dt, { day: "2-digit", month: "short", year: "numeric" });
  };
  const timeLabel = (secs?: number) =>
    secs ? new Date(secs * 1000).toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" }) : "";
  const subtitleNames = activeMembers
    .map(m => (m.userId === user?.uid ? t("You") : memberName(m.userId).split(" ")[0]))
    .sort((a, b) => (a === t("You") ? -1 : b === t("You") ? 1 : 0))
    .join(", ");
  const filterNote = (() => {
    const q = searchQuery.trim();
    if (memberFilter === "all") return q ? t("Showing matching expenses for “{query}”", { query: q }) : t("Showing matching expenses");
    if (memberFilter === user?.uid) return q ? t("Showing your expenses for “{query}”", { query: q }) : t("Showing your expenses");
    const name = memberName(memberFilter);
    return q ? t("Showing {name}'s expenses for “{query}”", { name, query: q }) : t("Showing {name}'s expenses", { name });
  })();
  const memberCount = (n: number) => t(n === 1 ? "{n} member" : "{n} members", { n });

  return (
    <AppShell>
      <div className="fixed inset-0 z-40 flex flex-col bg-[#eef0f4] dark:bg-[#0b0b0d] md:left-[248px] [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
        {/* ===== Chat header (Paytm / WhatsApp style) ===== */}
        <header className="relative z-20 flex h-[64px] shrink-0 items-center gap-1 border-b border-black/[0.06] bg-white px-1.5 pt-[env(safe-area-inset-top)] dark:border-white/[0.08] dark:bg-[#1c1c1e] md:h-[72px] md:px-4">
          <BackButton fallback="/family-budget" className="size-10 shrink-0 bg-transparent shadow-none hover:bg-black/[0.05] dark:hover:bg-white/10" />
          <Sheet open={infoOpen} onOpenChange={setInfoOpen}>
            <SheetTrigger asChild>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 pr-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/5">
                <GroupAvatar name={family.familyName} photoUrl={family.photoUrl} className="size-11 bg-[#fbd5d5] text-[15px] font-semibold text-[#9b1c1c] dark:bg-[#5b2121] dark:text-[#fecaca]" />
                <span className="min-w-0">
                  <span className="block truncate text-[16.5px] font-semibold leading-tight text-[#1d1d1f] dark:text-white">{family.familyName}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{subtitleNames || memberCount(activeMembers.length)}</span>
                </span>
              </button>
            </SheetTrigger>

            {/* ===== Group info ===== */}
            <SheetContent side="right" className="w-full overflow-y-auto border-0 bg-[#f4f5f8] p-0 sm:max-w-[420px] dark:bg-[#111113] [&>button:first-child]:hidden">
              <SheetHeader className="sticky top-0 z-10 flex-row items-center gap-1 space-y-0 border-b border-black/[0.06] bg-white px-1.5 pt-[env(safe-area-inset-top)] text-left dark:border-white/[0.08] dark:bg-[#1c1c1e]">
                <SheetClose asChild>
                  <button type="button" aria-label={t("Back to chat")} className="grid size-10 shrink-0 place-items-center rounded-full text-[#1d1d1f] transition-colors hover:bg-black/[0.05] active:scale-95 dark:text-white dark:hover:bg-white/10">
                    <ArrowLeft className="size-[22px]" />
                  </button>
                </SheetClose>
                <SheetTitle className="flex h-[60px] items-center text-[18px] font-semibold">{t("Group info")}</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col items-center bg-white px-6 pb-6 pt-8 text-center dark:bg-[#1c1c1e]">
                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => setEditGroup(true)}
                    aria-label={t("Change group photo")}
                    className="relative rounded-full outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <GroupAvatar name={family.familyName} photoUrl={family.photoUrl} className="size-24 bg-[#fbd5d5] text-[30px] font-semibold text-[#9b1c1c] dark:bg-[#5b2121] dark:text-[#fecaca]" />
                    <span className="absolute -right-0.5 -bottom-0.5 grid size-9 place-items-center rounded-full bg-[#0a8a5f] text-white shadow-md ring-[3px] ring-white dark:ring-[#1c1c1e]">
                      <Camera className="size-[18px]" />
                    </span>
                  </button>
                ) : (
                  <GroupAvatar name={family.familyName} photoUrl={family.photoUrl} className="size-24 bg-[#fbd5d5] text-[30px] font-semibold text-[#9b1c1c] dark:bg-[#5b2121] dark:text-[#fecaca]" />
                )}
                <h2 className="mt-4 flex max-w-full items-center gap-1.5 text-[22px] font-semibold tracking-tight">
                  <span className="min-w-0 break-words">{family.familyName}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setEditGroup(true)}
                      aria-label={t("Edit group")}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-[#0a8a5f] transition-colors hover:bg-[#0a8a5f]/10 active:scale-95 dark:text-[#34d399]"
                    >
                      <Pencil className="size-[18px]" />
                    </button>
                  )}
                </h2>
                <p className="mt-1 text-[14px] text-muted-foreground">{t(activeMembers.length === 1 ? "Family · {n} member" : "Family · {n} members", { n: activeMembers.length })}</p>
              </div>

              <div className="mt-2 bg-white pb-2 dark:bg-[#1c1c1e]">
                <p className="px-5 pb-1 pt-4 text-[13px] font-medium text-muted-foreground">{memberCount(activeMembers.length)}</p>
                {isOwner && (
                  <AddFamilyMemberDialog familyId={familyId} customTrigger={
                    <button type="button" className="flex w-full items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/5">
                      <span className="grid size-11 place-items-center rounded-full bg-[#0a8a5f] text-white">
                        <UserPlus className="size-5" />
                      </span>
                      <span className="text-[15.5px] font-medium">{t("Add member")}</span>
                    </button>
                  } />
                )}
                {activeMembers.map(member => (
                  <Link
                    key={member.userId}
                    to="/family-budget/$familyId/member/$memberId"
                    params={{ familyId, memberId: member.userId }}
                    replace
                    className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/5"
                  >
                    <Avatar name={memberName(member.userId)} photoURL={memberPhoto(member.userId)} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-medium">
                        {member.userId === user?.uid ? t("You") : memberName(member.userId)}
                      </span>
                      <span className="block truncate text-[13px] text-muted-foreground">{t("Tap to view profile & expenses")}</span>
                    </span>
                    {member.role === "owner" ? (
                      <span className="rounded-md bg-[#0a8a5f]/10 px-2 py-0.5 text-[11.5px] font-medium text-[#0a8a5f]">{t("Owner")}</span>
                    ) : (
                      <ChevronRight className="size-4 text-muted-foreground" />
                    )}
                  </Link>
                ))}
                {pendingIds.map(userId => (
                  <div key={userId} className="flex items-center gap-4 px-5 py-3 opacity-60">
                    <span className="rounded-full border border-dashed border-muted-foreground/50 p-[1px] grayscale">
                      <Avatar name={memberName(userId)} photoURL={memberPhoto(userId)} size={42} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-medium text-muted-foreground">{memberName(userId)}</span>
                      <span className="block text-[13px] text-muted-foreground">{t("Invitation pending")}</span>
                    </span>
                  </div>
                ))}
              </div>

              {user && (
                <TravelSettingsSection
                  familyId={familyId}
                  meUid={user.uid}
                  isAdmin={isOwner}
                  travel={travel}
                  members={activeMembers}
                  nameOf={memberName}
                />
              )}

              <div className="mt-2 bg-white px-5 py-5 dark:bg-[#1c1c1e]">
                <div className="flex items-center justify-between">
                  <p className="text-[14px] font-semibold">{t("Expense Contributions")}</p>
                  <span className="text-[12px] text-muted-foreground">{selectedMonthLabel}</span>
                </div>

                {/* Family overview — combined figures (shown once) */}
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] text-muted-foreground">{t("Total Expenses")}</p>
                    <p key={totalFamilySpent} className="value-pop num origin-left truncate text-[26px] font-bold leading-tight tracking-tight">{formatINR(totalFamilySpent)}</p>
                  </div>
                  {status.percent < 100 ? (
                    <span className="mb-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0a8a5f]/10 px-2.5 py-0.5 text-[11.5px] font-medium text-[#0a8a5f]"><Leaf className="size-3" /> {t("On Track")}</span>
                  ) : (
                    <span className="mb-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11.5px] font-medium text-destructive"><AlertCircle className="size-3" /> {t("Exceeded!")}</span>
                  )}
                </div>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10">
                  <div
                    className={`h-full rounded-full ${status.tone === 'red' ? 'bg-destructive' : status.tone === 'amber' ? 'bg-chart-3' : 'bg-[#0a8a5f]'} transition-[width] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]`}
                    style={{ width: `${Math.min(status.percent, 100)}%` }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-[#f4f5f8] px-3 py-2.5 text-[12px] dark:bg-white/5">
                  <div className="min-w-0">
                    <p className="text-muted-foreground">{t("Budget")}</p>
                    <p className="num truncate text-[13.5px] font-semibold">{formatINR(totalFamilyBudget)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-muted-foreground">{t("Remaining")}</p>
                    <p className={`num truncate text-[13.5px] font-semibold ${status.state === "exceeded" ? "text-destructive" : "text-[#0a8a5f]"}`}>{formatINR(status.remaining)}</p>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-muted-foreground">{t("Used")}</p>
                    <p className="num text-[13.5px] font-semibold">{status.percent.toFixed(1)}%</p>
                  </div>
                </div>

                {pieData.length > 0 ? (
                  <>
                    <div className="relative mt-3 h-[170px] [&_*:focus]:outline-none [&_*:focus-visible]:outline-none">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={pieData} cx="50%" cy="50%" innerRadius={56} outerRadius={74} paddingAngle={pieData.length > 1 ? 3 : 0} cornerRadius={pieData.length > 1 ? 8 : 0} dataKey="value" stroke="none">
                            {pieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: number) => formatINR(value)}
                            contentStyle={{ borderRadius: "12px", border: "none", boxShadow: "0 4px 24px rgb(0 0 0 / 0.12)", backgroundColor: "var(--color-card)", color: "var(--color-foreground)" }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
                        <Users className="size-5 text-muted-foreground/60" />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="mt-4 text-center text-[12.5px] text-muted-foreground">{t("No contributions yet in {month}.", { month: selectedMonthLabel })}</p>
                )}

                {/* Who spent how much: name + amount for every member, then the total (seen by everyone) */}
                <ul className="mt-4 divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {contributions.map((c) => (
                    <li key={c.userId} className="flex items-center gap-3 py-2.5">
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.amount > 0 ? c.color : "var(--color-muted-foreground)" }} />
                      <span className="min-w-0 flex-1 truncate text-[14.5px]">{c.userId === user?.uid ? t("You") : memberName(c.userId)}</span>
                      {totalFamilySpent > 0 && (
                        <span className="num shrink-0 text-[12.5px] text-muted-foreground">{Math.round((c.amount / totalFamilySpent) * 100)}%</span>
                      )}
                      <span className="num w-[92px] shrink-0 whitespace-nowrap text-right text-[14.5px] font-semibold">{formatINR(c.amount)}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-3 pt-3">
                    <span className="min-w-0 flex-1 text-[14.5px] font-semibold">{t("Total")}</span>
                    <span className="num shrink-0 whitespace-nowrap text-right text-[15.5px] font-bold">{formatINR(totalFamilySpent)}</span>
                  </li>
                </ul>
              </div>

              {isOwner && <DeleteFamilyButton familyId={familyId} familyName={family.familyName} />}
              {isOwner && (
                <EditGroupDialog familyId={familyId} familyName={family.familyName} photoUrl={family.photoUrl} open={editGroup} onOpenChange={setEditGroup} />
              )}
              <div className="h-[max(env(safe-area-inset-bottom),16px)]" />
            </SheetContent>
          </Sheet>

          {/* Month */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={t("Choose month")} className="grid size-10 shrink-0 place-items-center rounded-full text-[#1d1d1f] transition-colors hover:bg-black/[0.05] dark:text-white dark:hover:bg-white/10">
                <CalendarDays className="size-[21px]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[320px] overflow-y-auto">
              <DropdownMenuLabel>{t("Month")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={selectedMonth} onValueChange={setSelectedMonth}>
                {monthsList.map(m => (
                  <DropdownMenuRadioItem key={m.key} value={m.key}>{m.label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* More */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={t("More options")} className="grid size-10 shrink-0 place-items-center rounded-full text-[#1d1d1f] transition-colors hover:bg-black/[0.05] dark:text-white dark:hover:bg-white/10">
                <MoreVertical className="size-[21px]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[220px]">
              <DropdownMenuItem onClick={() => setInfoOpen(true)}>
                <Users className="size-4" /> {t("Group info")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSearchOpen(true)}>
                <Search className="size-4" /> {t("Search")}
              </DropdownMenuItem>
              {travelOn && (
                <DropdownMenuItem onClick={() => { setFocusWeek(null); setWeeksOpen(true); }}>
                  <Luggage className="size-4" /> {t("Travel weeks")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("Show expenses from")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={memberFilter} onValueChange={setMemberFilter}>
                <DropdownMenuRadioItem value="all">{t("All Members")}</DropdownMenuRadioItem>
                {activeMembers.map(m => (
                  <DropdownMenuRadioItem key={m.userId} value={m.userId}>
                    {m.userId === user?.uid ? t("You") : memberName(m.userId)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Search bar (WhatsApp style) */}
        {searchOpen && (
          <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-black/[0.06] bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#1c1c1e]">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              autoFocus
              placeholder={t("Search expenses...")}
              className="h-9 border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="button"
              aria-label={t("Close search")}
              onClick={() => { setSearchQuery(""); setSearchOpen(false); }}
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-black/[0.05]"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* ===== Month total (updates as expenses are added) ===== */}
        <div className="relative z-10 shrink-0 border-b border-black/[0.06] bg-white/90 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1c1c1e]/90">
          <div className="mx-auto flex max-w-[860px] items-center justify-between gap-3 px-4 py-2 md:px-8">
            <div className="min-w-0">
              <p className="truncate text-[12px] font-medium text-muted-foreground">
                {isFiltered
                  ? t(chatMessages.length === 1 ? "Showing · {n} expense" : "Showing · {n} expenses", { n: chatMessages.length })
                  : t(chatMessages.length === 1 ? "{month} total · {n} expense" : "{month} total · {n} expenses", { month: monthShort, n: chatMessages.length })}
              </p>
              {isFiltered && (
                <p className="truncate text-[11.5px] text-muted-foreground/80">{t("of {amount} in {month}", { amount: formatINR(totalFamilySpent), month: monthShort })}</p>
              )}
              {travelOn && (
                <button
                  type="button"
                  onClick={() => { setFocusWeek(null); setWeeksOpen(true); }}
                  className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-full text-[12px] font-medium text-[#1546a8] hover:underline dark:text-[#9db8ff]"
                >
                  <Luggage className="size-3.5 shrink-0" />
                  <span className="truncate">
                    {travelPending > 0
                      ? tRich("This week <n>{week}</n> · pending <n>{pending}</n>", { n: (c) => <span className="num">{c}</span> }, { week: formatINR(thisWeek?.total ?? 0), pending: formatINR(travelPending) })
                      : tRich("This week <n>{week}</n>", { n: (c) => <span className="num">{c}</span> }, { week: formatINR(thisWeek?.total ?? 0) })}
                  </span>
                </button>
              )}
            </div>
            <p
              key={shownTotal}
              aria-live="polite"
              className="value-pop num origin-right shrink-0 text-[20px] font-semibold tracking-tight text-[#1d1d1f] dark:text-white"
            >
              {formatINR(shownTotal)}
            </p>
          </div>
        </div>

        {/* ===== Conversation ===== */}
        <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* faint doodle wallpaper */}
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 opacity-[0.05] dark:opacity-[0.07] md:left-[248px]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20px 20px, currentColor 1.4px, transparent 1.6px), radial-gradient(circle at 60px 50px, currentColor 1px, transparent 1.2px)",
              backgroundSize: "80px 80px",
            }}
          />
          <div className="relative mx-auto w-full max-w-[860px] px-3 pb-6 pt-3 md:px-8">
            {historyFrom !== null && (
              <div className="mb-3 flex justify-center">
                <span className="max-w-[340px] rounded-lg bg-[#fff6d6] px-3 py-1.5 text-center text-[12px] leading-snug text-[#6b5a1e] shadow-[0_1px_1px_rgb(0_0_0/0.06)] dark:bg-[#3a3320] dark:text-[#f1e3b0]">
                  <Lock className="mb-0.5 mr-1 inline size-3" />
                  {hiddenHistory > 0
                    ? t("You joined on {date}. Expenses from before that are not shown. The group owner can share earlier history with you.", { date: formatDate(historyFrom * 1000, { day: "2-digit", month: "short", year: "numeric" }) })
                    : t("You joined on {date}. Only expenses added after that are shown. The group owner can share earlier history with you.", { date: formatDate(historyFrom * 1000, { day: "2-digit", month: "short", year: "numeric" }) })}
                </span>
              </div>
            )}
            {(searchQuery.trim() || memberFilter !== "all") && (
              <div className="mb-3 flex justify-center">
                <span className="rounded-lg bg-[#fff6d6] px-3 py-1 text-center text-[12px] text-[#6b5a1e] shadow-[0_1px_1px_rgb(0_0_0/0.06)] dark:bg-[#3a3320] dark:text-[#f1e3b0]">
                  {filterNote}
                </span>
              </div>
            )}

            {expensesLoading ? (
              <div className="py-10 text-center text-[13px] text-muted-foreground">{t("Loading expenses…")}</div>
            ) : chatMessages.length === 0 ? (
              <div className="flex justify-center py-8">
                <div className="max-w-[300px] rounded-xl bg-[#fff6d6] px-4 py-3 text-center text-[12.5px] leading-snug text-[#6b5a1e] shadow-[0_1px_1px_rgb(0_0_0/0.06)] dark:bg-[#3a3320] dark:text-[#f1e3b0]">
                  <Lock className="mb-1 inline size-3.5" /> {travelOn
                    ? t("No expenses found for {month}. Tap “Add Travel Expense” to share the first one with your group.", { month: selectedMonthLabel })
                    : t("No expenses found for {month}. Tap “Add Family Expense” to share the first one with your family.", { month: selectedMonthLabel })}
                </div>
              </div>
            ) : (
              chatMessages.map((exp, idx) => {
                const prev = chatMessages[idx - 1];
                const next = chatMessages[idx + 1];
                const showDay = !prev || prev.date !== exp.date;
                const mine = exp.addedBy === user?.uid;
                const firstOfRun = showDay || prev?.addedBy !== exp.addedBy;
                const lastOfRun = !next || next.addedBy !== exp.addedBy || next.date !== exp.date;
                const meta = categoryMeta(exp.category);
                const who = memberName(exp.addedBy);
                return (
                  <div key={exp.id} data-expense-id={exp.id}>
                    {showDay && (
                      <div className="sticky top-2 z-10 my-3 flex justify-center">
                        <span className="rounded-lg bg-[#e1e4ea] px-3 py-1 text-[12px] font-medium text-[#54585f] shadow-[0_1px_1px_rgb(0_0_0/0.05)] dark:bg-[#2c2c2e] dark:text-[#c7c7cc]">
                          {dayLabel(exp.date)}
                        </span>
                      </div>
                    )}
                    <div className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"} ${firstOfRun ? "mt-3" : "mt-1"}`}>
                      {!mine && (
                        <span className="w-8 shrink-0">
                          {lastOfRun && <Avatar name={who} photoURL={memberPhoto(exp.addedBy)} size={32} />}
                        </span>
                      )}
                      <div className="max-w-[88%] sm:max-w-[400px]">
                        <FamilyExpenseDetailsDialog
                          expense={exp}
                          username={who}
                          familyId={familyId}
                          canEdit={mine}
                          canDelete={mine || isOwner}
                          locked={travelPaidIds.has(exp.id)}
                          editGuard={travelOn && exp.travel ? travelGuard : undefined}
                          canMarkTravel={travelOn && mine && !exp.travel}
                        >
                          <div
                            className={`relative overflow-hidden text-left shadow-[0_1px_2px_rgb(0_0_0/0.1)] transition-[scale,box-shadow] duration-500 active:scale-[0.98] ${
                              justAdded === exp.id ? "ring-2 ring-[#0a8a5f] ring-offset-2 ring-offset-[#eef0f4] dark:ring-offset-[#0b0b0d]" : ""
                            } ${
                              mine
                                ? `bg-[#e4effd] dark:bg-[#1e3352] ${firstOfRun ? "rounded-[18px] rounded-tr-[4px]" : "rounded-[18px]"}`
                                : `bg-white dark:bg-[#1c1c1e] ${firstOfRun ? "rounded-[18px] rounded-tl-[4px]" : "rounded-[18px]"}`
                            }`}
                          >
                            {/* stamp watermark */}
                            <span aria-hidden className="pointer-events-none absolute top-3 -right-3 grid size-[78px] rotate-[-18deg] place-items-center rounded-full border-2 border-dashed border-[#1d4ed8]/15 opacity-80">
                              <img src="/logo.png" alt="" className="size-7 object-contain opacity-25 grayscale" />
                            </span>
                            <div className="relative min-w-[270px] px-5 pb-3 pt-5 sm:min-w-[300px]">
                              {!mine && firstOfRun && (
                                <p className="mb-2 truncate text-[13px] font-semibold" style={{ color: nameColor(exp.addedBy) }}>{who}</p>
                              )}
                              {/* Paytm-style amount: small raised ₹, big light number, green check */}
                              <div className="flex items-center gap-2.5">
                                <p className="num flex items-start text-[#1d1d1f] dark:text-white">
                                  <span className="mr-0.5 mt-1.5 text-[18px] font-normal">₹</span>
                                  <span className="text-[44px] font-normal leading-none tracking-tight">{Number(exp.amount).toLocaleString("en-IN")}</span>
                                </p>
                                <BadgeCheck className="size-7 shrink-0 fill-[#22b573] text-white" />
                              </div>
                              <p className="mt-3 truncate text-[17px] text-[#1d1d1f] dark:text-white/90">
                                {mine ? t("Paid by you") : t("Paid")} · {exp.title}
                              </p>
                              <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                                <CalendarDays className="size-3.5 shrink-0" />
                                <span className="truncate">
                                  {shortDate(exp.date, undefined, dateLocale())}
                                </span>
                              </p>
                              {travelOn && !exp.travel && fromWeek && weekStart(exp.date) >= fromWeek && (
                                <p className="mt-1.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                                  {mine ? t("Not in travel total · long-press to add") : t("Not in travel total")}
                                </p>
                              )}
                              <div className="mt-3 flex items-center justify-between gap-3">
                                <span
                                  className="inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                                  style={{ backgroundColor: `color-mix(in oklab, ${meta.color} 14%, transparent)`, color: meta.color }}
                                >
                                  <meta.icon className="size-3 shrink-0" />
                                  <span className="truncate">{tCategory(exp.category)}</span>
                                </span>
                                <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                                  {exp.imageUrl && <Paperclip className="size-3" />}
                                  {exp.editedAt && <span className="italic">{t("Edited")} ·</span>}
                                  {timeLabel(exp.createdAt?.seconds)}
                                </span>
                              </div>
                            </div>
                            {/* Paytm-style edge */}
                            <div className="h-[5px] bg-[#00b9f5]" />
                            <div className="h-[6px] bg-[#002970]" />
                          </div>
                        </FamilyExpenseDetailsDialog>
                      </div>
                    </div>
                    {/* Day close (passbook style): the day's total and the month so far, between the
                        bubbles instead of on them. */}
                    {(!next || next.date !== exp.date) && (
                      <div className="mx-auto mt-3 flex max-w-[420px] items-center gap-2.5 px-6 text-[11.5px] text-muted-foreground">
                        <span aria-hidden className="h-px flex-1 border-t border-dashed border-black/[0.12] dark:border-white/15" />
                        <span className="num shrink-0">
                          {t("Day total")} <span className="font-semibold text-[#1d1d1f] dark:text-white/90">{formatINR(dayTotal.get(exp.date) ?? 0)}</span>
                          <span className="mx-1.5 opacity-50">·</span>
                          {isFiltered ? t("Shown so far") : t("{month} total so far", { month: monthShort })}{" "}
                          <span className="font-semibold text-[#1d1d1f] dark:text-white/90">{formatINR(runningTotal.get(exp.id) ?? 0)}</span>
                        </span>
                        <span aria-hidden className="h-px flex-1 border-t border-dashed border-black/[0.12] dark:border-white/15" />
                      </div>
                    )}
                    {user && lastOfWeek.get(weekStart(exp.date)) === exp.id && weekById.get(weekStart(exp.date)) && (
                      <div className="mx-auto mt-4 max-w-[420px]">
                        <WeekSummaryCard
                          familyId={familyId}
                          week={weekById.get(weekStart(exp.date))!}
                          meUid={user.uid}
                          canPay={canPay}
                          payerNames={payerNames}
                          nameOf={memberName}
                          upiId={travel?.upiId}
                          onPay={onPay}
                        />
                        <WeekActivity week={weekById.get(weekStart(exp.date))!} meUid={user.uid} nameOf={memberName} />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ===== Composer ===== */}
        <div className="relative z-20 shrink-0 bg-gradient-to-t from-[#eef0f4] via-[#eef0f4] to-[#eef0f4]/0 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 dark:from-[#0b0b0d] dark:via-[#0b0b0d] dark:to-transparent">
          <div className="mx-auto flex max-w-[860px] items-center gap-2.5 md:px-5">
            {travelOn && canPay && (
              <button
                type="button"
                onClick={() => setProofOpen(true)}
                aria-label={t("Upload payment proof")}
                title={t("Upload payment proof")}
                className="grid size-[56px] shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#0e9b6b] to-[#0a7d55] text-white shadow-[0_10px_24px_-10px_rgb(10_125_85/0.8)] transition-[scale,filter] duration-200 hover:brightness-110 active:scale-[0.94]"
              >
                <Plus className="size-7" strokeWidth={2.4} />
              </button>
            )}
            <div className="min-w-0 flex-1">
            <AddFamilyExpenseDialog
              familyId={familyId}
              travel={travelOn ? { guard: travelGuard } : undefined}
              onAdded={({ id, date }) => {
                setSelectedMonth(date.slice(0, 7));
                setSearchQuery("");
                setMemberFilter("all");
                setJustAdded(id);
              }}
              customTrigger={
                <button
                  type="button"
                  className="flex h-[56px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-b from-[#1546a8] to-[#0b3489] text-[17px] font-semibold text-white shadow-[0_10px_24px_-10px_rgb(11_52_137/0.7)] transition-[scale,filter] duration-200 hover:brightness-110 active:scale-[0.98]"
                >
                  {travelOn ? <Luggage className="size-5" /> : <ShieldCheck className="size-5" />}
                  {travelOn ? t("Add Travel Expense") : t("Add Family Expense")}
                </button>
              }
            />
            </div>
          </div>
        </div>
      </div>
      {travelOn && user && (
        <TravelWeeksSheet
          open={weeksOpen}
          onOpenChange={setWeeksOpen}
          weeks={weeks}
          familyId={familyId}
          meUid={user.uid}
          canPay={canPay}
          payerNames={payerNames}
          nameOf={memberName}
          focusWeek={focusWeek}
          upiId={travel?.upiId}
          onPay={onPay}
        />
      )}
      {travelOn && canPay && user && (
        <PaymentProofSheet
          open={proofOpen}
          onOpenChange={(o) => {
            setProofOpen(o);
            if (!o) setProofWeek(null);
          }}
          familyId={familyId}
          weeks={weeks}
          meUid={user.uid}
          weekId={proofWeek}
        />
      )}
    </AppShell>
  );
}
