import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import {
  AuthLayout,
  Field,
  GoogleButton,
  AppleButton,
  inputClass,
  primaryButtonClass,
} from "@/components/AuthLayout";
import { friendlyAuthError, isUserEmailVerificationRequired, useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({
    meta: [
      { title: t("Log in — DreamPocket") },
      {
        name: "description",
        content: "Log in to DreamPocket to track your home expenses and monthly budgets.",
      },
      { property: "og:title", content: t("Log in — DreamPocket") },
      {
        property: "og:description",
        content: "Track home expenses and monthly budgets in one clean dashboard.",
      },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { loginWithEmail, loginWithGoogle, loginWithApple, user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      if (isUserEmailVerificationRequired(user)) {
        navigate({ to: "/verify-email", replace: true });
      } else {
        navigate({ to: "/", replace: true });
      }
    }
  }, [loading, user, navigate]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError(t("Please enter your email and password."));
      return;
    }
    setBusy(true);
    try {
      const loggedUser = await loginWithEmail(email.trim(), password);
      if (isUserEmailVerificationRequired(loggedUser)) {
        navigate({ to: "/verify-email", replace: true });
      } else {
        navigate({ to: "/", replace: true });
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle();
      navigate({ to: "/", replace: true });
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function apple() {
    setError(null);
    setBusy(true);
    try {
      await loginWithApple();
      navigate({ to: "/", replace: true });
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={t("Welcome back")}
      subtitle={t("Log in to manage your home expenses")}
      footer={
        <>
          {t("New here?")}{" "}
          <Link to="/signup" className="inline-flex min-h-11 items-center px-1 font-medium text-primary underline-offset-4 transition-colors duration-200 hover:underline">
            {t("Create an account")}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="stagger space-y-4">
        <Field label={t("Email")}>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>
        <Field label={t("Password")}>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className={inputClass}
          />
        </Field>

        <div className="flex justify-end">
          <Link to="/forgot-password" className="-my-2 -mr-1 inline-flex min-h-11 items-center px-1 text-[14px] text-primary underline-offset-4 transition-colors duration-200 hover:underline">
            {t("Forgot password?")}
          </Link>
        </div>

        {error && (
          <p className="slide-down rounded-xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">{error}</p>
        )}

        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? t("Logging in…") : t("Log in")}
        </button>
      </form>

      <div className="fade-in my-6 flex items-center gap-3 text-[12px] font-medium tracking-[0.08em] text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> {t("OR")} <span className="h-px flex-1 bg-border" />
      </div>

      <div className="stagger space-y-3">
        <GoogleButton onClick={google} loading={busy} />
        <AppleButton onClick={apple} loading={busy} />
      </div>
    </AuthLayout>
  );
}
