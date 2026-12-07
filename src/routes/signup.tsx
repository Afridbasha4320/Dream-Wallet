import { heroCelebrate, isCelebrating } from "@/components/auth/heroEvents";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import {
  AuthLayout,
  Field,
  FormError,
  GoogleButton,
  OrDivider,
  PasswordInput,
  PrimaryButton,
  authLinkClass,
  inputClass,
} from "@/components/AuthLayout";
import { PasswordSteps } from "@/components/auth/PasswordSteps";
import { checkPassword } from "@/lib/passwordStrength";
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
  const { signUpWithEmail, loginWithGoogle, user, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pw = checkPassword(form.password, form.username, form.email);

  useEffect(() => {
    if (!loading && user && !isCelebrating()) {
      if (isUserEmailVerificationRequired(user)) {
        navigate({ to: "/verify-email", replace: true });
      } else {
        navigate({ to: "/", replace: true });
      }
    }
  }, [loading, user, navigate]);

  function update(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function validate() {
    const next: Errors = {};
    if (!form.username.trim()) next.username = t("Username is required.");
    else if (form.username.trim().length < 3) next.username = t("Use at least 3 characters.");
    if (!form.email.trim()) next.email = t("Email is required.");
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()))
      next.email = t("Enter a valid email address.");
    if (!form.password) next.password = t("Password is required.");
    else if (!pw.ok) next.password = t("Make your password stronger: complete all 4 steps.");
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
      await heroCelebrate();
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
      await heroCelebrate();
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
      emoji="✨"
      subtitle={t("Start your money journey in a minute")}
      footer={
        <>
          {t("Already have an account?")}{" "}
          <Link to="/login" className={authLinkClass}>
            {t("Log in")}
          </Link>
        </>
      }
    >
      <div className="dp-rise" style={{ animationDelay: "260ms" }}>
        <GoogleButton onClick={google} loading={busy} label={t("Sign up with Google")} />
      </div>
      <div className="dp-rise my-3.5" style={{ animationDelay: "320ms" }}>
        <OrDivider />
      </div>

      <form onSubmit={submit} noValidate className="space-y-3.5">
        <div className="dp-rise" style={{ animationDelay: "380ms" }}>
          <Field label={t("Username")} error={errors.username || null}>
            <input
              value={form.username}
              onChange={(e) => update("username", e.target.value)}
              placeholder="Satya"
              autoComplete="name"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="dp-rise" style={{ animationDelay: "430ms" }}>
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
        </div>
        <div className="dp-rise" style={{ animationDelay: "480ms" }}>
          <Field label={t("Password")} error={errors.password || null}>
            <PasswordInput
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              placeholder={t("Create a strong password")}
              autoComplete="new-password"
              aria-describedby="pw-steps"
            />
          </Field>
          {form.password && <PasswordSteps id="pw-steps" check={pw} />}
        </div>
        <div className="dp-rise" style={{ animationDelay: "530ms" }}>
          <Field label={t("Confirm password")} error={errors.confirm || null}>
            <PasswordInput
              value={form.confirm}
              onChange={(e) => update("confirm", e.target.value)}
              placeholder={t("Re-enter password")}
              autoComplete="new-password"
            />
          </Field>
        </div>

        {error && <FormError>{error}</FormError>}

        <div className="dp-rise pt-1" style={{ animationDelay: "580ms" }}>
          <PrimaryButton busy={busy}>{busy ? t("Creating account…") : t("Create account")}</PrimaryButton>
        </div>
      </form>
    </AuthLayout>
  );
}
