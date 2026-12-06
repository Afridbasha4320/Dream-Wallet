import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDisplayDate, formatINR, categoryMeta } from "@/lib/expense-utils";
import { Download, Loader2, Luggage, Pencil, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import type { FamilyExpense } from "@/lib/expense-utils";
import { markFamilyExpenseTravel, removeFamilyExpense } from "@/lib/data";
import { t, tCategory } from "@/lib/i18n";
import { EditFamilyExpenseDialog } from "@/components/EditFamilyExpenseDialog";

interface FamilyExpenseDetailsDialogProps {
  expense: FamilyExpense;
  username: string;
  children: React.ReactNode;
  /** Group whose expense this is (needed to edit or delete it). */
  familyId?: string;
  /** The viewer added it: Edit is offered (rules allow only the person who added it). */
  canEdit?: boolean;
  /** The viewer added it or owns the group: Delete is offered. */
  canDelete?: boolean;
  /** Already paid in Travel Tracker: kept as it is, so the payment record stays right. */
  locked?: boolean;
  /** Travel Tracker: message when an edited date falls in a paid week. */
  editGuard?: (date: string) => string | null;
  /** Travel Tracker is on and this own expense has no travel mark: offer "Count in travel total". */
  canMarkTravel?: boolean;
}

const LONG_PRESS_MS = 500;

/**
 * Tap a bubble: details. Long press (phone) or right-click (computer): a small menu with Edit
 * and Delete, WhatsApp style. Everyone in the group sees the change at once (live listener).
 */
export function FamilyExpenseDetailsDialog({ expense, username, children, familyId, canEdit, canDelete, locked, editGuard, canMarkTravel }: FamilyExpenseDetailsDialogProps) {
  const meta = categoryMeta(expense.category);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pressed = useRef(false); // the long press fired: the click that follows must not open details

  const editable = Boolean(canEdit && familyId);
  const deletable = Boolean(canDelete && familyId);
  const hasActions = editable || deletable;
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const lockedNote = () => toast(t("This expense is already paid in Travel Tracker, so it can't be changed or deleted."));
  const longPress = () => {
    pressed.current = true;
    clear();
    if (locked) return lockedNote();
    navigator.vibrate?.(12);
    setMenu(true);
  };
  const startEdit = () => {
    setMenu(false);
    setOpen(false);
    if (locked) return lockedNote();
    setEditing(true);
  };
  const countTravel = async () => {
    setMenu(false);
    if (!familyId) return;
    try {
      await markFamilyExpenseTravel(familyId, expense.id);
      qc.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
      toast.success(t("Added to the travel total"));
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    }
  };
  const startDelete = () => {
    setMenu(false);
    setOpen(false);
    if (locked) return lockedNote();
    setAskDelete(true);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    pressed.current = false;
    if (!hasActions || (e.pointerType === "mouse" && e.button !== 0)) return;
    start.current = { x: e.clientX, y: e.clientY };
    clear();
    timer.current = window.setTimeout(longPress, LONG_PRESS_MS);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!timer.current || !start.current) return;
    if (Math.abs(e.clientX - start.current.x) > 10 || Math.abs(e.clientY - start.current.y) > 10) clear(); // scrolling
  };
  const onClick = () => {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    setOpen(true);
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (!hasActions) return;
    e.preventDefault(); // phones fire this on long press too; the timer already handled it
    if (!pressed.current) longPress();
  };

  const remove = async () => {
    if (!familyId) return;
    setDeleting(true);
    try {
      await removeFamilyExpense(familyId, expense.id);
      qc.invalidateQueries({ queryKey: ["familyExpenses", familyId] }); // member page and reports refresh too
      setAskDelete(false);
      toast.success(t("Expense deleted"));
    } catch {
      toast.error(t("Couldn't delete this expense. Check your internet and try again."));
    } finally {
      setDeleting(false);
    }
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (expense.imageUrl) {
      window.open(expense.imageUrl, "_blank");
    }
  };

  return (
    <>
    <div
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setOpen(true);
        }
        if (hasActions && (e.key === "Delete" || e.key === "Backspace" || e.key === "ContextMenu")) {
          e.preventDefault();
          longPress();
        }
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={clear}
      onPointerCancel={clear}
      onPointerLeave={clear}
      onContextMenu={onContextMenu}
      style={{ WebkitTouchCallout: "none" }}
      className="group cursor-pointer select-none rounded-xl transition-colors duration-200 hover:bg-secondary/60 active:bg-secondary"
    >
      {children}
    </div>
    {/* Long-press menu: a bottom sheet on phones, a small card on computers */}
    <Dialog open={menu} onOpenChange={setMenu}>
      <DialogContent className="gap-0 overflow-hidden rounded-[24px] border-0 p-0 sm:max-w-[360px] max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(env(safe-area-inset-bottom),0.75rem)] [&>button:last-child]:hidden">
        <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="px-5 pt-4 pb-3 text-center sm:text-center">
          <DialogTitle className="truncate text-[15px] font-semibold">{formatINR(expense.amount)} · {expense.title}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{username} · {formatDisplayDate(expense.date)}</DialogDescription>
        </DialogHeader>
        <div className="border-t border-border/60">
          {editable && (
            <button
              type="button"
              onClick={startEdit}
              className="flex h-14 w-full items-center gap-3.5 px-5 text-left text-[16px] font-medium text-foreground transition-colors hover:bg-secondary/60 active:bg-secondary"
            >
              <Pencil className="size-5 text-muted-foreground" /> {t("Edit")}
            </button>
          )}
          {editable && canMarkTravel && (
            <button
              type="button"
              onClick={() => void countTravel()}
              className="flex h-14 w-full items-center gap-3.5 border-t border-border/60 px-5 text-left text-[16px] font-medium text-foreground transition-colors first:border-t-0 hover:bg-secondary/60 active:bg-secondary"
            >
              <Luggage className="size-5 text-muted-foreground" /> {t("Count in travel total")}
            </button>
          )}
          {deletable && (
            <button
              type="button"
              onClick={startDelete}
              className="flex h-14 w-full items-center gap-3.5 border-t border-border/60 px-5 text-left text-[16px] font-medium text-destructive transition-colors first:border-t-0 hover:bg-destructive/5 active:bg-destructive/10"
            >
              <Trash2 className="size-5" /> {t("Delete")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenu(false)}
            className="flex h-14 w-full items-center justify-center border-t border-border/60 text-[16px] text-muted-foreground transition-colors hover:bg-secondary/60 active:bg-secondary"
          >
            {t("Cancel")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
    {editable && familyId && (
      <EditFamilyExpenseDialog familyId={familyId} expense={expense} open={editing} onOpenChange={setEditing} guard={editGuard} />
    )}
    <AlertDialog open={askDelete} onOpenChange={(v) => !deleting && setAskDelete(v)}>
      <AlertDialogContent className="rounded-[24px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete this expense?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("{amount} · {title} will be removed for everyone in the group. This can't be undone.", { amount: formatINR(expense.amount), title: expense.title })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("Cancel")}</AlertDialogCancel>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={deleting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-white transition-opacity disabled:opacity-70"
          >
            {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {deleting ? t("Deleting…") : t("Delete")}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Dialog open={open} onOpenChange={setOpen}>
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
          {hasActions && !locked && (
            <div className="flex gap-3">
              {editable && (
                <button
                  type="button"
                  onClick={startEdit}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-secondary text-[15px] font-medium text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-[0.98] dark:bg-white/10"
                >
                  <Pencil className="size-4" /> {t("Edit")}
                </button>
              )}
              {deletable && (
                <button
                  type="button"
                  onClick={startDelete}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-destructive/10 text-[15px] font-medium text-destructive transition-[background-color,scale] duration-200 hover:bg-destructive/15 active:scale-[0.98]"
                >
                  <Trash2 className="size-4" /> {t("Delete")}
                </button>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
