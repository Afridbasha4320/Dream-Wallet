import { useEffect, useState, useRef, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  Tag,
  Calendar,
  LayoutGrid,
  CreditCard,
  Landmark,
  UploadCloud,
  Check,
  ChevronRight,
  X,
  Loader2,
  Search,
  Trash2,
  Mic,
  ReceiptText,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

import { cn } from "@/lib/utils";
import { CATEGORIES, currentMonthKey, monthLabel, shiftMonth } from "@/lib/expense-utils";
import { formatDate, t, tCategory, tRich, tk } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { fetchExpenses } from "@/lib/data";
import { optimizedImage } from "@/lib/cloudinary";
import { VoiceExpenseSheet } from "@/components/VoiceExpenseSheet";
import { ReceiptScanButton, type ReceiptScanResult } from "@/components/ReceiptScanner";
import { clearDraft, loadDraft, saveDraft } from "@/lib/formDraft";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/**
 * The one expense form used across the app (Add Expense, Add Budget Expense,
 * Edit Expense). It only renders the form and collects values — saving is done
 * by the page that uses it, so each flow keeps its own data behaviour.
 */

export const expenseFormSchema = z.object({
  title: z.string().min(2, tk("Expense name must be at least 2 characters")).max(60, tk("Name is too long")),
  amount: z.coerce.number().positive(tk("Amount must be greater than 0")),
  category: z.string().min(1, tk("Please select a category")),
  customCategory: z.string().max(30, tk("Custom category name is too long")).optional(),
  date: z.string().min(1, tk("Please select a date")),
  paymentType: z.string(),
  upiApp: z.string(),
  customUpiApp: z.string().max(50, tk("App name is too long")).optional(),
  description: z.string().max(200, tk("Notes cannot exceed 200 characters")).optional(),
  isBudgetExpense: z.boolean(),
  /** Budget form only: "profit" is saved as a negative amount (the app's income convention),
   *  so it lowers "spent" and raises the remaining budget. */
  entryType: z.enum(["expense", "profit"]).optional(),
  /** "Which month's budget should this expense use?" (optional): yyyy-MM, "" = the month of the date. */
  budgetMonth: z.string().optional(),
});

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export const PAYMENT_METHODS = [
  { id: "UPI", label: "UPI", image: "/payment-icons/upi.png" },
  { id: "Cash", label: tk("Cash"), image: "/payment-icons/cash.png" },
  { id: "Debit Card", label: tk("Debit Card"), icon: CreditCard },
  { id: "Credit Card", label: tk("Credit Card"), icon: CreditCard },
  { id: "Bank Transfer", label: tk("Bank Transfer"), icon: Landmark },
] as const;

export const UPI_APPS = [
  { id: "PhonePe", label: "PhonePe", image: "/payment-icons/phonepe.png" },
  { id: "Google Pay", label: "GPay", image: "/payment-icons/gpay.png" },
  { id: "Paytm", label: "Paytm", image: "/payment-icons/paytm.png" },
  { id: "CRED", label: "CRED", image: "/payment-icons/cred.png" },
  { id: "BHIM", label: "BHIM", image: "/payment-icons/bhim.png" },
  { id: "Amazon Pay", label: "Amazon Pay", image: "/payment-icons/amazonpay.png" },
  { id: "FamPay", label: "FamPay", image: "/payment-icons/fampay.png" },
  { id: "MobiKwik", label: "MobiKwik", image: "/payment-icons/mobikwik.png" },
  { id: "Others", label: tk("Others"), image: "/payment-icons/upi.png" },
] as const;

export type ExpenseFormSubmitExtras = {
  /** newly picked receipt file, if any */
  file: File | null;
  /** true when an existing receipt was removed (edit mode) */
  imageRemoved: boolean;
  /**
   * Set while more spoken expenses are waiting (voice queue): call it after a successful save instead of
   * leaving the page, and the form fills in the next one. Undefined for the last one and for manual entries.
   */
  next?: () => void;
};

export function ExpenseForm({
  titleKey,
  subtitle,
  defaultValues,
  existingImageUrl = null,
  submitLabel,
  pendingLabel,
  isPending,
  uploadProgress,
  onBack,
  onSubmit: onValidSubmit,
  onDelete,
  deletePending = false,
  quickDates = false,
  noFutureDates = false,
  budgetMonth,
  dateLabel = t("Date"),
  voiceAdd = false,
  monthChoice = false,
  draftKey,
}: {
  /** Whole title as one key, e.g. tk("Add <accent>Expense</accent>"), so each language can order the words. */
  titleKey: string;
  subtitle?: ReactNode;
  defaultValues: ExpenseFormValues;
  existingImageUrl?: string | null;
  submitLabel: string;
  pendingLabel: string;
  isPending: boolean;
  uploadProgress: number;
  onBack: () => void;
  onSubmit: (values: ExpenseFormValues, extras: ExpenseFormSubmitExtras) => void;
  onDelete?: () => void;
  deletePending?: boolean;
  /** Today / Yesterday chips next to the calendar (family and travel expenses). */
  quickDates?: boolean;
  /** Only today and earlier can be picked. */
  noFutureDates?: boolean;
  dateLabel?: string;
  /**
   * Add screens: several spoken expenses fill this form one after another (see `next` in the submit extras).
   * Without it (edit screens) voice fills in the first one only.
   */
  voiceAdd?: boolean;
  /** Personal expenses: the optional "Which month's budget should this expense use?" choice. */
  monthChoice?: boolean;
  /**
   * Keeps a copy of what is typed (per user) under this key, so a reload (Android closing the
   * app in Recents, an app update) fills the form back in. Cleared on save and on Back.
   */
  draftKey?: string;
  /** Budget entries: the month the user came from (yyyy-MM); the date hint shows when the date is in another month. */
  budgetMonth?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(existingImageUrl);
  const [imageRemoved, setImageRemoved] = useState(false);

  const [showCategoryDialog, setShowCategoryDialog] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceBase, setVoiceBase] = useState<ExpenseFormValues>(defaultValues);

  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues,
  });

  const selectedCategory = form.watch("category");
  const entryType = form.watch("entryType") ?? "expense";
  const selectedPaymentType = form.watch("paymentType");
  const selectedUpiApp = form.watch("upiApp");
  const notesValue = form.watch("description") || "";

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      if (selected.size > 5 * 1024 * 1024) {
        toast.error(t("Image must be less than 5MB"));
        return;
      }
      setFile(selected);
      const url = URL.createObjectURL(selected);
      setPreview(url);
      setImageRemoved(false);
    }
  };

  const clearImage = () => {
    setFile(null);
    setPreview(null);
    if (existingImageUrl) setImageRemoved(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  function onSubmit(values: ExpenseFormValues) {
    if (values.category === "Other" && !values.customCategory?.trim()) {
      form.setError("customCategory", {
        type: "manual",
        message: tk("Please enter custom category name"),
      });
      setShowCategoryDialog(true);
      return;
    }
    submittedRef.current = true;
    onValidSubmit(values, { file, imageRemoved, next: voiceQueueRef.current.length ? nextVoiceItem : undefined });
  }

  // Categories the user typed earlier via "Other" come back as their own tiles
  // (read from the same cached expenses query the pages already use).
  const { user } = useAuth();

  // Draft safety net: fill back what was typed before a reload, then keep a copy of every change.
  const submittedRef = useRef(false);
  const [restored, setRestored] = useState(false);
  const uid = user?.uid;
  useEffect(() => {
    if (!draftKey || !uid) return;
    const keys = Object.keys(defaultValues) as (keyof ExpenseFormValues)[];
    const same = (v: Partial<ExpenseFormValues>) => keys.every((k) => String(v[k] ?? "") === String(defaultValues[k] ?? ""));
    const saved = loadDraft<Partial<ExpenseFormValues>>(uid, draftKey);
    if (saved && !same(saved)) {
      form.reset({ ...defaultValues, ...saved });
      if (saved.category === "Other" && saved.customCategory) setShowCustomInput(true);
      setRestored(true);
    }
    const sub = form.watch((values) => {
      if (same(values as Partial<ExpenseFormValues>)) clearDraft(uid, draftKey);
      else saveDraft(uid, draftKey, values);
    });
    return () => {
      sub.unsubscribe();
      // Saved (the page moves on after a successful save): the draft is done.
      if (submittedRef.current) clearDraft(uid, draftKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, uid]);

  const { data: myExpenses = [] } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });
  const builtInNames = new Set(CATEGORIES.map((c) => c.name.toLowerCase()));
  const customNames = new Map<string, string>();
  for (const e of myExpenses) {
    const name = (e.category || "").trim();
    const key = name.toLowerCase();
    if (name && key !== "income" && !builtInNames.has(key) && !customNames.has(key)) customNames.set(key, name);
  }
  const customCategoryTiles = [...customNames.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, icon: Tag, color: "var(--chart-4)" }));
  const otherIdx = CATEGORIES.findIndex((c) => c.name === "Other");
  const allCategories = [
    ...CATEGORIES.slice(0, otherIdx < 0 ? CATEGORIES.length : otherIdx),
    ...customCategoryTiles,
    ...(otherIdx < 0 ? [] : CATEGORIES.slice(otherIdx)),
  ];

  const [voiceNote, setVoiceNote] = useState<{ said: string; question: string; index: number; total: number; bill?: boolean } | null>(null);
  const voiceNoteRef = useRef<HTMLDivElement>(null);
  /** Spoken expenses still waiting after the one in the form (voice queue, add screens only). */
  const [voiceQueue, setVoiceQueue] = useState<ExpenseFormValues[]>([]);
  const voiceQueueRef = useRef<ExpenseFormValues[]>([]);
  voiceQueueRef.current = voiceQueue;

  function openVoice() {
    setVoiceBase({ ...defaultValues, ...form.getValues() });
    setVoiceOpen(true);
  }

  /**
   * Voice → this form, never a second form (founder rule 2026-12-07). Several expenses come one after another:
   * the first fills the form now, the rest wait in `voiceQueue`; the user checks each and taps the form's button.
   */
  function fillFromVoice(list: ExpenseFormValues[], info: { said: string; question: string }) {
    const items = voiceAdd ? list : list.slice(0, 1);
    const first = items[0];
    if (!first) return;
    const onlyFirst = !voiceAdd && list.length > 1 ? t("Only one expense can be edited here, so the first one will be used.") : "";
    const opts = { shouldDirty: true, shouldValidate: true } as const;
    (["title", "amount", "category", "customCategory", "date", "paymentType", "upiApp", "customUpiApp", "description"] as const).forEach((k) =>
      form.setValue(k, first[k] as never, opts),
    );
    if (defaultValues.isBudgetExpense && first.entryType) form.setValue("entryType", first.entryType, opts);
    setVoiceQueue(items.slice(1));
    showVoiceNote({ said: info.said, question: [info.question, onlyFirst].filter(Boolean).join(" "), index: 1, total: items.length });
  }

  /** Bill photo → this form (same card as voice), the photo becomes the receipt. */
  function fillFromReceipt(r: ReceiptScanResult) {
    const opts = { shouldDirty: true, shouldValidate: true } as const;
    (Object.keys(r.values) as (keyof ExpenseFormValues)[]).forEach((k) => form.setValue(k, r.values[k] as never, opts));
    if (defaultValues.isBudgetExpense && Object.keys(r.values).length) form.setValue("entryType", "expense", opts);
    if (r.values.category) setShowCustomInput(r.values.category === "Other" && !!r.values.customCategory);
    setFile(r.file);
    setPreview(URL.createObjectURL(r.file));
    setImageRemoved(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setVoiceQueue([]);
    showVoiceNote({ said: r.said, question: r.question, index: 1, total: 1, bill: true });
  }

  function showVoiceNote(note: { said: string; question: string; index: number; total: number; bill?: boolean }) {
    setVoiceNote(note);
    requestAnimationFrame(() => voiceNoteRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  /** Next spoken expense into the form (after the page saved the current one, or "Skip this one"). */
  function nextVoiceItem() {
    const [next, ...rest] = voiceQueueRef.current;
    if (!next) return;
    voiceQueueRef.current = rest;
    setVoiceQueue(rest);
    submittedRef.current = false;
    form.reset({ ...defaultValues, ...next });
    setFile(null);
    setPreview(existingImageUrl);
    setImageRemoved(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowCustomInput(next.category === "Other" && !!next.customCategory);
    setVoiceNote((n) => n && { said: n.said, question: "", index: n.index + 1, total: n.total });
    requestAnimationFrame(() => voiceNoteRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  const filteredCategories = allCategories.filter(
    (c) =>
      c.name.toLowerCase().includes(categorySearch.toLowerCase()) ||
      tCategory(c.name).toLowerCase().includes(categorySearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans select-none">
      {/* ========================================================================= */}
      {/* TOP BAR: [← Back]  [Logo Dream Pocket]  [spacer]                          */}
      {/* ========================================================================= */}
      <div className="slide-down mx-auto flex w-full max-w-xl items-center justify-between px-4 pt-[max(env(safe-area-inset-top),14px)] pb-2 md:max-w-[980px] md:px-6 md:pt-10">
        <button
          type="button"
          onClick={() => {
            // Back = the user leaves this entry on purpose.
            clearDraft(uid, draftKey);
            onBack();
          }}
          className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          aria-label={t("Back")}
        >
          <ArrowLeft className="size-5" />
        </button>

        {/* Logo: Logo PNG + Dream Pocket */}
        <div className="flex items-center gap-2">
          <img
            src="/logo.png"
            alt="Dream Pocket"
            className="size-7 object-contain shrink-0"
          />
          <span className="text-[15px] font-semibold tracking-tight text-foreground">
            Dream Pocket
          </span>
        </div>

        {/* Right slot: delete (edit mode) or spacer for centered alignment */}
        {onDelete ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                aria-label={t("Delete expense")}
                className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-destructive transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
              >
                <Trash2 className="size-[18px]" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="rounded-[1.75rem] border-0">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-[19px] font-semibold tracking-tight">{t("Are you absolutely sure?")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("This action cannot be undone. This will permanently delete your expense and remove it from your budget calculations.")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11 rounded-full border-0 bg-secondary shadow-none hover:bg-secondary/80">{t("Cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => onDelete()}
                  className="h-11 rounded-full bg-destructive text-white shadow-none hover:bg-destructive/90"
                >
                  {deletePending ? <Loader2 className="size-4 animate-spin" /> : t("Delete Expense")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <div className="size-10 pointer-events-none" />
        )}
      </div>

      {/* ========================================================================= */}
      {/* LARGE TITLE                                                               */}
      {/* ========================================================================= */}
      <div className="slide-down mx-auto w-full max-w-xl px-4 pt-4 pb-4 md:max-w-[980px] md:px-6 md:pt-12 md:pb-12 md:text-center">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-foreground md:text-[48px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[56px]">
          {tRich(titleKey, { accent: (c) => <span className="text-primary">{c}</span> })}
        </h1>
        {subtitle && (
          <p className="eyebrow mt-0.5 md:mt-3 md:text-[21px] md:leading-[1.38]">
            {subtitle}
          </p>
        )}
        {restored && (
          // Inline (not a toast): a toast at the top would cover the Back button.
          <div role="status" className="fade-in mt-3 flex items-center justify-between gap-3 rounded-2xl bg-primary/10 py-2 pl-3.5 pr-2 text-[13.5px] text-foreground">
            <span>{t("We kept what you were typing.")}</span>
            <button
              type="button"
              onClick={() => {
                clearDraft(uid, draftKey);
                form.reset(defaultValues);
                setShowCustomInput(false);
                setRestored(false);
              }}
              className="h-8 shrink-0 rounded-full bg-background px-3 text-[13px] font-medium text-primary transition-[scale] active:scale-95"
            >
              {t("Start fresh")}
            </button>
          </div>
        )}
        <div className="mt-4 flex items-stretch gap-2 md:mt-6">
        <button
          type="button"
          onClick={openVoice}
          className="voice-cta group inline-flex min-h-11 flex-auto cursor-pointer items-center gap-2 rounded-full bg-primary/10 py-1 pl-1.5 pr-3.5 text-[14px] font-medium text-primary md:flex-none md:pr-4 md:text-[14.5px] transition-[background-color,scale] duration-200 hover:bg-primary/15 active:scale-[0.97]"
        >
          <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <span className="voice-cta-ping" aria-hidden />
            <Mic className="relative size-4" />
          </span>
          <span className="text-left leading-tight">{voiceAdd ? t("Speak your expense") : t("Speak the changes")}</span>
        </button>
        <ReceiptScanButton
          className="flex-auto md:flex-none"
          base={{ ...defaultValues, ...form.getValues() }}
          categories={allCategories.map((c) => c.name)}
          budget={!!defaultValues.isBudgetExpense}
          onResult={fillFromReceipt}
        />
        </div>
        {voiceNote && (
          <div
            ref={voiceNoteRef}
            role="status"
            className="pop-in mt-4 rounded-[1.25rem] bg-primary/[0.07] px-4 py-3 ring-1 ring-primary/15 dark:bg-primary/10"
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                {voiceNote.bill ? <ReceiptText className="size-3.5" /> : <Mic className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                {voiceNote.total > 1 && (
                  <p className="mb-1.5 inline-flex rounded-full bg-primary px-2.5 py-0.5 text-[12.5px] font-semibold text-primary-foreground">
                    {t("Expense {n} of {total}", { n: voiceNote.index, total: voiceNote.total })}
                  </p>
                )}
                {voiceNote.said && (
                  <>
                    <p className="text-[12px] font-medium text-muted-foreground">{voiceNote.bill ? t("From your bill") : t("You said")}</p>
                    <p dir="auto" className="mt-0.5 break-words text-[14.5px] leading-snug text-foreground">
                      {voiceNote.bill ? voiceNote.said : `“${voiceNote.said}”`}
                    </p>
                  </>
                )}
                {voiceNote.question && (
                  <p dir="auto" className="mt-1.5 text-[14px] font-medium leading-snug text-amber-700 dark:text-amber-400">
                    {voiceNote.question}
                  </p>
                )}
                <p className="mt-1.5 text-[13.5px] font-semibold leading-snug text-primary">
                  {voiceQueue.length
                    ? t("Details filled in. Check them and tap {button}. The next one fills in after that.", { button: submitLabel })
                    : t("Details filled in. Check them and tap {button}.", { button: submitLabel })}
                </p>
                {voiceQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={nextVoiceItem}
                    disabled={isPending}
                    className="mt-2 h-9 cursor-pointer rounded-full bg-background px-3.5 text-[13px] font-medium text-muted-foreground ring-1 ring-foreground/10 transition-[scale] hover:text-foreground active:scale-95 disabled:opacity-50"
                  >
                    {t("Skip this one")}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setVoiceNote(null);
                  setVoiceQueue([]);
                }}
                aria-label={t("Close")}
                className="-mr-1.5 -mt-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* FORM BODY: amount-first hero, then grouped fields                         */}
      {/* ========================================================================= */}
      <div className="flex-1 mx-auto w-full max-w-xl px-4 pb-2 md:max-w-[680px] md:px-6 md:pb-24">
        <form onSubmit={form.handleSubmit(onSubmit)} className="stagger space-y-6 md:space-y-8">
          {/* 0. Budget only: Expense / Profit radio */}
          {defaultValues.isBudgetExpense && (
            <div role="radiogroup" aria-label={t("Entry type")} className="grid grid-cols-2 gap-2 rounded-full bg-secondary p-1">
              {(["expense", "profit"] as const).map((kind) => {
                const active = entryType === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => form.setValue("entryType", kind, { shouldDirty: true })}
                    className={`flex h-11 items-center justify-center gap-2 rounded-full text-[15px] font-semibold transition-[background-color,color,box-shadow] duration-200 ${
                      active
                        ? kind === "profit"
                          ? "bg-white text-[#0a8a5f] shadow-[0_2px_8px_-2px_rgb(0_0_0/0.15)] dark:bg-[#1c1c1e] dark:text-[#34d399]"
                          : "bg-white text-foreground shadow-[0_2px_8px_-2px_rgb(0_0_0/0.15)] dark:bg-[#1c1c1e]"
                        : "text-muted-foreground"
                    }`}
                  >
                    <span className={`grid size-4 place-items-center rounded-full border-2 ${active ? (kind === "profit" ? "border-[#0a8a5f]" : "border-foreground") : "border-muted-foreground/50"}`}>
                      {active && <span className={`size-1.5 rounded-full ${kind === "profit" ? "bg-[#0a8a5f]" : "bg-foreground"}`} />}
                    </span>
                    {kind === "profit" ? t("+ Profit") : t("Expense")}
                  </button>
                );
              })}
            </div>
          )}
          {/* 1. AMOUNT HERO with date */}
          <div className="hero-card p-5 xs:p-6 md:rounded-[36px] md:p-10 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
            {/* Amount */}
            <div className="group min-w-0">
              <div className="flex items-center gap-2">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-card/80 text-[15px] font-semibold text-primary shadow-[var(--shadow-card)]">
                  ₹
                </div>
                <label className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
                  {t("Amount")} <span className="text-destructive">*</span>
                </label>
              </div>
              <input
                type="number"
                step="0.01"
                placeholder="₹ 0.00"
                {...form.register("amount")}
                className="num mt-4 block w-full min-w-0 bg-transparent text-[44px] font-semibold leading-none tracking-tight text-foreground caret-primary outline-none placeholder:text-muted-foreground/35 xs:text-[48px] md:mt-6 md:text-[64px]"
              />
              {form.formState.errors.amount && (
                <p className="mt-2 text-[13px] text-destructive">
                  {t(form.formState.errors.amount.message ?? "")}
                </p>
              )}
            </div>

            {/* Date */}
            <div className="group mt-5 flex min-w-0 items-center justify-between gap-3 border-t border-foreground/[0.08] pt-4">
              <label className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground">
                {dateLabel} <span className="text-destructive">*</span>
              </label>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={dateLabel}
                    className="inline-flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-full bg-secondary/70 px-4 text-[15px] font-medium text-foreground transition-[background-color,color,scale] duration-200 hover:bg-secondary active:scale-[0.98] data-[state=open]:bg-foreground data-[state=open]:text-background dark:bg-white/5"
                  >
                    <Calendar className="size-4 shrink-0 opacity-70" />
                    <span className="truncate">
                      {form.watch("date")
                        ? formatDate(new Date(`${form.watch("date")}T00:00:00`), { day: "2-digit", month: "short", year: "numeric" })
                        : t("Select date")}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto rounded-2xl border-0 p-0 shadow-[var(--shadow-soft)]" align="end">
                  <CalendarComponent
                    mode="single"
                    captionLayout="dropdown"
                    startMonth={new Date(2000, 0)}
                    endMonth={new Date(2035, 11)}
                    selected={form.watch("date") ? new Date(`${form.watch("date")}T00:00:00`) : undefined}
                    onSelect={(d) => form.setValue("date", d ? format(d, "yyyy-MM-dd") : "")}
                    disabled={(d) =>
                      d > (noFutureDates ? new Date() : new Date("2035-12-31")) || d < new Date("1990-01-01")
                    }
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            {/* Budget entries may use any date (e.g. last month's leftover spend); say which month they count in. */}
            {defaultValues.isBudgetExpense && !form.watch("budgetMonth") && form.watch("date") && form.watch("date").slice(0, 7) !== (budgetMonth ?? currentMonthKey()) && (
              <p className="mt-2 text-right text-[12.5px] text-muted-foreground">
                {t("Counts in the {month} budget.", { month: monthLabel(form.watch("date").slice(0, 7)) })}
              </p>
            )}
            {quickDates && (
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {[
                  { label: t("Today"), value: format(new Date(), "yyyy-MM-dd") },
                  { label: t("Yesterday"), value: format(new Date(Date.now() - 86_400_000), "yyyy-MM-dd") },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    aria-pressed={form.watch("date") === q.value}
                    onClick={() => form.setValue("date", q.value, { shouldValidate: true })}
                    className="inline-flex h-9 items-center rounded-full border border-foreground/10 px-3.5 text-[13.5px] font-medium text-muted-foreground transition-[background-color,color,border-color,scale] duration-200 hover:bg-secondary active:scale-[0.97] aria-pressed:border-primary/30 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                  >
                    {q.label}
                  </button>
                ))}
                <span className="text-[12px] text-muted-foreground">{t("or tap the date for an earlier day")}</span>
              </div>
            )}
          </div>

          {/* 2 + 3. Name & Category — inset-grouped list */}
          <div className="group-list md:rounded-[28px]">
            {/* 2. Expense Name */}
            <div className="flex items-start gap-3 px-4 py-3 transition-colors duration-200 focus-within:bg-primary/[0.03]">
              <div className="mt-1 grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground/70">
                <Tag className="size-[18px] -rotate-45" />
              </div>
              <div className="min-w-0 flex-1">
                <label className="flex items-center gap-1 text-[13px] text-muted-foreground">
                  {t("Expense Name")} <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  placeholder={t("e.g., Lunch at Restaurant")}
                  {...form.register("title")}
                  className="h-8 w-full bg-transparent text-[17px] font-medium text-foreground caret-primary outline-none placeholder:font-normal placeholder:text-muted-foreground/50"
                />
                {form.formState.errors.title && (
                  <p className="pt-0.5 text-[13px] text-destructive">
                    {t(form.formState.errors.title.message ?? "")}
                  </p>
                )}
              </div>
            </div>

            {/* 3. Category */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setShowCategoryDialog(true)}
              className="group flex min-h-[64px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-200 hover:bg-muted active:bg-secondary/70"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground/70">
                  <LayoutGrid className="size-[18px]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[13px] text-muted-foreground">
                    {t("Category")} <span className="text-destructive">*</span>
                  </div>
                  <div className="truncate text-[17px] font-medium text-foreground">
                    {selectedCategory === "Other" && form.watch("customCategory")
                      ? form.watch("customCategory")
                      : selectedCategory ? tCategory(selectedCategory) : t("Select category")}
                  </div>
                </div>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground/60 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5" />
            </div>
          </div>

          {/* 4. Payment Type */}
          <div className="space-y-2">
            <div className="px-4">
              <span className="text-[13px] text-muted-foreground">
                {t("Payment Type")} <span className="text-destructive">*</span>
              </span>
            </div>

            {/* 5 Payment Methods as tiles */}
            <div className="grid grid-cols-5 gap-2 md:gap-3">
              {PAYMENT_METHODS.map((method) => {
                const isSelected = selectedPaymentType === method.id;
                const IconComponent = "icon" in method ? method.icon : null;
                const imageSrc = "image" in method ? method.image : null;

                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => {
                      form.setValue("paymentType", method.id);
                    }}
                    className={`group relative flex cursor-pointer flex-col items-center justify-start gap-1.5 rounded-2xl px-1 pt-2.5 pb-2 transition-[background-color,box-shadow,scale] duration-200 active:scale-95 ${
                      isSelected
                        ? "bg-primary/10 ring-1 ring-primary/40"
                        : "bg-card hover:bg-card/70"
                    }`}
                  >
                    {/* Tile Icon */}
                    <div className="relative">
                      <div
                        className={`size-10 rounded-xl overflow-hidden flex items-center justify-center ${
                          imageSrc
                            ? "bg-white ring-1 ring-border"
                            : isSelected
                            ? "bg-card"
                            : "bg-secondary"
                        }`}
                      >
                        {imageSrc ? (
                          <img
                            src={imageSrc}
                            alt={t(method.label)}
                            className="size-full object-contain p-1.5"
                          />
                        ) : (
                          IconComponent && (
                            <IconComponent
                              className={`size-5 ${
                                isSelected
                                  ? "text-primary"
                                  : "text-foreground/70"
                              }`}
                            />
                          )
                        )}
                      </div>

                      {/* Selected Checkmark Badge */}
                      {isSelected && (
                        <div className="pop-in absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                          <Check className="size-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>

                    {/* Label */}
                    <span
                      className={`line-clamp-2 min-h-[2.4em] max-w-full text-center text-[11px] leading-[1.2] transition-colors duration-200 ${
                        isSelected
                          ? "font-semibold text-primary"
                          : "font-medium text-foreground/75"
                      }`}
                    >
                      {t(method.label)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* UPI Sub-Options: Occurs DIRECTLY under the UPI option */}
            {selectedPaymentType === "UPI" && (
              <div className="relative mt-2 space-y-3 rounded-[1.25rem] bg-card p-3.5 animate-in fade-in slide-in-from-top-1 duration-300">
                {/* Pointer indicator aligned right under UPI */}
                <div className="absolute -top-1.5 left-[8%] size-3 rotate-45 rounded-[3px] bg-card" />

                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[13px] font-medium text-muted-foreground">
                    {t("Select UPI App:")}
                  </span>
                  <span className="truncate rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                    {selectedUpiApp === "Others" && form.watch("customUpiApp")?.trim()
                      ? form.watch("customUpiApp")
                      : t(selectedUpiApp)}
                  </span>
                </div>

                {/* 3x3 grid of UPI app tiles */}
                <div className="grid grid-cols-3 gap-2">
                  {UPI_APPS.map((app) => {
                    const isSelected = selectedUpiApp === app.id;
                    const isWhiteBgNeeded =
                      app.id === "Google Pay" ||
                      app.id === "Others" ||
                      app.id === "BHIM" ||
                      app.id === "Amazon Pay";

                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => form.setValue("upiApp", app.id)}
                        className={`group relative flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2.5 transition-[background-color,box-shadow,scale] duration-200 active:scale-95 ${
                          isSelected
                            ? "bg-primary/10 ring-1 ring-primary/40"
                            : "bg-secondary/50 hover:bg-secondary dark:bg-white/5"
                        }`}
                      >
                        {/* App icon */}
                        <div className="relative">
                          <div className="size-11 rounded-full overflow-hidden flex items-center justify-center bg-transparent">
                            {isWhiteBgNeeded ? (
                              <div className="size-full rounded-full bg-white flex items-center justify-center p-2 ring-1 ring-border">
                                <img
                                  src={app.image}
                                  alt={t(app.label)}
                                  className="size-full object-contain"
                                />
                              </div>
                            ) : (
                              <img
                                src={app.image}
                                alt={t(app.label)}
                                className="size-full object-cover rounded-full"
                              />
                            )}
                          </div>

                          {/* Selected Checkmark Badge */}
                          {isSelected && (
                            <div className="pop-in absolute -top-1 -right-1 grid size-4.5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                              <Check className="size-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        {/* Label */}
                        <span
                          className={`max-w-full truncate text-center text-[12px] leading-tight transition-colors duration-200 ${
                            isSelected
                              ? "font-semibold text-primary"
                              : "font-medium text-foreground/75"
                          }`}
                        >
                          {t(app.label)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom UPI Input when "Others" is selected */}
                {selectedUpiApp === "Others" && (
                  <div className="slide-down pt-1 space-y-1">
                    <input
                      type="text"
                      placeholder={t("e.g. UPI ID or custom app")}
                      {...form.register("customUpiApp")}
                      className="h-11 w-full rounded-xl border border-input bg-card px-3.5 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground/60 focus:border-primary focus:ring-4 focus:ring-primary/15"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. Notes */}
          <div className="space-y-2">
            <div className="px-4">
              <span className="text-[13px] text-muted-foreground">
                {t("Notes")}
              </span>
            </div>

            <div className="relative rounded-[1.25rem] border border-transparent bg-card transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15">
              <textarea
                placeholder={t("Add notes...")}
                maxLength={200}
                rows={2}
                {...form.register("description")}
                className="w-full resize-none bg-transparent p-4 pb-8 text-[16px] text-foreground caret-primary placeholder:text-muted-foreground/60 focus:outline-none"
              />
              <span className="num absolute right-4 bottom-2.5 text-[12px] text-muted-foreground">
                {notesValue.length} / 200
              </span>
            </div>
          </div>

          {/* 6. Receipt (Optional) */}
          <div className="space-y-2">
            <div className="px-4">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[13px] text-muted-foreground">
                  {t("Receipt")}
                </span>
                <span className="text-[13px] text-muted-foreground/70">
                  {t("(Optional)")}
                </span>
              </div>
            </div>

            {/* Hidden native input: triggers mobile OS chooser (Gallery, Files, Camera) */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,application/pdf"
              className="hidden"
              onChange={handleImageChange}
            />

            {preview ? (
              /* Attached Preview */
              <div className="slide-down relative flex items-center justify-between gap-3 rounded-[1.25rem] bg-card p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={file ? preview : optimizedImage(preview, 400)}
                    alt={t("Receipt preview")}
                    className="pop-in size-14 shrink-0 rounded-xl object-cover ring-1 ring-border"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium text-foreground max-w-[190px]">
                      {file?.name || t("Current receipt")}
                    </p>
                    <p className="mt-0.5 text-[13px] text-primary">
                      {file ? t("✓ Attached successfully") : t("✓ Attached")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearImage}
                  className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground/70 transition-[background-color,color,scale] duration-200 hover:text-destructive active:scale-90"
                  title={t("Remove image")}
                  aria-label={t("Remove image")}
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              /* Single Unified Upload Option: tap opens mobile OS chooser (Camera, Gallery, Files) */
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="group flex w-full cursor-pointer flex-col items-center justify-center rounded-[1.25rem] border border-dashed border-input bg-card px-3 py-6 text-center transition-[background-color,border-color,scale] duration-200 hover:border-primary/50 active:scale-[0.99]"
              >
                <div className="mb-2.5 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                  <UploadCloud className="size-5" />
                </div>
                <span className="text-[15px] font-semibold tracking-tight text-foreground">
                  {t("Upload Receipt")}
                </span>
                <span className="mt-0.5 text-[13px] text-muted-foreground">
                  {t("Add a bill, invoice or payment screenshot")}
                </span>
                <span className="mt-2.5 inline-block rounded-full bg-secondary px-2.5 py-0.5 text-[11px] text-muted-foreground">
                  {t("JPG, PNG or PDF (Max 5 MB)")}
                </span>
              </button>
            )}
          </div>

          {/* 7. Which month's budget (optional), kept low in the form: most expenses never need it */}
          {monthChoice && <MonthChoice value={form.watch("budgetMonth") || ""} date={form.watch("date")} onChange={(m) => form.setValue("budgetMonth", m, { shouldDirty: true })} />}

          {/* 8. Bottom Button: Add Expense (sticky on mobile) */}
          <div className="sticky bottom-0 z-20 -mx-4 bg-gradient-to-t from-background from-60% to-transparent px-4 pt-5 pb-[max(env(safe-area-inset-bottom),16px)] md:static md:mx-0 md:bg-none md:px-0 md:pt-0 md:pb-0">
            <button
              type="submit"
              disabled={isPending}
              className="btn-pill btn-primary h-12 w-full cursor-pointer border-0 text-[16px] font-semibold disabled:opacity-60 md:h-14 md:text-[17px]"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  <span>
                    {uploadProgress > 0 && uploadProgress < 100
                      ? t("Uploading Receipt ({percent}%)...", { percent: uploadProgress })
                      : pendingLabel}
                  </span>
                </>
              ) : (
                <>
                  <Check className="size-5" />
                  <span>{submitLabel}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <VoiceExpenseSheet
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        budget={!!defaultValues.isBudgetExpense}
        noFutureDates={noFutureDates}
        categories={allCategories.map((c) => c.name)}
        base={voiceBase}
        onFill={fillFromVoice}
      />

      {/* ========================================================================= */}
      {/* CATEGORY PICKER POPUP DIALOG                                              */}
      {/* ========================================================================= */}
      <Dialog open={showCategoryDialog} onOpenChange={setShowCategoryDialog}>
        <DialogContent className="w-[94vw] max-w-lg rounded-[1.75rem] border-0 bg-background p-5 sm:p-6">
          <DialogHeader className="text-left">
            <DialogTitle className="text-[22px] font-semibold tracking-tight">{t("Select Category")}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              {t("Choose the category that best describes this expense")}
            </DialogDescription>
          </DialogHeader>

          {/* Search bar */}
          <div className="relative mt-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t("Search category...")}
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-4 text-[15px] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15"
            />
          </div>

          {/* Category tiles */}
          <div className="stagger grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[50vh] overflow-y-auto mt-2 p-1">
            {filteredCategories.map((c) => {
              const Icon = c.icon;
              const isSelected = selectedCategory === c.name;

              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    form.setValue("category", c.name);
                    if (c.name === "Other") {
                      setShowCustomInput(true);
                    } else {
                      form.setValue("customCategory", "");
                      setShowCustomInput(false);
                      setShowCategoryDialog(false);
                    }
                  }}
                  className={`group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center transition-[background-color,box-shadow,scale] duration-200 active:scale-95 ${
                    isSelected
                      ? "bg-primary/10 text-primary ring-1 ring-primary/40"
                      : "bg-card text-foreground hover:bg-card/70"
                  }`}
                >
                  <div
                    className={`grid size-10 place-items-center rounded-xl ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : ""
                    }`}
                    style={isSelected ? undefined : { backgroundColor: `color-mix(in oklab, ${c.color} 14%, transparent)`, color: c.color }}
                  >
                    <Icon className="size-5" />
                  </div>
                  <span className="text-[12px] font-medium tracking-tight leading-tight">
                    {tCategory(c.name)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Category Input if "Other" is chosen */}
          {(showCustomInput || selectedCategory === "Other") && (
            <div className="slide-down mt-2 space-y-2 border-t border-border pt-4">
              <label className="px-1 text-[13px] text-muted-foreground">
                {t("Custom Category Name")}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder={t("e.g. Subscriptions, Pet Care")}
                  {...form.register("customCategory")}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3.5 text-[15px] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground/60 focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (form.watch("customCategory")?.trim()) {
                      setShowCategoryDialog(false);
                    } else {
                      toast.error(t("Please enter a category name"));
                    }
                  }}
                  className="btn-pill btn-primary shrink-0 cursor-pointer"
                >
                  {t("Confirm")}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * "Which month's budget should this expense use?" (founder, 2026-12-08). Optional: nothing chosen =
 * the month of the date, as before. Tap a chosen option again to clear it.
 */
function MonthChoice({ value, date, onChange }: { value: string; date: string; onChange: (month: string) => void }) {
  const cur = currentMonthKey();
  const prev = shiftMonth(cur, -1);
  const [custom, setCustom] = useState(!!value && value !== cur && value !== prev);
  const months = Array.from({ length: 27 }, (_, i) => shiftMonth(cur, 2 - i)); // 2 ahead … 24 back
  const pick = (m: string) => {
    setCustom(false);
    onChange(value === m ? "" : m);
  };
  const chip = (active: boolean) =>
    cn(
      "inline-flex h-10 min-w-0 cursor-pointer items-center justify-center rounded-full px-3.5 text-[13.5px] font-medium transition-[background-color,color,scale] duration-200 active:scale-[0.97]",
      active ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-secondary/80",
    );
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">{t("Which month's budget should this expense use?")}</legend>
      <p className="px-4 text-[13px] text-muted-foreground" aria-hidden>
        {t("Which month's budget should this expense use?")}{" "}
        <span className="text-muted-foreground/70">{t("(Optional)")}</span>
      </p>
      <div className="rounded-[1.25rem] bg-card p-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={value === cur && !custom} onClick={() => pick(cur)} className={chip(value === cur && !custom)}>
          {t("Current month ({month})", { month: monthLabel(cur).split(" ")[0]! })}
        </button>
        <button type="button" aria-pressed={value === prev && !custom} onClick={() => pick(prev)} className={chip(value === prev && !custom)}>
          {t("Previous month ({month})", { month: monthLabel(prev).split(" ")[0]! })}
        </button>
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => {
            if (custom) {
              setCustom(false);
              onChange("");
            } else setCustom(true);
          }}
          className={chip(custom)}
        >
          {t("Custom month")}
        </button>
      </div>
      {custom && (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("Choose a month")}
          className="mt-2.5 h-11 w-full cursor-pointer rounded-full bg-secondary px-4 text-[15px] text-foreground outline-none ring-primary/40 focus:ring-2"
        >
          <option value="">{t("Choose a month")}</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      )}
      <p className="mt-2 text-[12.5px] text-muted-foreground">
        {value
          ? t("Counts in the {month} budget.", { month: monthLabel(value) })
          : t("Not chosen: it counts in the month of its date{month}.", { month: date ? ` (${monthLabel(date.slice(0, 7))})` : "" })}
      </p>
      </div>
    </fieldset>
  );
}
