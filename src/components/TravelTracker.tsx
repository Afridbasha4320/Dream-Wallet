import { useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, CalendarRange, CircleDashed, Clock3, Luggage, RefreshCw, Wallet } from "lucide-react";

import { formatINR } from "@/lib/expense-utils";
import { dateLocale, t, tk, tRich } from "@/lib/i18n";
import { markTravelWeekPaid, saveTravelSettings, sendFamilyPush } from "@/lib/data";
import { shortDate } from "@/lib/family-chat";
import { shiftISO, weekLabel, type TravelSettings, type TravelWeek } from "@/lib/travel";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const timeOf = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

/** Week label with month names in the chosen language. */
const wl = (weekId: string) => weekLabel(weekId, dateLocale());

const joinNames = (xs: string[]) =>
  xs.length <= 1 ? xs[0] ?? "" : t("{names} and {last}", { names: xs.slice(0, -1).join(", "), last: xs[xs.length - 1]! });

/* ------------------------------------------------------------ status pill */

const STATUS = {
  open: { label: tk("In progress"), cls: "bg-[#1546a8]/10 text-[#1546a8] dark:bg-[#5b8cff]/15 dark:text-[#9db8ff]", Icon: CircleDashed },
  pending: { label: tk("Pending"), cls: "bg-amber-500/12 text-amber-700 dark:text-amber-300", Icon: Clock3 },
  paid: { label: tk("Paid"), cls: "bg-[#0a8a5f]/10 text-[#0a8a5f] dark:text-[#3ddc97]", Icon: BadgeCheck },
  late: { label: tk("Extra pending"), cls: "bg-amber-500/12 text-amber-700 dark:text-amber-300", Icon: Clock3 },
} as const;

