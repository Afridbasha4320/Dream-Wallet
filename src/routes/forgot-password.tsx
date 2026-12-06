import { Link, createFileRoute } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { useState } from "react";

import { AuthLayout, Field, inputClass, primaryButtonClass } from "@/components/AuthLayout";
import { friendlyAuthError, useAuth } from "@/lib/auth";
import { t, tRich } from "@/lib/i18n";

export const Route = createFileRoute("/forgot-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: t("Reset password — Dream Pocket") },
      {
        name: "description",
        content: "Send yourself a password reset link for your Dream Pocket account.",
      },
      { property: "og:title", content: t("Reset password — Dream Pocket") },
      { property: "og:description", content: "Get back into your Dream Pocket expense dashboard." },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const { sendReset } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError(t("Enter a valid email address."));
      return;
    }
    setBusy(true);
    try {
      await sendReset(email.trim());
      setSent(true);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={t("Forgot password")}
      subtitle={t("We'll email you a reset link")}
      footer={
        <Link to="/login" className="inline-flex min-h-11 items-center px-1 font-medium text-primary underline-offset-4 transition-colors duration-200 hover:underline">
          {t("Back to login")}
        </Link>
      }
    >
      {sent ? (
        <div className="stagger flex flex-col items-center gap-4 py-4 text-center">
          <MailCheck className="pop-in box-content size-8 rounded-full bg-primary/10 p-4 text-primary" />
          <p className="max-w-xs text-[15px] leading-relaxed text-muted-foreground">
            {tRich("A reset link is on its way to <b>{email}</b>. Check your inbox and spam folder.", {
              b: (c) => <span className="font-medium text-foreground">{c}</span>,
            }, { email })}
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="stagger space-y-4">
          <Field label={t("Email")}>
            <input
              type="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={inputClass}
            />
          </Field>
          {error && (
            <p className="slide-down rounded-xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            {busy ? t("Sending…") : t("Send reset link")}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
