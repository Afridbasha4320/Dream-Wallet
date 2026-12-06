import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteFamily } from "@/lib/data";
import { t } from "@/lib/i18n";

/** Group info (owner only): "Delete group" row with a confirmation, WhatsApp style. */
export function DeleteFamilyButton({ familyId, familyName }: { familyId: string; familyName: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const remove = async () => {
    setBusy(true);
    try {
      await deleteFamily(familyId);
      setOpen(false);
      queryClient.removeQueries({ queryKey: ["family", familyId] });
      queryClient.removeQueries({ queryKey: ["familyExpenses", familyId] });
      await queryClient.invalidateQueries({ queryKey: ["families"] });
      toast.success(t("Group deleted"));
      void navigate({ to: "/family-budget", replace: true });
    } catch {
      toast.error(t("Couldn't delete the group. Check your internet and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          className="mt-2 flex w-full items-center gap-4 bg-white px-5 py-4 text-left text-destructive transition-colors hover:bg-destructive/[0.04] dark:bg-[#1c1c1e]"
        >
          <Trash2 className="size-5 shrink-0" />
          <span className="text-[15.5px] font-medium">{t("Delete group")}</span>
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-[24px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete {family}?", { family: familyName })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("This deletes the group, its expenses and budgets for everyone. Members get a notification. This can't be undone.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("Cancel")}</AlertDialogCancel>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-white transition-opacity disabled:opacity-70"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {busy ? t("Deleting…") : t("Delete group")}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
