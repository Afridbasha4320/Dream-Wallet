import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { removeExpense } from "@/lib/data";
import { formatDisplayDate, formatINR, type Expense } from "@/lib/expense-utils";
import { t } from "@/lib/i18n";

const LONG_PRESS_MS = 500;

/**
 * One personal expense row (History, Budget). Tap: opens the expense. Long press (phone) or
 * right-click (computer): a small menu with Edit and Delete, the same as group expenses.
 */
export function ExpenseRowActions({
  expense,
  title,
  className,
  children,
}: {
  expense: Expense;
  /** The row's shown title ("Paid to …"), used in the menu and the delete question. */
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [menu, setMenu] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pressed = useRef(false); // the long press fired: the click that follows must not open the expense

  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const longPress = () => {
    pressed.current = true;
    clear();
    navigator.vibrate?.(12);
    setMenu(true);
  };
  const open = () => {
    sessionStorage.setItem("expense_" + expense.id, JSON.stringify(expense));
    navigate({ to: "/expense/$id", params: { id: expense.id } });
  };
  const edit = () => {
    setMenu(false);
    navigate({ to: "/edit-expense/$id", params: { id: expense.id } });
  };
  const remove = async () => {
    setDeleting(true);
    try {
      await removeExpense(expense.id);
      sessionStorage.removeItem("expense_" + expense.id);
      await qc.invalidateQueries({ queryKey: ["expenses"] }); // History, Home, Budget and Reports
      setAskDelete(false);
      toast.success(t("Expense deleted"));
    } catch {
      toast.error(t("Couldn't delete this expense. Check your internet and try again."));
    } finally {
      setDeleting(false);
    }
  };

  const amount = formatINR(Math.abs(expense.amount));
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        onClick={() => {
          if (pressed.current) {
            pressed.current = false;
            return;
          }
          open();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
          if (e.key === "Delete" || e.key === "Backspace" || e.key === "ContextMenu") {
            e.preventDefault();
            longPress();
          }
        }}
        onPointerDown={(e) => {
          pressed.current = false;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          start.current = { x: e.clientX, y: e.clientY };
          clear();
          timer.current = window.setTimeout(longPress, LONG_PRESS_MS);
        }}
        onPointerMove={(e) => {
          if (!timer.current || !start.current) return;
          if (Math.abs(e.clientX - start.current.x) > 10 || Math.abs(e.clientY - start.current.y) > 10) clear(); // scrolling
        }}
        onPointerUp={clear}
        onPointerCancel={clear}
        onPointerLeave={clear}
        onContextMenu={(e) => {
          e.preventDefault(); // phones fire this on long press too; the timer already handled it
          if (!pressed.current) longPress();
        }}
        style={{ WebkitTouchCallout: "none" }}
        className={`select-none ${className ?? ""}`}
      >
        {children}
      </div>

      {/* Long-press menu: a bottom sheet on phones, a small card on computers */}
      <Dialog open={menu} onOpenChange={setMenu}>
        <DialogContent className="gap-0 overflow-hidden rounded-[24px] border-0 p-0 sm:max-w-[360px] max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(env(safe-area-inset-bottom),0.75rem)] [&>button:last-child]:hidden">
          <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
          <DialogHeader className="px-5 pt-4 pb-3 text-center sm:text-center">
            <DialogTitle className="truncate text-[15px] font-semibold">
              {amount} · {title}
            </DialogTitle>
            <DialogDescription className="text-[12.5px]">{formatDisplayDate(expense.date)}</DialogDescription>
          </DialogHeader>
          <div className="border-t border-border/60">
            <button
              type="button"
              onClick={edit}
              className="flex h-14 w-full items-center gap-3.5 px-5 text-left text-[16px] font-medium text-foreground transition-colors hover:bg-secondary/60 active:bg-secondary"
            >
              <Pencil className="size-5 text-muted-foreground" /> {t("Edit")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                setAskDelete(true);
              }}
              className="flex h-14 w-full items-center gap-3.5 border-t border-border/60 px-5 text-left text-[16px] font-medium text-destructive transition-colors hover:bg-destructive/5 active:bg-destructive/10"
            >
              <Trash2 className="size-5" /> {t("Delete")}
            </button>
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

      <AlertDialog open={askDelete} onOpenChange={(v) => !deleting && setAskDelete(v)}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete this expense?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("{amount} · {title} will be deleted. This can't be undone.", { amount, title })}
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
    </>
  );
}
