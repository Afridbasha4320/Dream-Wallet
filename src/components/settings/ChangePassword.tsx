import { useState } from "react";
import { KeyRound, MailCheck } from "lucide-react";
import { useAuth, friendlyAuthError } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t, tRich } from "@/lib/i18n";

/**
 * Settings → Account → Change password: the person types their account email and we send
 * Firebase's password-reset link (`sendPasswordResetEmail`); they set the new password from
 * that email. Works even when they no longer remember the current password.
 */
export function ChangePassword() {
  const { user, sendReset } = useAuth();
  const accountEmail = user?.email ?? "";
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const typed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) return setError(t("Enter a valid email address."));
    if (!accountEmail) return setError(t("You must be logged in to change your password."));
    // Only the signed-in account's own email: this screen changes THIS account's password.
    if (typed.toLowerCase() !== accountEmail.toLowerCase()) {
      return setError(t("That is not the email of this account. Type the email you log in with."));
    }
    setBusy(true);
    try {
      await sendReset(accountEmail);
      setSentTo(accountEmail);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface p-5 sm:p-7">
        <div className="mb-6 flex items-center gap-3.5">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-[#ff9500] text-white">
            <KeyRound className="size-[21px]" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[19px] font-semibold tracking-tight text-foreground">{t("Change Password")}</h2>
            <p className="mt-0.5 text-[14px] text-muted-foreground">{t("We'll email you a secure link to set a new password.")}</p>
          </div>
        </div>

        {sentTo ? (
          <div className="flex flex-col items-center gap-4 py-2 text-center" role="status">
            <MailCheck className="pop-in box-content size-8 rounded-full bg-primary/10 p-4 text-primary" />
            <p className="max-w-sm text-[15px] leading-relaxed text-muted-foreground">
              {tRich("A reset link is on its way to <b>{email}</b>. Open it, set your new password, then log in with it. Check spam if you don't see it.", {
                b: (c) => <span className="font-medium text-foreground">{c}</span>,
              }, { email: sentTo })}
            </p>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => { setSentTo(""); }}
              className="h-11 rounded-full px-5 text-[15px] font-medium text-primary hover:bg-primary/10 hover:text-primary"
            >
              {t("Didn't get it? Send again")}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            {error && <div role="alert" className="slide-down rounded-xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">{error}</div>}
            <div className="space-y-2">
              <label htmlFor="cp-email" className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Your account email")}</label>
              <Input
                id="cp-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[15px]"
                placeholder="you@example.com"
              />
            </div>
            <Button type="submit" className="mt-2 h-12 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98]" disabled={busy}>
              {busy ? t("Sending…") : t("Send reset link")}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
