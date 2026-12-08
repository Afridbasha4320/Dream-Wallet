import { useState } from "react";
import { LogOut, Trash2, Mail, Key, UserCircle, ChevronRight, Shield } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { LogoutConfirm } from "@/components/LogoutConfirm";
import { toast } from "sonner";
import { signOut } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase";
import { deleteMyAccount } from "@/lib/data";

export function AccountSettings() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const provider = profile?.provider || "email";
  const isGoogle = provider === "google.com" || provider === "google";

  const [showLogout, setShowLogout] = useState(false);

  const handleDeleteAccount = async () => {
    if (!user) return;
    setIsDeleting(true);
    try {
      const { authDeleted } = await deleteMyAccount();
      // The server erased the data; if it could not remove the sign-in, remove it here.
      if (!authDeleted) await user.delete().catch(() => undefined);
      // Local copies that belong to this account (AI chat copy, form drafts).
      try {
        for (const k of Object.keys(localStorage)) if (k.includes(user.uid)) localStorage.removeItem(k);
        sessionStorage.clear();
      } catch {
        /* storage blocked */
      }
      await signOut(firebaseAuth()).catch(() => undefined);
      toast.success(t("Your account and data were deleted."));
      navigate({ to: "/login", replace: true });
    } catch (error) {
      console.error("Failed to delete account:", error);
      toast.error(t("Couldn't delete your account. Check your internet and try again."));
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="stagger">
        <SettingsGroup title={t("Login & Account")}>
          <SettingsRow
            icon={Mail}
            iconBg="bg-blue-500"
            title={t("Email")}
            value={<span className="block max-w-[160px] truncate text-[15px] text-muted-foreground sm:max-w-[240px]">{user?.email}</span>}
          />
          <SettingsRow
            icon={UserCircle}
            iconBg="bg-indigo-500"
            title={t("Login Provider")}
            value={<span className="block max-w-[160px] text-right text-[15px] leading-tight sm:max-w-[240px] text-muted-foreground">{isGoogle ? "Google" : t("Email & Password")}</span>}
          />
          <SettingsRow
            icon={Key}
            iconBg="bg-amber-500"
            title={t("Password")}
            value={<span className="block max-w-[160px] text-right text-[15px] leading-tight sm:max-w-[240px] text-primary">{isGoogle ? t("Managed by Google") : t("Change Password")}</span>}
            onClick={isGoogle ? undefined : () => navigate({ to: '/settings', search: { view: 'account', subview: 'change-password' } })}
          />
        </SettingsGroup>

        <SettingsGroup title={t("Account Actions")}>
          <SettingsRow
            icon={LogOut}
            iconBg="bg-transparent !text-red-500"
            title={t("Sign Out")}
            titleClass="text-red-500"
            onClick={() => setShowLogout(true)}
          />
          <SettingsRow
            icon={Trash2}
            iconBg="bg-red-500"
            title={t("Delete Account")}
            onClick={() => setShowDeleteConfirm(true)}
          />
        </SettingsGroup>
      </div>

      <LogoutConfirm open={showLogout} onOpenChange={setShowLogout} />

      <Dialog open={showDeleteConfirm} onOpenChange={(o) => !isDeleting && setShowDeleteConfirm(o)}>
        <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
          <DialogHeader className="items-center text-center sm:items-start sm:text-left">
            <DialogTitle className="flex flex-col items-center gap-3 font-display text-[20px] font-semibold tracking-tight text-foreground sm:flex-row">
              <span className="pop-in grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
                <Shield className="size-6" />
              </span>
              {t("Delete Account?")}
            </DialogTitle>
            <DialogDescription className="pt-2 text-[15px] leading-relaxed text-muted-foreground">
              {t("This permanently deletes your account and everything saved in it: expenses, budgets, income, notifications and Dream AI chats. This cannot be undone.")}
            </DialogDescription>
            <ul className="mt-3 space-y-2 rounded-2xl bg-secondary/70 p-4 text-left text-[14px] leading-snug text-muted-foreground">
              <li className="flex gap-2"><span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-destructive" />{t("Groups you created are deleted for all their members.")}</li>
              <li className="flex gap-2"><span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-destructive" />{t("You leave groups you joined. Expenses you added there stay in that group.")}</li>
            </ul>
          </DialogHeader>
          <DialogFooter className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" className="h-12 w-full rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none hover:bg-secondary/80 hover:text-foreground sm:w-auto sm:px-6" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}>
              {t("Cancel")}
            </Button>
            <Button variant="destructive" className="h-12 w-full rounded-full bg-destructive text-[16px] font-semibold text-white shadow-none transition-[background-color,scale] hover:bg-destructive/90 hover:shadow-none active:scale-[0.98] sm:w-auto sm:px-6" onClick={handleDeleteAccount} disabled={isDeleting}>
              {isDeleting ? t("Deleting...") : t("Delete everything")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
