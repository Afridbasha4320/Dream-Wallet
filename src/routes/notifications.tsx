import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  BarChart3,
  Bell,
  CheckCheck,
  ChevronRight,
  Circle,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  RotateCcw,
  MailOpen,
  Mail,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  TrendingUp,
  X,
} from "lucide-react";
import { isToday, isYesterday } from "date-fns";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import {
  subscribeToNotifications,
  markNotificationAsRead,
  markNotificationAsUnread,
  markAllNotificationsAsRead,
  markNotificationsRead,
  subscribeToBin,
  moveToBin,
  restoreFromBin,
  deleteFromBinForever,
  purgeOldBin,
  binDaysLeft,
  type AppNotification,
  type BinNotification,
} from "@/lib/notificationHistory";
import { FullPageLoader } from "@/components/Loader";
import { acceptInvitation, rejectInvitation, fetchInvitationStatus } from "@/lib/data";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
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
import { formatDate, t, tk } from "@/lib/i18n";

export const Route = createFileRoute("/notifications")({
  validateSearch: (search: Record<string, unknown>): { view?: "bin" } =>
    search.view === "bin" ? { view: "bin" } : {},
  component: NotificationsRoute,
});

/** Professional UI face for this page (Inter is loaded in index.html). */
const PAGE_FONT = "font-[Inter,ui-sans-serif,system-ui,sans-serif] [&_h1]:font-[Inter,ui-sans-serif,system-ui,sans-serif] [&_h2]:font-[Inter,ui-sans-serif,system-ui,sans-serif]";

/* ------------------------------------------------------------------ kinds */

type Filter = "all" | "unread" | "updates" | "insights" | "family";
type Kind = "tip" | "budget" | "report" | "insight" | "family" | "expense" | "income" | "general";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: tk("All") },
  { id: "unread", label: tk("Unread") },
  { id: "updates", label: tk("Updates") },
  { id: "insights", label: tk("Insights") },
  { id: "family", label: tk("Family") },
];

/** Derives a display kind from the stored notification (type + payload + text). Read-only: data is never changed. */
function kindOf(n: AppNotification): Kind {
  const hint = String(n.data?.category ?? n.data?.kind ?? n.data?.type ?? "").toLowerCase();
  const text = `${n.title} ${n.body}`.toLowerCase();
  if (n.type === "family" || hint === "family" || /\bfamily\b/.test(text)) return "family";
  if (hint === "tip" || /\btip\b/.test(text)) return "tip";
  if (hint === "report" || hint === "summary" || /report|summary/.test(text)) return "report";
  if (hint === "insight" || /insight|lower than|higher than|compared/.test(text)) return "insight";
  if (hint === "budget" || /budget/.test(text)) return "budget";
  if (n.type === "expense") return "expense";
  if (n.type === "income") return "income";
  return "general";
}

const isInsight = (k: Kind) => k === "tip" || k === "report" || k === "insight";

const KIND_STYLE: Record<Kind, { icon: typeof Bell; tile: string; color: string }> = {
  tip: { icon: Sparkles, tile: "bg-[#f1ebff] dark:bg-[#7c3aed]/20", color: "text-[#7c3aed]" },
  insight: { icon: Lightbulb, tile: "bg-[#f1ebff] dark:bg-[#7c3aed]/20", color: "text-[#7c3aed]" },
  report: { icon: BarChart3, tile: "bg-[#e8f0ff] dark:bg-[#2563eb]/20", color: "text-[#2563eb]" },
  budget: { icon: Wallet, tile: "bg-[#e4f7ec] dark:bg-[#16a34a]/20", color: "text-[#16a34a]" },
  family: { icon: Users, tile: "bg-[#fff1e3] dark:bg-[#f97316]/20", color: "text-[#f97316]" },
  expense: { icon: TrendingUp, tile: "bg-[#ffecec] dark:bg-[#ff3b30]/20", color: "text-[#ff3b30]" },
  income: { icon: TrendingUp, tile: "bg-[#e4f7ec] dark:bg-[#16a34a]/20", color: "text-[#16a34a]" },
  general: { icon: Bell, tile: "bg-[#eef0f5] dark:bg-white/10", color: "text-[#5b5f6b] dark:text-white/70" },
};

/**
 * Title and body to show. Stored text stays as written (English from the server or other users),
 * except notifications that carry the values in `data`: those are drawn in the app language.
 */
