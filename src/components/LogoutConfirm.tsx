import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** "Log out?" confirmation (asked once). Used by Settings → Account and the Profile page. */
export function LogoutConfirm({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await queryClient.cancelQueries();
      await logout();
      // Only after a real sign-out: drop cached money data and any invite code left on this phone.
      queryClient.clear();
      try {
        localStorage.removeItem("dp-join-code");
      } catch {
        /* storage blocked */
      }
      navigate({ to: "/login", replace: true });
    } catch {
      toast.error(t("Could not log out. Try again."));
    } finally {
      setBusy(false);
      onOpenChange(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <AlertDialogContent className="rounded-[24px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Log out?")}</AlertDialogTitle>
          <AlertDialogDescription>{t("You will need to sign in again to see your expenses.")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("Cancel")}</AlertDialogCancel>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-white transition-opacity disabled:opacity-70"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {t("Log out")}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
