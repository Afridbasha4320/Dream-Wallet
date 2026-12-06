import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { KeyRound, ShieldCheck } from "lucide-react";
import { t } from "@/lib/i18n";

export function ChangePassword() {
  const { user } = useAuth();
  
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess(false);

    if (newPassword !== confirmPassword) {
      return setError(t("New passwords do not match."));
    }
    if (newPassword.length < 6) {
      return setError(t("Password must be at least 6 characters long."));
    }
    if (!user || !user.email) {
      return setError(t("You must be logged in to change your password."));
    }

    setIsLoading(true);
    try {
      // Re-authenticate user
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      
      // Update password
      await updatePassword(user, newPassword);
      
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      console.error(err);
      if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password") {
        setError(t("Current password is incorrect."));
      } else {
        setError(err.message || t("Failed to change password."));
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface p-5 sm:p-7">
        <div className="mb-6 flex items-center gap-3.5">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-[#ff9500] text-white">
            <KeyRound className="size-[21px]" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[19px] font-semibold tracking-tight text-foreground">{t("Change Password")}</h2>
            <p className="mt-0.5 text-[14px] text-muted-foreground">{t("Update your account password securely.")}</p>
          </div>
        </div>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="slide-down rounded-xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">{error}</div>}
          {success && <div className="pop-in flex items-center gap-2 rounded-xl bg-primary/10 px-4 py-3 text-[14px] font-medium text-primary"><ShieldCheck aria-hidden className="size-4 shrink-0" />{t("Password changed successfully!")}</div>}
          
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Current Password")}</label>
            <Input 
              type="password" 
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[15px]"
              placeholder={t("Enter current password")}
              required
            />
          </div>

          <div aria-hidden className="h-px bg-border" />
          
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("New Password")}</label>
            <Input 
              type="password" 
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[15px]"
              placeholder={t("Enter new password")}
              required
            />
          </div>
          
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Confirm New Password")}</label>
            <Input 
              type="password" 
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[15px]"
              placeholder={t("Confirm new password")}
              required
            />
          </div>
          
          <Button type="submit" className="mt-6 h-12 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98]" disabled={isLoading}>
            {isLoading ? t("Updating...") : t("Update Password")}
          </Button>
        </form>
      </div>
    </div>
  );
}