function shownText(n: AppNotification): { title: string; body: string } {
  const d = n.data;
  if (d?.kind === "family-invite" && d.inviterName && d.familyName) {
    return {
      title: t("Family invitation"),
      body: t("{inviter} invited you to join the {family} family.", { inviter: String(d.inviterName), family: String(d.familyName) }),
    };
  }
  return { title: n.title, body: n.body };
}

function dateOf(n: AppNotification) {
  const d = new Date(n.createdAt);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}
function groupLabel(d: Date) {
  if (isToday(d)) return t("Today");
  if (isYesterday(d)) return t("Yesterday");
  return d.getFullYear() === new Date().getFullYear()
    ? formatDate(d, { weekday: "short", day: "numeric", month: "short" })
    : formatDate(d, { day: "numeric", month: "short", year: "numeric" });
}
function timeLabel(d: Date) {
  return isToday(d) || isYesterday(d)
    ? formatDate(d, { hour: "numeric", minute: "2-digit" })
    : formatDate(d, { day: "numeric", month: "short" });
}

/* ------------------------------------------------------------------ route */

function NotificationsRoute() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [bin, setBin] = useState<BinNotification[]>([]);
  const inBin = Route.useSearch().view === "bin";

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate({ to: "/login", replace: true });
      return;
    }
    const unsub = subscribeToNotifications(user.uid, (data) => {
      setNotifications(data);
      setIsLoadingData(false);
      setSelectedIds((prev) => {
        const ids = new Set(data.map((n) => n.id));
        return new Set([...prev].filter((id) => ids.has(id)));
      });
    });
    let purged = false;
    const unsubBin = subscribeToBin(user.uid, (items) => {
      setBin(items);
      if (!purged) {
        purged = true;
        void purgeOldBin(user.uid, items).catch(() => {});
      }
    });
    return () => {
      unsub();
      unsubBin();
    };
  }, [user, loading, navigate]);

  const withKind = useMemo(() => notifications.map((n) => ({ n, kind: kindOf(n), date: dateOf(n) })), [notifications]);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const visible = useMemo(
    () =>
      withKind.filter(({ n, kind }) => {
        if (filter === "unread") return !n.read;
        if (filter === "family") return kind === "family";
        if (filter === "insights") return isInsight(kind);
        if (filter === "updates") return kind !== "family" && !isInsight(kind);
        return true;
      }),
    [withKind, filter],
  );

  const groups = useMemo(() => {
    const out: { label: string; items: typeof visible }[] = [];
    for (const item of visible) {
      const label = groupLabel(item.date);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(item);
      else out.push({ label, items: [item] });
    }
    return out;
  }, [visible]);

  if (loading || isLoadingData) return <FullPageLoader label={t("Loading notifications...")} />;
  if (!user) return null;
  const uid = user.uid;

  if (inBin) {
    return (
      <AppShell>
        <div className={`relative mx-auto max-w-2xl pb-28 md:max-w-[760px] ${PAGE_FONT}`}>
          <BinView uid={uid} items={bin} />
        </div>
      </AppShell>
    );
  }

  const opened = notifications.find((n) => n.id === openId) ?? null;
  const visibleIds = visible.map((v) => v.n.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  function exitSelect() {
    setSelecting(false);
    setSelectedIds(new Set());
  }

  async function removeWithUndo(items: AppNotification[]) {
    if (!items.length) return;
    try {
      await moveToBin(uid, items);
      const deletedAt = new Date().toISOString();
      toast(items.length === 1 ? t("Moved to Recycle Bin") : t("{n} notifications moved to Recycle Bin", { n: items.length }), {
        action: {
          label: t("Undo"),
          onClick: () =>
            void restoreFromBin(uid, items.map((n) => ({ ...n, deletedAt }))).catch(() => toast.error(t("Could not restore"))),
        },
      });
    } catch {
      toast.error(t("Could not delete. Try again."));
    }
  }

  async function deleteSelected() {
    const items = notifications.filter((n) => selectedIds.has(n.id));
    exitSelect();
    await removeWithUndo(items);
  }

  async function markSelected(read: boolean) {
    const ids = [...selectedIds];
    exitSelect();
    await markNotificationsRead(uid, ids, read).catch(() => toast.error(t("Could not update. Try again.")));
  }

  async function markAllRead() {
    await markAllNotificationsAsRead(uid);
    toast.success(t("All caught up"));
  }

  async function clearAll() {
    setConfirmClear(false);
    exitSelect();
    try {
      await moveToBin(uid, notifications);
      toast.success(t("All notifications moved to Recycle Bin"));
    } catch {
      toast.error(t("Could not clear. Try again."));
    }
  }

  function openNotification(n: AppNotification) {
    if (selecting) {
      toggleSelected(n.id);
      return;
    }
    setOpenId(n.id);
    if (!n.read) void markNotificationAsRead(uid, n.id);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <AppShell>
      <div className={`relative mx-auto max-w-2xl pb-28 md:max-w-[760px] ${PAGE_FONT}`}>
        <PageHeader
          title={t("Notifications")}
          fallback="/"
          right={
            <button
              type="button"
              onClick={() => navigate({ to: "/notifications", search: { view: "bin" } })}
              aria-label={bin.length ? t("Recycle Bin, {n} items", { n: bin.length }) : t("Recycle Bin")}
              title={t("Recycle Bin")}
              className="relative grid size-10 place-items-center rounded-full text-[#1f2330] transition-[background-color,scale] duration-200 hover:bg-black/[0.05] active:scale-90 dark:text-white dark:hover:bg-white/10"
            >
              <Trash2 className="size-[20px]" strokeWidth={1.9} />
              {bin.length > 0 && (
                <span className="num absolute -right-0.5 -top-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#eceef3] px-1 text-[10px] font-semibold text-[#3f434d] ring-2 ring-background dark:bg-white/20 dark:text-white">
                  {bin.length > 99 ? "99+" : bin.length}
                </span>
              )}
            </button>
          }
        />
        <p className="mb-4 mt-1 text-[14px] text-[#5b5f6b] dark:text-white/60">
          {unreadCount > 0
            ? t("{n} unread · alerts, updates and insights", { n: unreadCount })
            : t("You're all caught up · alerts, updates and insights")}
        </p>

        {/* filters */}
        <div className="relative -mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0">
          <div role="tablist" aria-label={t("Filter notifications")} className="flex w-max gap-2">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    setSelectedIds(new Set());
                  }}
                  className={`flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] md:px-5 font-semibold transition-[background-color,color,scale] duration-200 active:scale-95 ${
                    active
                      ? "bg-[#1f2330] text-white dark:bg-white dark:text-[#14151a]"
                      : "bg-[#eceef3] text-[#1f2330] hover:bg-[#e3e5ec] dark:bg-white/[0.08] dark:text-white/85"
                  }`}
                >
                  {t(f.label)}
                  {f.id === "unread" && unreadCount > 0 && (
                    <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-[#7c5cff] px-1.5 text-[11px] font-bold text-white">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* toolbar */}
        {notifications.length > 0 && (
          <div className="relative mb-3 flex min-h-10 flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {selecting ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedIds(allSelected ? new Set() : new Set(visibleIds))}
                  className="flex h-9 items-center gap-2 rounded-full px-2 text-[14px] font-medium text-[#1f2330] dark:text-white"
                >
                  {allSelected ? (
                    <CheckCircle2 className="size-5 fill-[#7c5cff] text-white" />
                  ) : (
                    <Circle className="size-5 text-[#b8bcc8]" />
                  )}
                  <span className="num">{selectedIds.size > 0 ? t("{n} selected", { n: selectedIds.size }) : t("Select all")}</span>
                </button>
                <div className="ms-auto flex shrink-0 items-center gap-1.5">
                  <ToolButton label={t("Mark read")} onClick={() => markSelected(true)} disabled={!selectedIds.size}>
                    <MailOpen className="size-4" />
                  </ToolButton>
                  <ToolButton label={t("Mark unread")} onClick={() => markSelected(false)} disabled={!selectedIds.size}>
                    <Mail className="size-4" />
                  </ToolButton>
                  <ToolButton label={t("Delete")} danger onClick={deleteSelected} disabled={!selectedIds.size}>
                    <Trash2 className="size-4" />
                  </ToolButton>
                  <button type="button" onClick={exitSelect} className="h-9 rounded-full px-3 text-[14px] font-semibold text-[#7c5cff]">
                    {t("Done")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={markAllRead}
                  disabled={!unreadCount}
                  className="flex min-h-9 min-w-0 items-center gap-1.5 rounded-full px-2 text-start text-[13.5px] font-semibold leading-tight text-[#7c5cff] transition-opacity disabled:opacity-40"
                >
                  <CheckCheck className="size-[18px] shrink-0" /> {t("Mark all as read")}
                </button>
                <div className="ms-auto flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelecting(true)}
                    className="h-9 rounded-full px-3 text-[13.5px] font-semibold text-[#1f2330] hover:bg-black/5 dark:text-white dark:hover:bg-white/10"
                  >
                    {t("Select")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="h-9 rounded-full px-3 text-[13.5px] font-semibold text-[#e5484d] hover:bg-[#e5484d]/10"
                  >
                    {t("Clear all")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* list */}
        {visible.length === 0 ? (
          <EmptyState filter={filter} hasAny={notifications.length > 0} />
        ) : (
          <div className="relative flex flex-col gap-5">
            {groups.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <h2 className="mb-2.5 px-0.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#6b6f7b] dark:text-white/55">{g.label}</h2>
                <ul className="stagger flex flex-col gap-2.5">
                  {g.items.map(({ n, kind, date }) => (
                    <li key={n.id}>
                      <SwipeRow disabled={selecting} onDelete={() => removeWithUndo([n])}>
                        <NotificationCard
                          notification={n}
                          kind={kind}
                          time={timeLabel(date)}
                          selecting={selecting}
                          selected={selectedIds.has(n.id)}
                          onClick={() => openNotification(n)}
                        />
                      </SwipeRow>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <p className="hidden pt-1 text-center text-[12px] text-[#9a9eab] md:block">{t("Tip: select notifications to mark or delete them together.")}</p>
            <p className="pt-1 text-center text-[12px] text-[#9a9eab] md:hidden">{t("Swipe left to move a notification to the Recycle Bin.")}</p>
          </div>
        )}
      </div>

      {/* detail sheet */}
      <Dialog.Root open={Boolean(opened)} onOpenChange={(o) => !o && setOpenId(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="dream-ai-overlay fixed inset-0 z-[60] bg-black/30 backdrop-blur-[2px]" />
          {opened && (
            <Dialog.Content
              aria-describedby={undefined}
              className="dream-ai-panel fixed inset-x-0 bottom-0 z-[61] max-h-[85dvh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.3)] outline-none dark:bg-[#151518] md:inset-0 md:m-auto md:h-fit md:w-[460px] md:rounded-[28px] md:pb-6 md:pt-6"
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20 md:hidden" />
              <DetailBody
                uid={uid}
                notification={opened}
                onClose={() => setOpenId(null)}
                onOpenRoute={(route) => {
                  setOpenId(null);
                  navigate({ to: route });
                }}
                onToggleRead={async () => {
                  const n = opened;
                  setOpenId(null);
                  if (n.read) await markNotificationAsUnread(uid, n.id);
                  else await markNotificationAsRead(uid, n.id);
                }}
                onDelete={async () => {
                  const n = opened;
                  setOpenId(null);
                  await removeWithUndo([n]);
                }}
              />
            </Dialog.Content>
          )}
        </Dialog.Portal>
      </Dialog.Root>

      {/* clear-all confirmation */}
      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Clear all notifications?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("All {n} notifications move to the Recycle Bin. You can restore them there for 30 days.", { n: notifications.length })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={clearAll} className="rounded-full bg-[#e5484d] text-white hover:bg-[#e5484d]/90">
              {t("Clear all")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

/* ------------------------------------------------------------- components */

function ToolButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid size-9 place-items-center rounded-full transition-[background-color,opacity,scale] duration-200 active:scale-90 disabled:opacity-35 ${
        danger ? "bg-[#e5484d]/10 text-[#e5484d]" : "bg-[#eceef3] text-[#1f2330] dark:bg-white/10 dark:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function NotificationCard({
  notification: n,
  kind,
  time,
  selecting,
  selected,
  onClick,
}: {
  notification: AppNotification;
  kind: Kind;
  time: string;
  selecting: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  const style = KIND_STYLE[kind];
  const Icon = style.icon;
  const unread = !n.read;
  const text = shownText(n);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={unread ? t("Unread. {title}. {body}", { title: text.title, body: text.body }) : `${text.title}. ${text.body}`}
      className={`relative flex w-full items-start gap-3.5 overflow-hidden rounded-[18px] p-3.5 text-left ring-1 transition-[background-color,box-shadow,scale] duration-200 active:scale-[0.99] md:gap-4 md:p-4 ${
        unread
          ? "bg-[#f5f1ff] ring-[#e4dcff] dark:bg-[#7c5cff]/[0.12] dark:ring-[#7c5cff]/30"
          : "bg-white ring-black/[0.06] hover:bg-[#fafbfc] dark:bg-white/[0.04] dark:ring-white/[0.08]"
      } ${selected ? "ring-2 ring-[#7c5cff]" : ""} shadow-[0_1px_2px_rgb(16_24_40/0.04)]`}
    >
      {unread && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[#7c5cff]" />}
      {selecting && (
        <span className="grid h-12 shrink-0 place-items-center">
          {selected ? <CheckCircle2 className="pop-in size-[22px] fill-[#7c5cff] text-white" /> : <Circle className="size-[22px] text-[#b8bcc8]" />}
        </span>
      )}
      <span className={`grid size-12 shrink-0 place-items-center rounded-[14px] ${style.tile}`}>
        <Icon className={`size-[22px] ${style.color}`} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className={`truncate text-[15px] tracking-[-0.005em] text-[#14151a] dark:text-white ${unread ? "font-semibold" : "font-medium"}`}>
              {text.title}
            </span>
            {unread && (
              <span className="shrink-0 rounded-full bg-[#e9e1ff] px-2 py-[1px] text-[11px] font-bold text-[#7c5cff] dark:bg-[#7c5cff]/25 dark:text-[#c4b5fd]">
                {t("New")}
              </span>
            )}
          </span>
          <span className="num shrink-0 pt-0.5 text-[12px] text-[#6b6f7b] dark:text-white/50">{time}</span>
        </span>
        <span className="mt-1 flex items-end gap-2">
          <span className="line-clamp-2 flex-1 text-[13.5px] leading-snug text-[#3f434d] dark:text-white/70">{text.body}</span>
          {!selecting && <ChevronRight className="mb-0.5 size-[18px] shrink-0 text-[#9a9eab]" />}
        </span>
      </span>
    </button>
  );
}

/** Swipe left (touch) to delete. Vertical scrolling is left alone. */
function SwipeRow({ children, onDelete, disabled }: { children: ReactNode; onDelete: () => void; disabled?: boolean }) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const start = useRef<{ x: number; y: number; dir: "h" | "v" | null } | null>(null);
  const moved = useRef(false);

  return (
    <div className="relative overflow-hidden rounded-[18px]">
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-end rounded-[18px] bg-[#e5484d] pr-6 text-white"
        style={{ opacity: dx < 0 ? Math.min(1, -dx / 60) : 0 }}
      >
        <span className="flex flex-col items-center gap-0.5 text-[11px] font-semibold">
          <Trash2 className="size-5" /> {t("Delete")}
        </span>
      </div>
      <div
        className="relative touch-pan-y"
        style={{
          translate: leaving ? "-110% 0" : `${dx}px 0`,
          transition: start.current ? "none" : "translate 260ms cubic-bezier(0.22,1,0.36,1)",
        }}
        onTouchStart={(e) => {
          if (disabled) return;
          const t = e.touches[0]!;
          start.current = { x: t.clientX, y: t.clientY, dir: null };
          moved.current = false;
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const t = e.touches[0]!;
          const mx = t.clientX - s.x;
          const my = t.clientY - s.y;
          if (!s.dir && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.dir = Math.abs(mx) > Math.abs(my) ? "h" : "v";
          if (s.dir === "h") {
            moved.current = true;
            setDx(Math.max(-160, Math.min(0, mx)));
          }
        }}
        onTouchEnd={() => {
          const s = start.current;
          start.current = null;
          if (s?.dir === "h" && dx < -90) {
            setLeaving(true);
            window.setTimeout(onDelete, 200);
            // if the delete fails the row is still mounted: bring it back
            window.setTimeout(() => {
              setLeaving(false);
              setDx(0);
            }, 1500);
          } else {
            setDx(0);
          }
        }}
        onClickCapture={(e) => {
          if (moved.current) {
            e.stopPropagation();
            e.preventDefault();
            moved.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

function DetailBody({
  uid,
  notification: n,
  onClose,
  onOpenRoute,
  onToggleRead,
  onDelete,
}: {
  uid: string;
  notification: AppNotification;
  onClose: () => void;
  onOpenRoute: (route: string) => void;
  onToggleRead: () => void;
  onDelete: () => void;
}) {
  const kind = kindOf(n);
  const style = KIND_STYLE[kind];
  const Icon = style.icon;
  const d = dateOf(n);
  const text = shownText(n);
  const route = typeof n.route === "string" && n.route.startsWith("/") && n.route !== "/notifications" ? n.route : null;
  return (
    <div>
      <div className="flex items-start gap-3.5">
        <span className={`grid size-14 shrink-0 place-items-center rounded-[16px] ${style.tile}`}>
          <Icon className={`size-[26px] ${style.color}`} />
        </span>
        <div className="min-w-0 flex-1 pt-1">
          <Dialog.Title className="text-[18px] font-semibold leading-snug tracking-[-0.01em] text-[#14151a] dark:text-white">{text.title}</Dialog.Title>
          <p className="num mt-0.5 text-[12.5px] text-[#6b6f7b] dark:text-white/50">
            {d.getTime()
              ? `${formatDate(d, { weekday: "long", day: "numeric", month: "short", year: "numeric" })} · ${formatDate(d, { hour: "numeric", minute: "2-digit" })}`
              : ""}
          </p>
        </div>
        <Dialog.Close
          aria-label={t("Close")}
          onClick={onClose}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eceef3] text-[#1f2330] dark:bg-white/10 dark:text-white"
        >
          <X className="size-[18px]" />
        </Dialog.Close>
      </div>
      <p className="mt-5 whitespace-pre-wrap text-[15.5px] leading-relaxed text-[#2b2e36] dark:text-white/85">{text.body}</p>

      {n.data?.kind === "family-invite" && n.data?.invitationId && (
        <InviteActions uid={uid} data={n.data} onJoined={(familyId) => onOpenRoute(`/family-budget/${familyId}`)} />
      )}

      <div className="mt-6 flex flex-col gap-2.5">
        {route && n.data?.kind !== "family-invite" && (
          <button
            type="button"
            onClick={() => onOpenRoute(route)}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#1f2330] text-[15px] font-semibold text-white transition-[scale] active:scale-[0.98] dark:bg-white dark:text-[#14151a]"
          >
            {t("Open")} <ExternalLink className="size-4" />
          </button>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onToggleRead}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#eceef3] text-[14.5px] font-semibold text-[#1f2330] transition-[scale] active:scale-[0.98] dark:bg-white/10 dark:text-white"
          >
            {n.read ? <Mail className="size-4" /> : <MailOpen className="size-4" />}
            {n.read ? t("Mark unread") : t("Mark read")}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#e5484d]/10 text-[14.5px] font-semibold text-[#e5484d] transition-[scale] active:scale-[0.98]"
          >
            <Trash2 className="size-4" /> {t("Delete")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Sticky top bar: back button, page title (regular weight), one action on the right. */
function PageHeader({ title, fallback, right }: { title: string; fallback: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-1 flex h-[60px] items-center gap-1 bg-background/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl [box-sizing:content-box] md:static md:mx-0 md:h-14 md:bg-transparent md:px-0 md:pt-0 md:backdrop-blur-none">
      <BackButton fallback={fallback} className="size-10 shrink-0 hover:bg-black/[0.05] dark:hover:bg-white/10" iconClassName="size-[22px]" />
      <h1 className="min-w-0 flex-1 truncate pl-1 text-[22px] font-medium tracking-[-0.015em] text-[#14151a] dark:text-white md:text-[28px]">
        {title}
      </h1>
      {right}
    </header>
  );
}

function BinView({ uid, items }: { uid: string; items: BinNotification[] }) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [forever, setForever] = useState<BinNotification | null>(null);

  async function restore(list: BinNotification[]) {
    try {
      await restoreFromBin(uid, list);
      toast.success(list.length === 1 ? t("Notification restored") : t("{n} notifications restored", { n: list.length }));
    } catch {
      toast.error(t("Could not restore. Try again."));
    }
  }
  async function removeForever(ids: string[]) {
    try {
      await deleteFromBinForever(uid, ids);
      toast.success(ids.length === 1 ? t("Deleted forever") : t("Recycle Bin emptied"));
    } catch {
      toast.error(t("Could not delete. Try again."));
    }
  }

  return (
    <>
      <PageHeader
        title={t("Recycle Bin")}
        fallback="/notifications"
        right={
          items.length > 0 ? (
            <button
              type="button"
              onClick={() => setConfirmEmpty(true)}
              className="h-9 shrink-0 rounded-full px-3 text-[14px] font-medium text-[#e5484d] hover:bg-[#e5484d]/10"
            >
              {t("Empty")}
            </button>
          ) : null
        }
      />
      <p className="mb-4 mt-1 text-[14px] leading-relaxed text-[#5b5f6b] dark:text-white/60">
        {t("Deleted notifications stay here for 30 days. Restore them, or delete them forever.")}
      </p>

      {items.length === 0 ? (
        <div className="fade-in flex flex-col items-center px-6 pb-10 pt-12 text-center">
          <span className="grid size-20 place-items-center rounded-[24px] bg-[#eef0f5] text-[#8a8f9c] dark:bg-white/10 dark:text-white/60">
            <Trash2 className="size-9" strokeWidth={1.6} />
          </span>
          <h2 className="mt-5 text-[19px] font-semibold tracking-tight text-[#14151a] dark:text-white">{t("Recycle Bin is empty")}</h2>
          <p className="mt-1.5 max-w-[280px] text-[14.5px] leading-relaxed text-[#6b6f7b] dark:text-white/60">
            {t("Notifications you delete will appear here.")}
          </p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => restore(items)}
              className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13.5px] font-medium text-[#7c5cff]"
            >
              <RotateCcw className="size-4" /> {t("Restore all")}
            </button>
          </div>
          <ul className="stagger flex flex-col gap-2.5">
            {items.map((n) => {
              const kind = kindOf(n);
              const style = KIND_STYLE[kind];
              const Icon = style.icon;
              const left = binDaysLeft(n);
              const text = shownText(n);
              return (
                <li
                  key={n.id}
                  className="flex items-start gap-3.5 rounded-[18px] bg-white p-3.5 ring-1 ring-black/[0.06] dark:bg-white/[0.04] dark:ring-white/[0.08]"
                >
                  <span className={`grid size-11 shrink-0 place-items-center rounded-[13px] opacity-80 ${style.tile}`}>
                    <Icon className={`size-[20px] ${style.color}`} strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-[#14151a] dark:text-white">{text.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-[#5b5f6b] dark:text-white/65">{text.body}</p>
                    <p className="num mt-1.5 text-[12px] text-[#9a9eab]">
                      {left === 0
                        ? t("Deleted forever today")
                        : left === 1
                          ? t("Deleted forever in {n} day", { n: left })
                          : t("Deleted forever in {n} days", { n: left })}
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => restore([n])}
                        className="flex h-9 items-center gap-1.5 rounded-full bg-[#eceef3] px-3.5 text-[13.5px] font-medium text-[#1f2330] transition-[scale] active:scale-95 dark:bg-white/10 dark:text-white"
                      >
                        <RotateCcw className="size-[15px]" /> {t("Restore")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForever(n)}
                        className="flex h-9 items-center gap-1.5 rounded-full bg-[#e5484d]/10 px-3.5 text-[13.5px] font-medium text-[#e5484d] transition-[scale] active:scale-95"
                      >
                        <Trash2 className="size-[15px]" /> {t("Delete forever")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <AlertDialog open={confirmEmpty || Boolean(forever)} onOpenChange={(o) => !o && (setConfirmEmpty(false), setForever(null))}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{forever ? t("Delete forever?") : t("Empty the Recycle Bin?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {forever
                ? t("This notification will be deleted permanently. This cannot be undone.")
                : t("All {n} notifications in the bin will be deleted permanently. This cannot be undone.", { n: items.length })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const ids = forever ? [forever.id] : items.map((n) => n.id);
                setConfirmEmpty(false);
                setForever(null);
                void removeForever(ids);
              }}
              className="rounded-full bg-[#e5484d] text-white hover:bg-[#e5484d]/90"
            >
              {t("Delete forever")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Accept / Decline inside a family-invite notification (checks the invitation's live status). */
function InviteActions({ uid, data, onJoined }: { uid: string; data: any; onJoined: (familyId: string) => void }) {
  const [status, setStatus] = useState<"loading" | "pending" | "accepted" | "declined" | "gone">("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetchInvitationStatus(String(data.invitationId))
      .then((s) => live && setStatus(s ?? "gone"))
      .catch(() => live && setStatus("gone"));
    return () => {
      live = false;
    };
  }, [data.invitationId]);

  async function answer(accept: boolean) {
    setBusy(true);
    try {
      if (accept) {
        await acceptInvitation(String(data.familyId), uid, String(data.invitationId));
        toast.success(data.familyName ? t("You joined {family}", { family: String(data.familyName) }) : t("You joined the family"));
        onJoined(String(data.familyId));
      } else {
        await rejectInvitation(String(data.familyId), uid, String(data.invitationId));
        setStatus("declined");
        toast(t("Invitation declined"));
      }
    } catch {
      toast.error(t("Could not update the invitation. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (status === "loading") return <div className="mt-5 h-12 animate-pulse rounded-full bg-[#eceef3] dark:bg-white/10" />;
  if (status !== "pending") {
    return (
      <p className="mt-5 rounded-2xl bg-[#eceef3] px-4 py-3 text-[14px] text-[#3f434d] dark:bg-white/10 dark:text-white/75">
        {status === "accepted"
          ? t("You accepted this invitation.")
          : status === "declined"
            ? t("You declined this invitation.")
            : t("This invitation is no longer available.")}
      </p>
    );
  }
  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(true)}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white transition-[scale] active:scale-[0.98] disabled:opacity-60"
      >
        <CheckCircle2 className="size-[18px]" /> {busy ? t("Joining…") : t("Accept")}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(false)}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#eceef3] text-[15px] font-medium text-[#1f2330] transition-[scale] active:scale-[0.98] disabled:opacity-60 dark:bg-white/10 dark:text-white"
      >
        <X className="size-[18px]" /> {t("Decline")}
      </button>
    </div>
  );
}

function EmptyState({ filter, hasAny }: { filter: Filter; hasAny: boolean }) {
  const copy: Record<Filter, [string, string]> = {
    all: [t("No notifications yet"), t("Budget alerts, money tips and family updates will show up here.")],
    unread: [t("You're all caught up"), t("There are no unread notifications.")],
    updates: [t("No updates"), t("Budget and app updates will appear here.")],
    insights: [t("No insights yet"), t("Money tips and monthly reports will appear here.")],
    family: [t("No family updates"), t("Invites and family budget news will appear here.")],
  };
  const [title, body] = hasAny || filter !== "all" ? copy[filter] : copy.all;
  return (
    <div className="fade-in flex flex-col items-center px-6 pb-10 pt-10 text-center">
      <BellArt className="size-[132px] opacity-90" />
      <h2 className="mt-2 text-[19px] font-semibold tracking-tight text-[#14151a] dark:text-white">{title}</h2>
      <p className="mt-1.5 max-w-[280px] text-[14.5px] leading-relaxed text-[#6b6f7b] dark:text-white/60">{body}</p>
    </div>
  );
}

/** Soft 3D lavender bell (pure SVG, no image asset). */
function BellArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 160" className={className} aria-hidden>
      <defs>
        <linearGradient id="nb-body" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#f3efff" />
          <stop offset="0.45" stopColor="#c9b8ff" />
          <stop offset="1" stopColor="#8f74f5" />
        </linearGradient>
        <linearGradient id="nb-rim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b7a3ff" />
          <stop offset="0.5" stopColor="#efe9ff" />
          <stop offset="1" stopColor="#9a80f7" />
        </linearGradient>
        <radialGradient id="nb-ball" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#f5f1ff" />
          <stop offset="1" stopColor="#9b84f5" />
        </radialGradient>
        <radialGradient id="nb-dot" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#b9a4ff" />
          <stop offset="1" stopColor="#6d4ee8" />
        </radialGradient>
        <filter id="nb-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#6d4ee8" floodOpacity="0.28" />
        </filter>
      </defs>
      <g filter="url(#nb-shadow)" transform="rotate(14 80 80)">
        <circle cx="80" cy="30" r="9" fill="url(#nb-rim)" />
        <circle cx="80" cy="128" r="13" fill="url(#nb-ball)" />
        <path
          d="M80 34c-24 0-38 18-38 42v20c0 6-4 11-10 15-4 3-2 9 3 9h90c5 0 7-6 3-9-6-4-10-9-10-15V76c0-24-14-42-38-42z"
          fill="url(#nb-body)"
        />
        <path d="M35 118h90c4 0 6 3 4 6-1 2-3 3-5 3H36c-2 0-4-1-5-3-2-3 0-6 4-6z" fill="url(#nb-rim)" />
        <path d="M58 52c-6 7-9 15-9 26v18" stroke="#fff" strokeOpacity="0.75" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="118" cy="44" r="15" fill="url(#nb-dot)" />
        <path d="M118 37l-3 13" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}
