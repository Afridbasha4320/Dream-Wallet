import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Pencil,
  Calendar,
  LayoutGrid,
  CreditCard,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  Image as ImageIcon,
  Trash2,
  ChevronRight,
  Plus,
  Loader2,
  Share2,
  Copy,
  MessageCircleQuestion,
  Mail,
  Download,
} from "lucide-react";
import { toast } from "sonner";

import { useRequireAuth } from "@/lib/auth";
import { fetchExpense, removeExpense } from "@/lib/data";
import { type Expense, categoryMeta, monthLabel } from "@/lib/expense-utils";
import { optimizedImage } from "@/lib/cloudinary";
import { FullPageLoader } from "@/components/Loader";
import { getReceiptFileToShare, downloadReceiptFile } from "@/lib/receipt-generator";
import { dateLocale, formatDate, t, tCategory, tRich, tk } from "@/lib/i18n";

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
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/expense/$id")({
  component: ExpenseDetailPage,
});

function getPaymentMethodDetails(method?: string) {
  const m = (method || "UPI").toLowerCase();
  if (m.includes("phonepe") || m.includes("phone_pe") || m.includes("phone pe")) {
    return { label: "PhonePe", icon: "/payment-icons/phonepe.png" };
  }
  if (m.includes("gpay") || m.includes("google pay") || m.includes("google_pay")) {
    return { label: "Google Pay", icon: "/payment-icons/gpay.png" };
  }
  if (m.includes("paytm")) {
    return { label: "Paytm", icon: "/payment-icons/paytm.png" };
  }
  if (m.includes("cred")) {
    return { label: "CRED", icon: "/payment-icons/cred.png" };
  }
  if (m.includes("bhim")) {
    return { label: "BHIM", icon: "/payment-icons/bhim.png" };
  }
  if (m.includes("amazon") || m.includes("amazon pay") || m.includes("amazonpay")) {
    return { label: "Amazon Pay", icon: "/payment-icons/amazonpay.png" };
  }
  if (m.includes("fampay")) {
    return { label: "FamPay", icon: "/payment-icons/fampay.png" };
  }
  if (m.includes("mobikwik")) {
    return { label: "MobiKwik", icon: "/payment-icons/mobikwik.png" };
  }
  if (m.includes("cash")) {
    return { label: tk("Cash"), icon: "/payment-icons/cash.png" };
  }
  if (m.includes("debit")) {
    return { label: tk("Debit Card"), isCard: true };
  }
  if (m.includes("credit")) {
    return { label: tk("Credit Card"), isCard: true };
  }
  if (m.includes("bank") || m.includes("transfer")) {
    return { label: tk("Bank Transfer"), isBank: true };
  }
  return { label: method || "UPI", icon: "/payment-icons/upi.png" };
}

function getCategoryVisual(category: string) {
  const c = (category || "").toLowerCase();
  if (c.includes("food") || c.includes("dining") || c.includes("restaurant") || c.includes("lunch")) {
    return {
      circleBg: "bg-[#fde2db]",
      iconColor: "text-[#e11d48]",
      label: tk("Food & Dining"),
    };
  }
  if (c.includes("shop")) {
    return {
      circleBg: "bg-[#fee2e2]",
      iconColor: "text-[#f97316]",
      label: tk("Shopping"),
    };
  }
  if (c.includes("travel") || c.includes("transport") || c.includes("bus") || c.includes("apsrtc")) {
    return {
      circleBg: "bg-[#e0f2fe]",
      iconColor: "text-[#0284c7]",
      label: tk("Transport"),
    };
  }
  if (c.includes("grocer") || c.includes("garlic")) {
    return {
      circleBg: "bg-[#fef3c7]",
      iconColor: "text-[#d97706]",
      label: tk("Groceries"),
    };
  }
  if (c.includes("transfer") || c.includes("upi")) {
    return {
      circleBg: "bg-[#ecfdf5]",
      iconColor: "text-[#059669]",
      label: tk("Transfer"),
    };
  }
  return {
    circleBg: "bg-[#fde2db]",
    iconColor: "text-[#e11d48]",
    label: category || tk("Expense"),
  };
}

