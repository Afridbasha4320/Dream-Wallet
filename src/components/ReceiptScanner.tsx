import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, ScanLine, X } from "lucide-react";
import { toast } from "sonner";

import { VoiceApiError, checkReceiptFile, receiptAttachment, scanReceipt, type VoiceExpense } from "@/lib/voice";
import { todayISO } from "@/lib/expense-utils";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type ExpenseFormValues } from "@/components/ExpenseForm";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Bill photo → the page's own expense form (same rule as voice: no second form).
 * The user takes a photo or picks one; the AI reads the grand total, the bill date, the category,
 * the shop name, how it was paid and a short items note. Whatever happens (read, no bill, AI down),
 * the photo itself comes back too, so the form can attach it as the receipt.
 */

export type ReceiptScanResult = {
  /** Only what was read on the bill; fields not read are left out (the form keeps its own values). */
  values: Partial<ExpenseFormValues>;
  /** The receipt to attach: the original photo (or a sharp JPEG copy when it is over the form's 5 MB limit). */
  file: File;
  /** Short line for the note under the form, e.g. "Bill from D-Mart" ("" when nothing was read). */
  said: string;
  /** What the user should check or fill in themselves ("" when everything was read). */
  question: string;
};

/** One bill as form values: only fields the AI could read, so nothing the user typed is wiped. */
function billToValues(e: VoiceExpense, base: ExpenseFormValues, categories: string[]): Partial<ExpenseFormValues> {
  const v: Partial<ExpenseFormValues> = {};
  const title = e.title.trim();
  if (title.length >= 2) v.title = title.slice(0, 60);
  if (e.amount !== null && e.amount > 0) v.amount = e.amount;
  if (e.category) {
    const known = categories.includes(e.category);
    const custom = known ? (e.category === "Other" ? e.customCategory.trim() : "") : (e.customCategory || e.category).trim();
    if (known || custom) {
      v.category = known ? e.category : "Other";
      v.customCategory = custom.slice(0, 30);
    }
  }
  if (e.date && e.date <= todayISO()) v.date = e.date;
  if (e.paymentType) {
    v.paymentType = e.paymentType;
    if (e.paymentType === "UPI") {
      v.upiApp = e.upiApp || (base.paymentType === "UPI" ? base.upiApp : "") || "PhonePe";
      v.customUpiApp = "";
    }
  }
  if (e.notes.trim()) v.description = e.notes.trim().slice(0, 200);
  return v;
}

