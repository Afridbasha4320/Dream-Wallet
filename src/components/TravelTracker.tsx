import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, CalendarRange, CircleDashed, Clock3, Copy, ImagePlus, IndianRupee, Loader2, Luggage, Plus, ReceiptText, RefreshCw, Wallet } from "lucide-react";

import { formatINR } from "@/lib/expense-utils";
import { dateLocale, t, tk, tRich } from "@/lib/i18n";
import { markTravelWeekPaid, saveTravelSettings, sendFamilyPush } from "@/lib/data";
import { shortDate } from "@/lib/family-chat";
import { isUpiId, shiftISO, upiPayLink, weekLabel, type TravelSettings, type TravelWeek } from "@/lib/travel";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { Input } from "@/components/ui/input";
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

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

/* ------------------------------------------------------ Pay + payment proof */

/**
 * The payer's block on a week card: the amount to pay, and Pay (opens any UPI app with the
 * amount filled in). The week is marked paid only after the payer uploads the screenshot (+).
 */
function PayBlock({ week, upiId, onPay }: { week: TravelWeek; upiId?: string; onPay?: (weekId: string) => void }) {
  const amount = week.unpaidTotal;
  const upi = upiId?.trim() ?? "";
  const link = upi && isUpiId(upi) ? upiPayLink(upi, amount, `Travel ${weekLabel(week.id)}`) : null;
  return (
    <div className="mt-4 rounded-2xl bg-[#0a8a5f]/[0.07] p-4 dark:bg-[#3ddc97]/[0.08]">
      <div className="flex items-end justify-between gap-3">
        <span className="text-[13px] font-medium text-[#0a6e4c] dark:text-[#3ddc97]">{t("Amount to pay")}</span>
        <span key={amount} className="value-pop num origin-right text-[30px] font-bold leading-none tracking-tight text-[#0a6e4c] dark:text-[#3ddc97]">
          {formatINR(amount)}
        </span>
      </div>
      {link ? (
        <>
          <a
            href={link}
            onClick={() => onPay?.(week.id)}
            className="mt-3.5 flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#0e9b6b] to-[#0a7d55] text-[16.5px] font-semibold text-white shadow-[0_10px_22px_-12px_rgb(10_125_85/0.9)] transition-[scale,filter] duration-200 hover:brightness-110 active:scale-[0.98]"
          >
            <IndianRupee className="size-5" />
            {tRich("Pay <n>{amount}</n>", { n: (c) => <span className="num">{c}</span> }, { amount: formatINR(amount) })}
          </a>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
            <span className="truncate">{t("Opens your UPI app · to {upi}", { upi })}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(upi).then(() => toast.success(t("UPI ID copied")), () => {});
              }}
              className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              aria-label={t("Copy UPI ID")}
            >
              <Copy className="size-3.5" />
            </button>
          </p>
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-[12.5px] leading-snug text-amber-800 dark:text-amber-200">
          {t("No UPI ID yet. The group owner can add it in Group info → Travel Tracker.")}
        </p>
      )}
      <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[12px] leading-snug text-muted-foreground">
        <Plus className="mt-px size-3.5 shrink-0" />
        <span>{t("After paying, tap + at the bottom to upload the payment screenshot.")}</span>
      </p>
    </div>
  );
}

/**
 * The payer's "+" sheet: pick the week, attach the payment screenshot, and mark it paid.
 * The screenshot is saved with the payment, so everyone in the group can see it.
 */