function formatDetailDateTime(expense: Expense): string {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const isToday = expense.date === todayStr;

    if (expense.createdAt?.seconds) {
      const d = new Date(expense.createdAt.seconds * 1000);
      const timeStr = d.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit", hour12: true });
      if (isToday) return t("Today, {time}", { time: timeStr });
      return `${formatDate(new Date(expense.date), { day: "2-digit", month: "short", year: "numeric" })}, ${timeStr}`;
    }

    if (isToday) return t("Today, {time}", { time: "1:24 PM" });
    return `${formatDate(new Date(expense.date), { day: "2-digit", month: "short", year: "numeric" })}, 12:21 PM`;
  } catch {
    return t("Today, {time}", { time: "1:24 PM" });
  }
}

function ExpenseDetailPage() {
  const { id } = useParams({ from: "/expense/$id" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { loading: authLoading, user } = useRequireAuth();

  const [isDeleting, setIsDeleting] = useState(false);
  const [showFullImage, setShowFullImage] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [isSharingReceipt, setIsSharingReceipt] = useState(false);

  // Check cached or sessionStorage expense first
  const cachedExpense = useMemo(() => {
    try {
      const stored = sessionStorage.getItem("expense_" + id);
      if (stored) return JSON.parse(stored) as Expense;
    } catch {}
    return null;
  }, [id]);

  const { data: fetchedExpense, isLoading: queryLoading } = useQuery({
    queryKey: ["expense", id],
    queryFn: () => fetchExpense(id),
    enabled: !!id && !cachedExpense,
  });

  const expense = cachedExpense || fetchedExpense || null;

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!expense) return;
      await removeExpense(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses", user?.uid] });
      toast.success(t("Expense deleted successfully!"));
      setIsDeleting(false);
      navigate({ to: "/expenses" });
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to delete expense"));
      setIsDeleting(false);
    },
  });

  if (authLoading || (queryLoading && !expense)) {
    return <FullPageLoader label={t("Loading transaction details...")} />;
  }

  if (!expense) {
    return (
      <div className="stagger min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center">
        <div className="mb-5 grid size-16 place-items-center rounded-2xl bg-secondary text-muted-foreground">
          <CreditCard className="size-8 stroke-[1.6]" />
        </div>
        <h2 className="text-[22px] font-semibold tracking-tight text-foreground">{t("Transaction not found")}</h2>
        <p className="text-[15px] text-muted-foreground mt-1 max-w-sm">
          {t("This transaction may have been removed or does not exist.")}
        </p>
        <button
          onClick={() => navigate({ to: "/expenses" })}
          className="btn-pill btn-primary mt-6 h-12 cursor-pointer px-6 font-semibold"
        >
          {t("View All Expenses")}
        </button>
      </div>
    );
  }

  const meta = categoryMeta(expense.category);
  const Icon = meta.icon;
  const visual = getCategoryVisual(expense.category);
  const dateTimeStr = formatDetailDateTime(expense);
  const isIncome = (expense.category || "").toLowerCase() === "income" || expense.amount < 0;
  const cleanTitle = expense.title.startsWith("Paid to ") || expense.title.startsWith("Received from ")
    ? expense.title.replace(/^(Paid to |Received from )/, "")
    : expense.title;

  function handleBack() {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate({ to: "/expenses" });
    }
  }

  async function handleShareReceipt() {
    if (!expense) return;
    setIsSharingReceipt(true);
    try {
      const file = await getReceiptFileToShare(expense, dateTimeStr);
      const shareTitle = t("Dream Pocket Receipt - {title}", { title: cleanTitle });
      // Link back to this expense in the app; kept inside `text` because many share
      // targets (WhatsApp on Android) drop the separate `url` field when a file is attached.
      const expenseLink = `${window.location.origin}/expense/${expense.id}`;
      const shareText = `${t("{title}: ₹{amount} on {date}", { title: cleanTitle, amount: Math.abs(expense.amount).toLocaleString("en-IN"), date: dateTimeStr })} | Dream Pocket
${expenseLink}`;

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: shareTitle,
            text: shareText,
            files: [file],
          });
        } catch (shareErr: any) {
          if (shareErr?.name === "AbortError") {
            // User cancelled share sheet
            return;
          }
          downloadReceiptFile(file);
          toast.info(t("Receipt downloaded to your device."));
        }
      } else if (navigator.share) {
        try {
          await navigator.share({
            title: shareTitle,
            text: shareText,
          });
          downloadReceiptFile(file);
          toast.success(t("Receipt downloaded & transaction summary shared!"));
        } catch (shareErr: any) {
          if (shareErr?.name === "AbortError") return;
          downloadReceiptFile(file);
        }
      } else {
        downloadReceiptFile(file);
        toast.success(t("Receipt image downloaded successfully!"));
      }
    } catch (err: any) {
      console.error("Error generating receipt:", err);
      toast.error(t("Could not generate receipt image. Please try again."));
    } finally {
      setIsSharingReceipt(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans select-none">
      {/* ========================================================================= */}
      {/* TOP BAR: [← Back]  [Logo Dream Pocket]  [spacer]                          */}
      {/* ========================================================================= */}
      <div className="slide-down mx-auto flex w-full max-w-xl items-center justify-between px-4 pt-[max(env(safe-area-inset-top),14px)] pb-3 md:max-w-[1100px] md:px-6 md:pt-10">
        <button
          type="button"
          onClick={handleBack}
          className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          aria-label={t("Go back")}
        >
          <ArrowLeft className="size-5" />
        </button>

        {/* Logo: Dream Pocket PNG Logo beside Dream Pocket title */}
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

        {/* Spacer for centered alignment */}
        <div className="size-10 pointer-events-none" />
      </div>

      {/* ========================================================================= */}
      {/* RECEIPT LAYOUT: amount hero + grouped details + actions                   */}
      {/* ========================================================================= */}
      <div className="stagger mx-auto grid w-full max-w-xl flex-1 content-start gap-4 px-4 pt-1 pb-12 md:max-w-[1100px] md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:grid-rows-[auto_auto_1fr] md:gap-x-6 md:gap-y-5 md:px-6 md:pt-6 md:pb-20">
        {/* ---------- HERO: amount ---------- */}
        <div className="hero-card px-5 pt-7 pb-8 text-center md:col-start-1 md:row-start-1 md:rounded-[36px] md:px-10 md:pt-14 md:pb-16 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
          {/* Fluid curved line artwork overlays */}
          <svg
            aria-hidden
            className="absolute inset-0 -z-10 w-full h-full pointer-events-none opacity-[0.12]"
            viewBox="0 0 400 300"
            preserveAspectRatio="none"
          >
            <path
              d="M-50,80 C100,180 250,20 450,140 L450,300 L-50,300 Z"
              fill="url(#wave-grad-page)"
            />
            <defs>
              <linearGradient id="wave-grad-page" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#047857" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>

          <div className="relative flex flex-col items-center">
            {/* Category tile */}
            <div
              className="grid size-14 place-items-center rounded-2xl md:size-16 md:rounded-[20px]"
              style={{ backgroundColor: `color-mix(in oklab, ${meta.color} 14%, transparent)`, color: meta.color }}
            >
              <Icon className="size-7" />
            </div>

            {/* "Expense" / "Income" Label */}
            <span className="mt-4 text-[13px] font-medium text-muted-foreground md:mt-6 md:text-[17px] md:font-semibold md:text-foreground">
              {isIncome ? t("Income") : t("Expense")}
            </span>

            {/* Amount */}
            <div className="value-pop num mt-1 max-w-full truncate text-[42px] font-bold leading-none tracking-tight text-foreground xs:text-[46px] md:mt-3 md:text-[64px] lg:text-[80px]">
              {isIncome ? "+ " : "- "}₹{Math.abs(expense.amount).toLocaleString("en-IN")}
            </div>

            {/* Title with Edit Pencil */}
            <div className="mt-4 flex max-w-[95%] items-center justify-center gap-1">
              <span className="truncate text-[17px] font-semibold tracking-tight text-foreground md:text-[24px]">
                {cleanTitle}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigate({ to: "/edit-expense/$id", params: { id: expense.id } });
                }}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-[background-color,color,scale] duration-200 hover:bg-secondary hover:text-foreground active:scale-90"
                aria-label={t("Edit title")}
              >
                <Pencil className="size-3.5" />
              </button>
            </div>

            {/* Timestamp */}
            <p className="text-[13px] text-muted-foreground md:text-[17px]">
              {dateTimeStr}
            </p>

            {/* Category Pill */}
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-secondary/70 px-3 py-1 text-[13px] font-medium text-foreground dark:bg-white/5">
              <Icon className="size-3.5" />
              <span>{expense.category ? tCategory(expense.category) : t(visual.label)}</span>
            </div>
          </div>

          {/* Bottom wave artwork */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 leading-none">
            <svg
              viewBox="0 0 500 65"
              preserveAspectRatio="none"
              className="block h-10 w-full text-foreground/[0.03]"
            >
              <path
                d="M0,0 C160,55 340,-15 500,40 L500,65 L0,65 Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>

        {/* ---------- DETAILS: inset-grouped list ---------- */}
        <div className="stagger group-list text-[15px] md:rounded-[28px] md:text-[17px] md:col-start-2 md:row-span-3 md:row-start-1 md:self-start">
          {/* Row 1: Date & Time */}
          <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
            <div className="flex items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                <Calendar className="size-4" />
              </div>
              <span className="text-foreground">{t("Date & Time")}</span>
            </div>
            <span className="text-right text-muted-foreground">{dateTimeStr}</span>
          </div>

          {/* Chosen budget month ("Which month's budget should this expense use?") */}
          {expense.budgetMonth && (
            <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
              <div className="flex items-center gap-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                  <Calendar className="size-4" />
                </div>
                <span className="text-foreground">{t("Budget month")}</span>
              </div>
              <span className="text-right text-muted-foreground">{monthLabel(expense.budgetMonth)}</span>
            </div>
          )}

          {/* Row 2: Category */}
          <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
            <div className="flex items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                <LayoutGrid className="size-4" />
              </div>
              <span className="text-foreground">{t("Category")}</span>
            </div>
            <div
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium"
              style={{ backgroundColor: `color-mix(in oklab, ${meta.color} 12%, transparent)`, color: meta.color }}
            >
              <Icon className="size-3.5" />
              <span>{expense.category ? tCategory(expense.category) : t(visual.label)}</span>
              <ChevronRight className="size-3 opacity-60" />
            </div>
          </div>

          {/* Row 3: Payment Method */}
          <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
            <div className="flex items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                <CreditCard className="size-4" />
              </div>
              <span className="text-foreground">{t("Payment Method")}</span>
            </div>
            {(() => {
              const pm = getPaymentMethodDetails(expense.paymentMethod);
              return (
                <div className="flex items-center justify-end">
                  {pm.icon ? (
                    <div
                      className="grid size-9 place-items-center overflow-hidden rounded-lg bg-white p-1 ring-1 ring-border"
                      title={t(pm.label)}
                      aria-label={t(pm.label)}
                    >
                      <img
                        src={pm.icon}
                        alt={t(pm.label)}
                        className="size-full object-contain"
                      />
                    </div>
                  ) : (
                    <div
                      className="grid size-9 place-items-center rounded-lg bg-secondary text-foreground/70"
                      title={t(pm.label)}
                      aria-label={t(pm.label)}
                    >
                      <CreditCard className="size-[18px]" />
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Row 4: Transaction Type */}
          <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
            <div className="flex items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                {isIncome ? (
                  <ArrowDownLeft className="size-4" />
                ) : (
                  <ArrowUpRight className="size-4" />
                )}
              </div>
              <span className="text-foreground">{t("Transaction Type")}</span>
            </div>
            <span className={`font-medium ${isIncome ? "text-primary" : "text-destructive"}`}>
              {isIncome ? t("Income") : t("Expense")}
            </span>
          </div>

          {/* Row 5: Notes */}
          <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
            <div className="flex shrink-0 items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                <FileText className="size-4" />
              </div>
              <span className="text-foreground">{t("Notes")}</span>
            </div>
            {expense.description && expense.description.trim() ? (
              <span className="text-muted-foreground max-w-[60%] truncate text-right">
                {expense.description.trim()}
              </span>
            ) : (
              <span className="text-muted-foreground/70 text-[13px]">
                {t("No notes added")}
              </span>
            )}
          </div>

          {/* Row 6: Attachment (Only visible if user attached an image) */}
          {expense.imageUrl && (
            <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 md:min-h-[68px] md:px-6">
              <div className="flex items-center gap-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                  <ImageIcon className="size-4" />
                </div>
                <span className="text-foreground">{t("Attachment")}</span>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => setShowFullImage(true)}
                className="group relative cursor-pointer rounded-lg transition-[scale] duration-200 active:scale-95"
                title={t("View full attachment")}
              >
                <img
                  src={optimizedImage(expense.imageUrl, 200)}
                  alt={t("Receipt thumbnail")}
                  className="h-10 w-14 rounded-lg object-cover ring-1 ring-border transition-[box-shadow] duration-200 group-hover:ring-2 group-hover:ring-primary/40"
                />
              </div>
            </div>
          )}
        </div>

        {/* ---------- ACTIONS: Share Receipt | Edit | Delete ---------- */}
        <div className="stagger grid grid-cols-2 gap-2.5 md:col-start-1 md:row-start-2">
          {/* 2. Share Receipt (primary) */}
          <button
            type="button"
            disabled={isSharingReceipt}
            onClick={handleShareReceipt}
            className="btn-pill btn-primary col-span-2 h-12 w-full cursor-pointer font-semibold disabled:opacity-60 md:h-14 md:text-[17px]"
          >
            <span className="grid place-items-center">
              {isSharingReceipt ? (
                <Loader2 className="size-[18px] animate-spin" />
              ) : (
                <Share2 className="size-[18px]" />
              )}
            </span>
            <span className="whitespace-nowrap">
              {t("Share Receipt")}
            </span>
          </button>

          {/* 1. Edit */}
          <button
            type="button"
            onClick={() => {
              navigate({ to: "/edit-expense/$id", params: { id: expense.id } });
            }}
            className="btn-pill btn-secondary h-12 w-full cursor-pointer md:h-14 md:text-[17px]"
          >
            <span className="grid place-items-center">
              <Pencil className="size-[17px]" />
            </span>
            <span>
              {t("Edit")}
            </span>
          </button>

          {/* 3. Delete */}
          <button
            type="button"
            onClick={() => setIsDeleting(true)}
            className="btn-pill btn-secondary h-12 w-full cursor-pointer md:h-14 md:text-[17px] !text-destructive"
          >
            <span className="grid place-items-center">
              <Trash2 className="size-[17px]" />
            </span>
            <span>
              {t("Delete")}
            </span>
          </button>
        </div>

        {/* ---------- CONTACT DREAM POCKET SUPPORT ---------- */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setShowSupportModal(true)}
          className="group flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-[1.25rem] bg-card px-4 py-3 transition-[background-color,scale] duration-200 hover:bg-card/80 active:scale-[0.99] md:col-start-1 md:row-start-3 md:self-start md:min-h-[72px] md:rounded-[28px] md:px-6"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <MessageCircleQuestion className="size-5" />
            </span>
            <span className="text-[15px] font-medium tracking-tight text-foreground">
              {t("Contact Dream Pocket Support")}
            </span>
          </div>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground/70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5" />
        </div>
      </div>

      {/* ========================================================================= */}
      {/* DELETE CONFIRMATION POPUP DIALOG                                          */}
      {/* ========================================================================= */}
      <AlertDialog open={isDeleting} onOpenChange={setIsDeleting}>
        <AlertDialogContent className="rounded-[1.75rem] border-0">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[19px] font-semibold tracking-tight">{t("Delete this transaction?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("This will permanently remove \"{title}\" (₹{amount}). This action cannot be undone.", { title: cleanTitle, amount: Math.abs(expense.amount) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full border-0 bg-secondary shadow-none hover:bg-secondary/80">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate()}
              className="h-11 rounded-full bg-destructive text-white shadow-none hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                t("Delete")
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================================= */}
      {/* FULL RECEIPT IMAGE PREVIEW DIALOG WITH DOWNLOAD OPTION                    */}
      {/* ========================================================================= */}
      {expense.imageUrl && (
        <Dialog open={showFullImage} onOpenChange={setShowFullImage}>
          <DialogContent className="max-w-md rounded-[1.75rem] border-0 p-4 bg-background">
            <DialogHeader className="flex flex-row items-center justify-between gap-3 pr-6 text-left">
              <div className="min-w-0">
                <DialogTitle className="text-[17px] font-semibold tracking-tight">{t("Attached Receipt")}</DialogTitle>
                <DialogDescription className="truncate text-[13px]">
                  {cleanTitle} · {dateTimeStr}
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const response = await fetch(expense.imageUrl!, { mode: "cors" });
                    const blob = await response.blob();
                    const mime = blob.type || "image/jpeg";
                    const ext = mime.includes("png") ? "png" : "jpg";
                    const file = new File([blob], `Receipt_${cleanTitle.replace(/\s+/g, "_")}.${ext}`, { type: mime });
                    downloadReceiptFile(file);
                    toast.success(t("Receipt image downloaded!"));
                  } catch (e) {
                    const a = document.createElement("a");
                    a.href = expense.imageUrl!;
                    a.download = `Receipt_${cleanTitle}.jpg`;
                    a.target = "_blank";
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    toast.success(t("Downloading receipt image..."));
                  }
                }}
                className="btn-pill btn-primary !h-9 shrink-0 cursor-pointer !px-4 text-[13px]"
                title={t("Download Image")}
              >
                <Download className="size-3.5" />
                <span>{t("Download")}</span>
              </button>
            </DialogHeader>
            <div className="fade-in mt-2 flex max-h-[70vh] items-center justify-center overflow-hidden rounded-2xl bg-card">
              <img
                src={expense.imageUrl}
                alt={t("Full receipt")}
                className="w-full h-auto object-contain max-h-[65vh]"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================================================= */}
      {/* CONTACT DREAM POCKET SUPPORT DIALOG                                       */}
      {/* ========================================================================= */}
      <Dialog open={showSupportModal} onOpenChange={setShowSupportModal}>
        <DialogContent className="max-w-md rounded-[1.75rem] border-0 p-6 bg-background">
          <DialogHeader className="text-left">
            <div className="pop-in mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <MessageCircleQuestion className="size-6" />
            </div>
            <DialogTitle className="text-[20px] font-semibold tracking-tight">{t("Dream Pocket Support")}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground mt-0.5">
              {tRich("Need help with this transaction? Reference ID: <id>{ref}</id>", { id: (c) => <span className="num font-medium text-foreground">{c}</span> }, { ref: `DP-${(expense.id || "0000").slice(0, 10).toUpperCase()}` })}
            </DialogDescription>
          </DialogHeader>

          <div className="stagger group-list mt-3">
            {/* Email Support */}
            <a
              href={`mailto:support@dreampocket.app?subject=Support%20Request%20for%20Transaction%20DP-${(expense.id || "").slice(0, 10).toUpperCase()}&body=Hello%20Dream%20Pocket%20Support,%0A%0AI%20need%20assistance%20with%20my%20transaction:%0ATitle:%20${encodeURIComponent(cleanTitle)}%0AAmount:%20%E2%82%B9${Math.abs(expense.amount)}%0ADate:%20${encodeURIComponent(dateTimeStr)}%0A%0APlease%20help.`}
              className="group flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 transition-[background-color] duration-200 hover:bg-muted"
            >
              <div className="flex items-center gap-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                  <Mail className="size-4" />
                </div>
                <div className="text-left">
                  <div className="text-[15px] font-medium text-foreground">{t("Email Support")}</div>
                  <div className="text-[13px] text-muted-foreground">support@dreampocket.app</div>
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground/70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5" />
            </a>

            {/* Copy Reference ID */}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(`DP-${(expense.id || "").slice(0, 10).toUpperCase()}`);
                toast.success(t("Transaction ID copied!"));
              }}
              className="group flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-[background-color] duration-200 hover:bg-muted"
            >
              <div className="flex items-center gap-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-foreground/70">
                  <Copy className="size-4" />
                </div>
                <div className="text-left">
                  <div className="text-[15px] font-medium text-foreground">{t("Copy Transaction ID")}</div>
                  <div className="num text-[13px] text-muted-foreground">DP-{(expense.id || "0000").slice(0, 10).toUpperCase()}</div>
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground/70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5" />
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