export function WeekStatusPill({ status }: { status: TravelWeek["status"] }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${s.cls}`}>
      <s.Icon className="size-3.5" /> {t(s.label)}
    </span>
  );
}

/* -------------------------------------------------------- Payment Done */

/**
 * The payer's big button. Confirms first ("Have you completed this week's travel expense
 * payment?"); the amount is always the full unpaid amount of the week, never typed.
 */
export function PaymentDoneButton({
  familyId,
  week,
  meUid,
  nameOf,
}: {
  familyId: string;
  week: TravelWeek;
  meUid: string;
  nameOf: (uid: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const amount = week.unpaidTotal;
  const people = new Map<string, number>();
  for (const e of week.unpaid) people.set(e.addedBy, (people.get(e.addedBy) ?? 0) + (Number(e.amount) || 0));
  const who = (uid: string) => (uid === meUid ? t("you") : nameOf(uid));
  const toWhom = people.size === 1 ? [who([...people.keys()][0]!)] : [...people].map(([uid, a]) => `${who(uid)} (${formatINR(a)})`);

  async function confirm() {
    setBusy(true);
    try {
      await markTravelWeekPaid(familyId, week.id, week.unpaid, meUid);
      toast.success(t("Week of {week} marked as paid", { week: wl(week.id) }));
      void sendFamilyPush({ type: "travel-paid", familyId, weekId: week.id });
      setOpen(false);
    } catch (e: any) {
      if (String(e?.message).includes("already-paid")) {
        toast.info(t("This week is already marked as paid."));
        setOpen(false);
      } else {
        toast.error(t("Could not mark as paid. Check your internet and try again."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#0e9b6b] to-[#0a7d55] text-[16.5px] font-semibold text-white shadow-[0_10px_22px_-12px_rgb(10_125_85/0.9)] transition-[scale,filter] duration-200 hover:brightness-110 active:scale-[0.98]"
      >
        <BadgeCheck className="size-5" />
        {tRich("Payment Done · <n>{amount}</n>", { n: (c) => <span className="num">{c}</span> }, { amount: formatINR(amount) })}
      </button>
      <AlertDialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Have you completed this week's travel expense payment?")}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-[14px]">
                <p>
                  {toWhom.length
                    ? tRich("Week of <b>{week}</b>: <a>{amount}</a> to {names}.", { b: (c) => <b>{c}</b>, a: (c) => <b className="num">{c}</b> }, { week: wl(week.id), amount: formatINR(amount), names: joinNames(toWhom) })
                    : tRich("Week of <b>{week}</b>: <a>{amount}</a>.", { b: (c) => <b>{c}</b>, a: (c) => <b className="num">{c}</b> }, { week: wl(week.id), amount: formatINR(amount) })}
                </p>
                <p>{t("The whole amount is marked as paid and a new cycle starts. This can't be undone.")}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("Not yet")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(ev) => {
                ev.preventDefault();
                void confirm();
              }}
              className="bg-[#0a8a5f] text-white hover:bg-[#0a7d55]"
            >
              {busy ? t("Saving…") : t("Yes, payment done")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* ------------------------------------------------------ weekly summary */

export function WeekSummaryCard({
  familyId,
  week,
  meUid,
  canPay,
  payerNames,
  nameOf,
}: {
  familyId: string;
  week: TravelWeek;
  meUid: string;
  canPay: boolean;
  payerNames: string[];
  nameOf: (uid: string) => string;
}) {
  const waitingFor = joinNames(payerNames) || t("the payer");
  return (
    <div
      data-week-id={week.id}
      className="w-full overflow-hidden rounded-[20px] bg-white text-left shadow-[0_1px_2px_rgb(0_0_0/0.1)] dark:bg-[#1c1c1e]"
    >
      <div className="px-5 pb-4 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#1546a8]/10 text-[#1546a8] dark:bg-[#5b8cff]/15 dark:text-[#9db8ff]">
              <Luggage className="size-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">
                {week.status === "open" ? t("This week so far") : t("Weekly travel summary")}
              </span>
              <span className="block truncate text-[12.5px] text-muted-foreground">{t("Week of {week}", { week: wl(week.id) })}</span>
            </span>
          </div>
          <WeekStatusPill status={week.status} />
        </div>

        {week.days.length > 0 && (
          <ul className="mt-3.5 divide-y divide-dashed divide-black/[0.07] border-y border-dashed border-black/[0.07] dark:divide-white/10 dark:border-white/10">
            {week.days.map((d) => (
              <li key={d.date} className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
                <span className="truncate">{shortDate(d.date, undefined, dateLocale())}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-[12px] text-muted-foreground">
                    {t(d.count === 1 ? "{n} expense" : "{n} expenses", { n: d.count })}
                  </span>
                  <span className="num w-[86px] text-right font-medium">{formatINR(d.total)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {week.perMember.length > 1 && (
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
            {week.perMember.map((m) => `${m.uid === meUid ? t("You") : nameOf(m.uid)} ${formatINR(m.total)}`).join(" · ")}
          </p>
        )}

        <div className="mt-3 flex items-end justify-between gap-3">
          <span className="text-[13px] font-medium text-muted-foreground">{t("Week total")}</span>
          <span key={week.total} className="value-pop num origin-right text-[26px] font-semibold leading-none tracking-tight">
            {formatINR(week.total)}
          </span>
        </div>

        {week.payments.map((p, i) => (
          <p key={i} className="mt-3 flex items-start gap-1.5 rounded-xl bg-[#0a8a5f]/[0.07] px-3 py-2 text-[12.5px] leading-snug text-[#0a6e4c] dark:text-[#3ddc97]">
            <BadgeCheck className="mt-px size-4 shrink-0" />
            <span>
              {p.by === meUid
                ? tRich("<b>{amount}</b> paid by you · {time}", { b: (c) => <b className="num">{c}</b> }, { amount: formatINR(p.amount), time: timeOf(p.at) })
                : tRich("<b>{amount}</b> paid by {name} · {time}", { b: (c) => <b className="num">{c}</b> }, { amount: formatINR(p.amount), name: nameOf(p.by), time: timeOf(p.at) })}
            </span>
          </p>
        ))}

        {week.status === "late" && (
          <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-[12.5px] leading-snug text-amber-800 dark:text-amber-200">
            <Clock3 className="mt-px size-4 shrink-0" />
            <span>
              {tRich("<b>{amount}</b> added after payment · pending", { b: (c) => <b className="num">{c}</b> }, { amount: formatINR(week.unpaidTotal) })}
            </span>
          </p>
        )}

        {week.unpaid.length > 0 &&
          (canPay ? (
            <PaymentDoneButton familyId={familyId} week={week} meUid={meUid} nameOf={nameOf} />
          ) : (
            <p className="mt-3 text-center text-[12.5px] text-muted-foreground">
              {week.status === "open"
                ? t("{names} can pay after the week ends", { names: waitingFor })
                : t("Waiting for {names} to pay {amount}", { names: waitingFor, amount: formatINR(week.unpaidTotal) })}
            </p>
          ))}
      </div>
      <div className="h-[4px] bg-[#00b9f5]" />
      <div className="h-[5px] bg-[#002970]" />
    </div>
  );
}

/* --------------------------------------------- chat activity (system) */

/** Small centred chat notes after a paid week: who paid, and the new cycle. */
export function WeekActivity({ week, meUid, nameOf }: { week: TravelWeek; meUid: string; nameOf: (uid: string) => string }) {
  if (!week.payments.length) return null;
  const last = week.payments[week.payments.length - 1]!;
  const next = shiftISO(week.id, 7);
  return (
    <div className="mt-2 flex flex-col items-center gap-1.5">
      {week.payments.map((p, i) => (
        <span key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[#dff3ea] px-3 py-1 text-center text-[12px] text-[#0a6e4c] shadow-[0_1px_1px_rgb(0_0_0/0.05)] dark:bg-[#123a2b] dark:text-[#9be7c4]">
          <BadgeCheck className="size-3.5 shrink-0" />
          <span className="truncate">
            {p.by === meUid
              ? tRich("You marked <b>{amount}</b> as paid · {time}", { b: (c) => <b className="num">{c}</b> }, { amount: formatINR(p.amount), time: timeOf(p.at) })
              : tRich("{name} marked <b>{amount}</b> as paid · {time}", { b: (c) => <b className="num">{c}</b> }, { name: nameOf(p.by), amount: formatINR(p.amount), time: timeOf(p.at) })}
          </span>
        </span>
      ))}
      {week.status === "paid" && (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[#e1e4ea] px-3 py-1 text-center text-[12px] text-[#54585f] dark:bg-[#2c2c2e] dark:text-[#c7c7cc]">
          <RefreshCw className="size-3.5 shrink-0" />
          <span className="truncate">{t("New cycle started · week of {week}", { week: wl(next) })}</span>
        </span>
      )}
      <span className="sr-only">{t("Last payment {time}", { time: timeOf(last.at) })}</span>
    </div>
  );
}

/* ---------------------------------------------------- all weeks sheet */

export function TravelWeeksSheet({
  open,
  onOpenChange,
  weeks,
  familyId,
  meUid,
  canPay,
  payerNames,
  nameOf,
  focusWeek,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  weeks: TravelWeek[];
  familyId: string;
  meUid: string;
  canPay: boolean;
  payerNames: string[];
  nameOf: (uid: string) => string;
  focusWeek?: string | null;
}) {
  const pending = weeks.reduce((s, w) => s + w.unpaidTotal, 0);
  const paid = weeks.reduce((s, w) => s + w.paidTotal, 0);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] overflow-y-auto rounded-t-[28px] border-0 bg-[#f4f5f8] p-0 dark:bg-[#111113] md:left-auto md:right-0 md:top-0 md:h-full md:max-h-none md:w-[440px] md:rounded-none"
        onOpenAutoFocus={(e) => {
          if (!focusWeek) return;
          e.preventDefault();
          requestAnimationFrame(() =>
            document.querySelector(`[data-sheet-week="${focusWeek}"]`)?.scrollIntoView({ block: "start" }),
          );
        }}
      >
        <SheetHeader className="sticky top-0 z-10 space-y-0 border-b border-black/[0.06] bg-white px-5 pb-3 pt-4 text-left dark:border-white/[0.08] dark:bg-[#1c1c1e]">
          <SheetTitle className="flex items-center gap-2 text-[18px] font-semibold">
            <CalendarRange className="size-5 text-[#1546a8] dark:text-[#9db8ff]" /> {t("Travel weeks")}
          </SheetTitle>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[12px]">
            <div className="rounded-xl bg-amber-500/10 px-3 py-2">
              <p className="text-amber-800 dark:text-amber-200">{t("Pending")}</p>
              <p className="num text-[16px] font-semibold">{formatINR(pending)}</p>
            </div>
            <div className="rounded-xl bg-[#0a8a5f]/10 px-3 py-2">
              <p className="text-[#0a6e4c] dark:text-[#3ddc97]">{t("Paid so far")}</p>
              <p className="num text-[16px] font-semibold">{formatINR(paid)}</p>
            </div>
          </div>
        </SheetHeader>
        <div className="space-y-3 px-3 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          {weeks.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-10 text-center text-[13px] text-muted-foreground">
              <Wallet className="size-4" /> {t("No travel expenses yet.")}
            </p>
          ) : (
            weeks.map((w) => (
              <div key={w.id} data-sheet-week={w.id} className="scroll-mt-28">
                <WeekSummaryCard familyId={familyId} week={w} meUid={meUid} canPay={canPay} payerNames={payerNames} nameOf={nameOf} />
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------- group info settings */

export function TravelSettingsSection({
  familyId,
  meUid,
  isAdmin,
  travel,
  members,
  nameOf,
}: {
  familyId: string;
  meUid: string;
  isAdmin: boolean;
  travel?: TravelSettings;
  members: { userId: string }[];
  nameOf: (uid: string) => string;
}) {
  const [confirmOff, setConfirmOff] = useState(false);
  const [saving, setSaving] = useState(false);
  const enabled = !!travel?.enabled;
  const payerIds = travel?.payerIds ?? [];

  async function save(next: { enabled: boolean; payerIds: string[] }, msg: string) {
    setSaving(true);
    try {
      await saveTravelSettings(familyId, meUid, next, travel);
      toast.success(msg);
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin && !enabled) return null;

  return (
    <div className="mt-2 bg-white px-5 py-5 dark:bg-[#1c1c1e]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#1546a8]/10 text-[#1546a8] dark:bg-[#5b8cff]/15 dark:text-[#9db8ff]">
          <Luggage className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="travel-mode" className="text-[15px] font-semibold">
              {t("Travel Tracker Mode")}
            </label>
            {isAdmin ? (
              <Switch
                id="travel-mode"
                checked={enabled}
                disabled={saving}
                onCheckedChange={(on) =>
                  on ? void save({ enabled: true, payerIds }, t("Travel Tracker Mode is on")) : setConfirmOff(true)
                }
              />
            ) : (
              <span className="text-[12.5px] font-medium text-[#0a8a5f]">{t("On")}</span>
            )}
          </div>
          <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">
            {t("Members add daily travel expenses with the real date. Every Monday–Sunday week gets a total, and the payer taps Payment Done once it is paid.")}
          </p>
        </div>
      </div>

      {enabled && (
        <div className="mt-4">
          <p className="text-[13px] font-medium">{t("Who pays travel expenses")}</p>
          {isAdmin ? (
            <>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{t("Only they see the Payment Done button.")}</p>
              <div className="mt-2 divide-y divide-black/[0.05] rounded-2xl bg-[#f4f5f8] dark:divide-white/5 dark:bg-white/5">
                {members.map((m) => {
                  const on = payerIds.includes(m.userId);
                  return (
                    <label key={m.userId} className="flex cursor-pointer items-center gap-3 px-3.5 py-3 text-[14.5px]">
                      <Checkbox
                        checked={on}
                        disabled={saving}
                        onCheckedChange={(c) =>
                          void save(
                            {
                              enabled: true,
                              payerIds: c ? [...new Set([...payerIds, m.userId])] : payerIds.filter((x) => x !== m.userId),
                            },
                            c ? (m.userId === meUid ? t("You can now mark weeks as paid") : t("{name} can now mark weeks as paid", { name: nameOf(m.userId) })) : t("Payer removed"),
                          )
                        }
                      />
                      <span className="truncate">{m.userId === meUid ? t("You") : nameOf(m.userId)}</span>
                    </label>
                  );
                })}
              </div>
              {payerIds.length === 0 && (
                <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-200">
                  {t("Choose who pays, so someone can mark weeks as paid.")}
                </p>
              )}
            </>
          ) : (
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {payerIds.length ? joinNames(payerIds.map((u) => (u === meUid ? t("You") : nameOf(u)))) : t("Not chosen yet")}
            </p>
          )}
        </div>
      )}

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Turn off Travel Tracker Mode?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Weekly summaries and Payment Done are hidden for everyone. Nothing is deleted: expenses and paid weeks stay, and turning it on again brings them back.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Keep it on")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void save({ enabled: false, payerIds }, t("Travel Tracker Mode is off"))}>
              {t("Turn off")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