export function ReceiptScanButton({
  base,
  categories,
  budget,
  onResult,
  className,
}: {
  /** The form's current values (used for the UPI app when the bill only says "UPI"). */
  base: ExpenseFormValues;
  /** Category names shown in the form (built-in + the user's own). */
  categories: string[];
  /** Budget form: tells the server (same context as voice). */
  budget: boolean;
  onResult: (r: ReceiptScanResult) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scanning = !!photoUrl;

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhotoUrl(null);
    if (cameraRef.current) cameraRef.current.value = "";
    if (galleryRef.current) galleryRef.current.value = "";
  }, []);

  const close = useCallback(() => {
    reset();
    setOpen(false);
  }, [reset]);

  // Leaving the page mid-scan: stop the request.
  useEffect(() => () => abortRef.current?.abort(), []);
  // Free the shown photo whenever it changes or the button goes away.
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  async function onPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = checkReceiptFile(file);
    if (problem) {
      toast.error(problem);
      return;
    }

    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;
    setPhotoUrl(URL.createObjectURL(file));

    // The receipt copy is made after the scan, not at the same time (two big photo decodes at once can crash old iPhones).
    const attachment = () => receiptAttachment(file);
    try {
      const result = await scanReceipt(file, { categories, budget, defaultDate: base.date }, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const bill = result.expenses[0];
      const file2 = await attachment();
      if (ctrl.signal.aborted) return;
      if (!bill) {
        const question = t("We couldn't find a bill in this photo. The photo is attached; please fill in the details.");
        onResult({ values: {}, file: file2, said: "", question });
        toast.error(question);
        close();
        return;
      }
      const values = billToValues(bill, base, categories);
      const asks: string[] = [];
      if (values.amount === undefined) asks.push(t("Could not read the total. Please type the amount."));
      if (values.date === undefined) asks.push(t("Could not read the date on the bill. Please check the date."));
      if (values.category === undefined) asks.push(t("Please pick a category."));
      const name = values.title ?? "";
      onResult({
        values,
        file: file2,
        said: name ? t("Bill from {name}", { name }) : t("Bill photo"),
        question: asks.join(" "),
      });
      if (asks.length) toast(t("Bill read. Please check the highlighted details."));
      else toast.success(t("Bill read. Check the details and save."));
      close();
    } catch (err) {
      if (ctrl.signal.aborted || (err as Error)?.name === "AbortError") return;
      const message =
        err instanceof VoiceApiError ? err.message : t("Could not read that bill right now. Please try again.");
      const file2 = await attachment();
      const question = t("{reason} The photo is attached; please fill in the details.", { reason: message });
      onResult({ values: {}, file: file2, said: "", question });
      toast.error(message);
      close();
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "group inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-primary/10 py-1 pl-1.5 pr-3.5 text-[14px] font-medium text-primary md:pr-4 md:text-[14.5px] transition-[background-color,scale] duration-200 hover:bg-primary/15 active:scale-[0.97]",
          className,
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
          <Camera className="size-4" aria-hidden />
        </span>
        <span className="text-left leading-tight">{t("Scan bill")}</span>
      </button>

      {/* Hidden pickers: camera straight away on phones, gallery / files everywhere. */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPicked} />
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onPicked} />

      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent
          className="!bottom-0 !top-auto !left-0 flex max-h-[92dvh] w-full max-w-none !translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-[1.75rem] border-0 bg-background p-0 sm:rounded-t-[1.75rem] md:!bottom-auto md:!left-1/2 md:!top-1/2 md:max-w-[480px] md:!-translate-x-1/2 md:!-translate-y-1/2 md:rounded-[1.75rem] [&>button:last-child]:hidden"
          onInteractOutside={(e) => {
            if (scanning) e.preventDefault();
          }}
        >
          <DialogTitle className="sr-only">{t("Scan bill")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("Take a photo of a bill or pick one. The amount, date and category are filled in for you to check.")}
          </DialogDescription>

          {/* Header */}
          <div className="shrink-0 px-5 pt-2.5 md:pt-5">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-foreground/15 md:hidden" aria-hidden />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[17px] font-semibold tracking-tight text-foreground">{t("Scan bill")}</p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                  {t("Amount, date and category are read from the photo.")}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={t("Close")}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground/70 transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2 pt-4">
            {!scanning ? (
              <div className="grid grid-cols-2 gap-3">
                <PickTile
                  icon={<Camera className="size-6" aria-hidden />}
                  label={t("Take photo")}
                  hint={t("Use the camera")}
                  onClick={() => cameraRef.current?.click()}
                  primary
                />
                <PickTile
                  icon={<ImagePlus className="size-6" aria-hidden />}
                  label={t("Upload from gallery")}
                  hint={t("JPG, PNG or WebP, up to 15 MB")}
                  onClick={() => galleryRef.current?.click()}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center" role="status" aria-live="polite">
                <style>{SCAN_CSS}</style>
                <div
                  className="relative w-full max-w-[300px] overflow-hidden rounded-[1.25rem] bg-secondary ring-1 ring-foreground/10"
                  // Safari: keep the sweep inside the rounded corners.
                  style={{ clipPath: "inset(0 round 1.25rem)", WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
                >
                  <img src={photoUrl!} alt={t("Your bill")} className="block max-h-[46dvh] w-full object-contain" />
                  <div className="pointer-events-none absolute inset-0 bg-primary/[0.06]" aria-hidden />
                  {/* Scan frame corners */}
                  <span className="dp-scan-corner left-3 top-3 border-l-[3px] border-t-[3px] rounded-tl-lg" aria-hidden />
                  <span className="dp-scan-corner right-3 top-3 border-r-[3px] border-t-[3px] rounded-tr-lg" aria-hidden />
                  <span className="dp-scan-corner bottom-3 left-3 border-b-[3px] border-l-[3px] rounded-bl-lg" aria-hidden />
                  <span className="dp-scan-corner bottom-3 right-3 border-b-[3px] border-r-[3px] rounded-br-lg" aria-hidden />
                  {/* The sweeping light bar */}
                  <div className="dp-scan-bar" aria-hidden />
                </div>
                <p className="mt-4 inline-flex items-center gap-2 text-[15px] font-medium text-foreground">
                  <ScanLine className="dp-scan-icon size-4.5 text-primary" aria-hidden />
                  {t("Reading your bill…")}
                </p>
                <p className="mt-1 text-center text-[12.5px] text-muted-foreground">
                  {t("This takes a few seconds. You can check everything before saving.")}
                </p>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-foreground/[0.06] px-5 pt-3 pb-[max(env(safe-area-inset-bottom),14px)]">
            <button
              type="button"
              onClick={scanning ? reset : close}
              className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-secondary text-[15px] font-medium text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-[0.98]"
            >
              <X className="size-4" /> {t("Cancel")}
            </button>
            <p className="mt-2 text-center text-[11.5px] text-muted-foreground/80">
              {t("The photo is only used to fill this form and is attached as the receipt.")}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PickTile({
  icon,
  label,
  hint,
  onClick,
  primary = false,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-[148px] cursor-pointer flex-col items-start justify-between gap-3 rounded-[1.35rem] p-4 text-left transition-[background-color,scale,box-shadow] duration-200 active:scale-[0.97]",
        primary
          ? "bg-primary text-primary-foreground shadow-[0_10px_30px_-12px_color-mix(in_oklab,var(--primary)_70%,transparent)] hover:brightness-105"
          : "bg-secondary text-foreground ring-1 ring-foreground/[0.06] hover:bg-secondary/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.09]",
      )}
    >
      <span
        className={cn(
          "grid size-11 place-items-center rounded-2xl",
          primary ? "bg-primary-foreground/15" : "bg-primary/10 text-primary",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[15.5px] font-semibold leading-tight">{label}</span>
        <span className={cn("mt-1 block text-[12px] leading-snug", primary ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {hint}
        </span>
      </span>
    </button>
  );
}

/** Scanning motion: a bright bar with a soft trail sweeps up and down the bill. Off under reduced motion. */
const SCAN_CSS = `
.dp-scan-bar {
  position: absolute; left: 0; right: 0; top: 0; height: 22%;
  background: linear-gradient(to bottom, transparent, color-mix(in oklab, var(--primary) 22%, transparent) 70%, color-mix(in oklab, var(--primary) 55%, white) 98%, transparent);
  border-bottom: 3px solid color-mix(in oklab, var(--primary) 70%, white);
  box-shadow: 0 6px 18px color-mix(in oklab, var(--primary) 60%, transparent);
  animation: dp-scan-sweep 1.9s cubic-bezier(0.65, 0, 0.35, 1) infinite alternate;
  will-change: transform;
}
@keyframes dp-scan-sweep {
  from { transform: translateY(-100%); }
  to { transform: translateY(355%); }
}
.dp-scan-corner {
  position: absolute; width: 26px; height: 26px;
  border-color: color-mix(in oklab, var(--primary) 80%, white);
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.35));
}
.dp-scan-icon { animation: dp-scan-blink 1.2s ease-in-out infinite; }
@keyframes dp-scan-blink { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) {
  .dp-scan-bar { animation: none !important; top: auto; bottom: 0; height: 100%; opacity: 0.5; border-bottom: 0; box-shadow: none; }
  .dp-scan-icon { animation: none !important; }
}
`;
