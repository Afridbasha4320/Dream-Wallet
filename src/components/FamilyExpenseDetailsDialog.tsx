import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDisplayDate, formatINR, categoryMeta } from "@/lib/expense-utils";
import { Download, Receipt } from "lucide-react";
import type { FamilyExpense } from "@/lib/expense-utils";
import { t, tCategory } from "@/lib/i18n";

interface FamilyExpenseDetailsDialogProps {
  expense: FamilyExpense;
  username: string;
  children: React.ReactNode;
}

export function FamilyExpenseDetailsDialog({ expense, username, children }: FamilyExpenseDetailsDialogProps) {
  const meta = categoryMeta(expense.category);

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (expense.imageUrl) {
      window.open(expense.imageUrl, "_blank");
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <div className="group cursor-pointer rounded-xl transition-colors duration-200 hover:bg-secondary/60 active:bg-secondary">
          {children}
        </div>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] gap-0 overflow-x-hidden overflow-y-auto rounded-[1.75rem] border-0 bg-background p-0 sm:max-w-[400px] max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none md:max-w-[500px] md:rounded-[28px]">
        {/* Light receipt header — the amount is the hero */}
        <div className="hero-card !rounded-none px-6 pt-6 pb-7 !shadow-none md:px-10 md:pt-10 md:pb-12">
          <div aria-hidden className="mx-auto -mt-2 mb-3 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
          <DialogHeader>
            <DialogTitle className="text-center text-[13px] font-normal tracking-normal text-muted-foreground">{t("Expense Details")}</DialogTitle>
          </DialogHeader>

          <div className="stagger mt-5 flex flex-col items-center text-center">
            <div
              className="grid size-14 place-items-center rounded-2xl"
              style={{ backgroundColor: `color-mix(in oklab, ${meta.color} 14%, transparent)`, color: meta.color }}
            >
              <meta.icon className="size-7" strokeWidth={1.8} />
            </div>
            <h3 className="mt-4 max-w-full truncate text-[17px] font-semibold tracking-tight text-foreground md:text-[21px]">{expense.title}</h3>
            <p className="num mt-1 text-[40px] leading-none font-bold tracking-tight text-foreground md:mt-2 md:text-[56px]">{formatINR(expense.amount)}</p>

            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-secondary/70 px-3 py-1 text-[13px] text-muted-foreground dark:bg-white/5">
              <span>{tCategory(expense.category)}</span>
              <span className="size-1 rounded-full bg-muted-foreground/50" />
              <span>{formatDisplayDate(expense.date)}</span>
            </div>
          </div>
        </div>

        {/* Content Details */}
        <div className="space-y-5 bg-background p-5 sm:p-6 max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:space-y-6 md:p-10">
          <div className="stagger group-list">
            <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3">
              <span className="text-[15px] text-muted-foreground">{t("Added By")}</span>
              <span className="truncate text-[15px] font-medium text-foreground">{username}</span>
            </div>
            {expense.description && (
              <div className="px-4 py-3">
                <span className="mb-1 block text-[13px] text-muted-foreground">{t("Notes")}</span>
                <p className="text-[15px] leading-relaxed text-foreground">{expense.description}</p>
              </div>
            )}
          </div>

          {/* Receipt Section */}
          {expense.imageUrl ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 px-1 text-[13px] text-muted-foreground">
                <Receipt className="size-3.5" /> {t("Attached Receipt")}
              </p>
              <div className="fade-in group relative flex aspect-video items-center justify-center overflow-hidden rounded-[1.25rem] bg-card shadow-[var(--shadow-card)]">
                <img
                  src={expense.imageUrl}
                  alt={t("Receipt")}
                  className="h-full w-full object-contain transition-[scale] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.02]"
                />
                <button
                  onClick={handleDownload}
                  className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full bg-card text-primary shadow-[0_2px_10px_rgb(0_0_0/0.15)] transition-[scale] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-90 dark:bg-secondary"
                  title={t("Download / View Receipt")}
                >
                  <Download className="size-[18px]" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-[1.25rem] bg-secondary/50 py-5 text-center dark:bg-white/5">
              <Receipt className="mb-1.5 size-5 text-muted-foreground" />
              <p className="text-[13px] text-muted-foreground">{t("No receipt attached")}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
