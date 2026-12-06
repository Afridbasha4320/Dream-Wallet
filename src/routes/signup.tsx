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

export const Route = createFileRoute("/signup")({
  ssr: false,
  head: () => ({
    meta: [
      { title: t("Create account — DreamPocket") },
      {
        name: "description",
        content: "Create a free DreamPocket account to track household spending and budgets.",
      },
      { property: "og:title", content: t("Create account — DreamPocket") },
      {
        property: "og:description",
        content: "Start tracking household spending and monthly budgets today.",
      },
    ],
  }),
  component: SignupPage,
});

type Errors = Partial<Record<"username" | "email" | "password" | "confirm", string>>;

function SignupPage() {
  const { signUpWithEmail, loginWithGoogle, loginWithApple, user, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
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

  function update(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function validate() {
    const next: Errors = {};
    if (!form.username.trim()) next.username = t("Username is required.");
    else if (form.username.trim().length < 3) next.username = t("Use at least 3 characters.");
    if (!form.email.trim()) next.email = t("Email is required.");
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()))
      next.email = t("Enter a valid email address.");
    if (!form.password) next.password = t("Password is required.");
    else if (form.password.length < 6) next.password = t("Use at least 6 characters.");
    if (form.confirm !== form.password) next.confirm = t("Passwords do not match.");
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const newUser = await signUpWithEmail(form.username.trim(), form.email.trim(), form.password);
      if (isUserEmailVerificationRequired(newUser)) {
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
      title={t("Create your account")}
      subtitle={t("Track every rupee your home spends")}
      footer={
        <>
          {t("Already have an account?")}{" "}
          <Link to="/login" className="inline-flex min-h-11 items-center px-1 font-medium text-primary underline-offset-4 transition-colors duration-200 hover:underline">
            {t("Log in")}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="stagger space-y-4">
        <Field label={t("Username")} error={errors.username || null}>
          <input
            value={form.username}
            onChange={(e) => update("username", e.target.value)}
            placeholder="Satya"
            autoComplete="name"
            className={inputClass}
          />
        </Field>
        <Field label={t("Email")} error={errors.email || null}>
          <input
            type="email"
            inputMode="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className={inputClass}
          />
        </Field>
        <Field label={t("Password")} error={errors.password || null}>
          <input
            type="password"
            value={form.password}
            onChange={(e) => update("password", e.target.value)}
            placeholder={t("At least 6 characters")}
            autoComplete="new-password"
            className={inputClass}
          />
        </Field>
        <Field label={t("Confirm password")} error={errors.confirm || null}>
          <input
            type="password"
            value={form.confirm}
            onChange={(e) => update("confirm", e.target.value)}
            placeholder={t("Re-enter password")}
            autoComplete="new-password"
            className={inputClass}
          />
        </Field>

        {error && (
          <p className="slide-down rounded-xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">{error}</p>
        )}

        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? t("Creating account…") : t("Create account")}
        </button>
      </form>

      <div className="fade-in my-6 flex items-center gap-3 text-[12px] font-medium tracking-[0.08em] text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> {t("OR")} <span className="h-px flex-1 bg-border" />
      </div>

      <div className="stagger space-y-3">
        <GoogleButton onClick={google} loading={busy} label={t("Sign up with Google")} />
        <AppleButton onClick={apple} loading={busy} label={t("Sign up with Apple")} />
      </div>
    </AuthLayout>
  );
}