export function PaymentProofSheet({
  open,
  onOpenChange,
  familyId,
  weeks,
  meUid,
  weekId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  familyId: string;
  weeks: TravelWeek[];
  meUid: string;
  /** Preselect this week (the one the payer just paid). */
  weekId?: string | null;
}) {
  const payable = weeks.filter((w) => w.unpaid.length > 0).sort((a, b) => (a.id < b.id ? -1 : 1)); // oldest first
  const [pick, setPick] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const chosen = payable.find((w) => w.id === (pick ?? weekId)) ?? payable[0];

  const reset = () => {
    if (preview) URL.revokeObjectURL(preview);
    setPick(null);
    setFile(null);
    setPreview(null);
    setProgress(0);
  };
  const close = (o: boolean) => {
    if (busy) return;
    if (!o) reset();
    onOpenChange(o);
  };
  const choose = (f: File | null | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return void toast.error(t("Choose a screenshot (an image)."));
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  async function submit() {
    if (!chosen) return;
    if (!file) return void toast.error(t("Add the payment screenshot first."));
    setBusy(true);
    try {
      let url: string;
      try {
        url = (await uploadToCloudinary(file, setProgress)).url;
      } catch {
        throw new Error("upload");
      }
      await markTravelWeekPaid(familyId, chosen.id, chosen.unpaid, meUid, url);
      toast.success(t("Week of {week} marked as paid", { week: wl(chosen.id) }));
      void sendFamilyPush({ type: "travel-paid", familyId, weekId: chosen.id });
      setBusy(false);
      reset();
      onOpenChange(false);
      return;
    } catch (e: any) {
      const m = String(e?.message);
      if (m.includes("already-paid")) {
        toast.info(t("This week is already marked as paid."));
        setBusy(false);
        reset();
        onOpenChange(false);
        return;
      }
      toast.error(m === "upload" ? t("Failed to upload image. Please try again.") : t("Could not mark as paid. Check your internet and try again."));
    }
    setBusy(false);
  }

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] overflow-y-auto rounded-t-[28px] border-0 bg-[#f4f5f8] p-0 dark:bg-[#111113] md:left-auto md:right-0 md:top-0 md:h-full md:max-h-none md:w-[440px] md:rounded-none"
      >
        <SheetHeader className="sticky top-0 z-10 space-y-0 border-b border-black/[0.06] bg-white px-5 pb-3 pt-4 text-left dark:border-white/[0.08] dark:bg-[#1c1c1e]">
          <SheetTitle className="flex items-center gap-2 text-[18px] font-semibold">
            <ReceiptText className="size-5 text-[#0a8a5f] dark:text-[#3ddc97]" /> {t("Upload payment proof")}
          </SheetTitle>
          <SheetDescription className="text-[12.5px]">
            {t("Everyone in the group sees that the week is paid, with your screenshot.")}
          </SheetDescription>
        </SheetHeader>

        {!chosen ? (
          <p className="flex items-center justify-center gap-2 px-5 py-12 text-center text-[13.5px] text-muted-foreground">
            <BadgeCheck className="size-4 text-[#0a8a5f]" /> {t("Nothing to pay right now.")}
          </p>
        ) : (
          <div className="space-y-4 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-4">
            {/* Which week */}
            <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1c1c1e]">
              {payable.map((w) => {
                const on = w.id === chosen.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setPick(w.id)}
                    aria-pressed={on}
                    className={`flex w-full items-center gap-3 border-t border-black/[0.05] px-4 py-3.5 text-left first:border-t-0 dark:border-white/5 ${on ? "bg-[#0a8a5f]/[0.07]" : ""}`}
                  >
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[#0a8a5f] bg-[#0a8a5f]" : "border-black/20 dark:border-white/25"}`}>
                      {on && <span className="size-2 rounded-full bg-white" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-medium">{t("Week of {week}", { week: wl(w.id) })}</span>
                      <span className="block text-[12px] text-muted-foreground">
                        {t(w.unpaid.length === 1 ? "{n} expense" : "{n} expenses", { n: w.unpaid.length })}
                      </span>
                    </span>
                    <span className="num shrink-0 text-[16px] font-semibold">{formatINR(w.unpaidTotal)}</span>
                  </button>
                );
              })}
            </div>

            {/* Screenshot */}
            <label
              className={`relative flex min-h-[180px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-white text-center transition-colors dark:bg-[#1c1c1e] ${
                preview ? "border-transparent" : "border-black/15 hover:border-[#0a8a5f]/60 dark:border-white/15"
              }`}
            >
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {preview ? (
                <>
                  <img src={preview} alt={t("Payment screenshot")} className="max-h-[320px] w-full object-contain" />
                  <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/60 px-3 py-1 text-[12px] font-medium text-white">{t("Change")}</span>
                </>
              ) : (
                <>
                  <span className="grid size-12 place-items-center rounded-full bg-[#0a8a5f]/10 text-[#0a8a5f] dark:text-[#3ddc97]">
                    <ImagePlus className="size-6" />
                  </span>
                  <span className="mt-2.5 text-[15px] font-medium">{t("Add payment screenshot")}</span>
                  <span className="mt-0.5 text-[12px] text-muted-foreground">{t("From your UPI app, after the payment succeeds")}</span>
                </>
              )}
            </label>

            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || !file}
              className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#0e9b6b] to-[#0a7d55] text-[16px] font-semibold text-white shadow-[0_10px_22px_-12px_rgb(10_125_85/0.9)] transition-[scale,filter,opacity] duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
            >
              {busy ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  {progress > 0 && progress < 100 ? t("Uploading… {n}%", { n: Math.round(progress) }) : t("Saving…")}
                </>
              ) : (
                <>
                  <BadgeCheck className="size-5" />
                  {tRich("Mark paid · <n>{amount}</n>", { n: (c) => <span className="num">{c}</span> }, { amount: formatINR(chosen.unpaidTotal) })}
                </>
              )}
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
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
  upiId,
  onPay,
}: {
  familyId: string;
  week: TravelWeek;
  meUid: string;
  canPay: boolean;
  payerNames: string[];
  nameOf: (uid: string) => string;
  /** Group's UPI ID (Travel Tracker settings): the payer's Pay button opens it. */
  upiId?: string;
  /** The payer tapped Pay (the page then offers the screenshot upload on return). */
  onPay?: (weekId: string) => void;
}) {
  void familyId;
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
            {p.proof && (
              <a href={p.proof} target="_blank" rel="noreferrer" className="ml-auto shrink-0 pl-2 font-semibold underline underline-offset-2">
                {t("View screenshot")}
              </a>
            )}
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
            <PayBlock week={week} upiId={upiId} onPay={onPay} />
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
  upiId,
  onPay,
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
  upiId?: string;
  onPay?: (weekId: string) => void;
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
                <WeekSummaryCard familyId={familyId} week={w} meUid={meUid} canPay={canPay} payerNames={payerNames} nameOf={nameOf} upiId={upiId} onPay={onPay} />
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
  const savedUpi = travel?.upiId ?? "";
  const [upi, setUpi] = useState(savedUpi);
  const upiOk = upi.trim() === "" || isUpiId(upi);
  useEffect(() => setUpi(savedUpi), [savedUpi]); // saved on another device

  async function save(next: { enabled: boolean; payerIds: string[]; upiId?: string }, msg: string) {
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
            {t("Members add daily travel expenses with the real date. Every Monday–Sunday week gets a total. The payer pays by UPI and uploads the payment screenshot.")}
          </p>
        </div>
      </div>

      {enabled && (
        <div className="mt-4">
          <p className="text-[13px] font-medium">{t("Who pays travel expenses")}</p>
          {isAdmin ? (
            <>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{t("Only they see the Pay button and the + to upload the payment screenshot.")}</p>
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

      {enabled && (isAdmin || savedUpi) && (
        <div className="mt-4">
          <label htmlFor="travel-upi" className="text-[13px] font-medium">{t("UPI ID that receives payments")}</label>
          {isAdmin ? (
            <>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{t("The payer's Pay button opens this UPI ID with the week's amount filled in.")}</p>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!upiOk || upi.trim() === savedUpi) return;
                  void save({ enabled: true, payerIds, upiId: upi.trim() }, upi.trim() ? t("UPI ID saved") : t("UPI ID removed"));
                }}
              >
                <Input
                  id="travel-upi"
                  value={upi}
                  onChange={(e) => setUpi(e.target.value)}
                  placeholder="name@ybl"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={100}
                  aria-invalid={!upiOk}
                  className="h-11 flex-1 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={saving || !upiOk || upi.trim() === savedUpi}
                  className="h-11 shrink-0 rounded-xl bg-[#1546a8] px-4 text-[14px] font-semibold text-white transition-opacity disabled:opacity-40"
                >
                  {t("Save")}
                </button>
              </form>
              {!upiOk && <p className="mt-1.5 text-[12px] text-destructive">{t("Enter a UPI ID like name@ybl.")}</p>}
            </>
          ) : (
            <p className="mt-0.5 text-[13px] text-muted-foreground">{savedUpi}</p>
          )}
        </div>
      )}

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Turn off Travel Tracker Mode?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Weekly summaries and payments are hidden for everyone. Nothing is deleted: expenses and paid weeks stay, and turning it on again brings them back.")}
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
