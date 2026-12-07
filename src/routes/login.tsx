import { heroCelebrate, isCelebrating } from "@/components/auth/heroEvents";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import {
  AuthLayout,
  EmailButton,
  Field,
  FormError,
  GoogleButton,
  OrDivider,
  PasswordInput,
  PrimaryButton,
  authLinkClass,
  inputClass,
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
  const { loginWithEmail, loginWithGoogle, user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The email + password boxes open from "Continue with Email" (or the Login button). */
  const [emailOpen, setEmailOpen] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && user && !isCelebrating()) {
      if (isUserEmailVerificationRequired(user)) {
        navigate({ to: "/verify-email", replace: true });
      } else {
        navigate({ to: "/", replace: true });
      }
    }
  }, [loading, user, navigate]);

  function openEmail() {
    setEmailOpen(true);
    // Focus after the boxes start to open, so the phone keyboard comes up on the email box.
    setTimeout(() => emailRef.current?.focus({ preventScroll: false }), 60);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!emailOpen) {
      openEmail();
      return;
    }
    if (!email.trim() || !password) {
      setError(t("Please enter your email and password."));
      return;
    }
    setBusy(true);
    try {
      const loggedUser = await loginWithEmail(email.trim(), password);
      await heroCelebrate();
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
      title={t("Welcome Back")}
      emoji="👋"
      subtitle={t("Sign in to continue your money journey")}
      footer={
        <>
          {t("New to Dream Pocket?")}{" "}
          <Link to="/signup" className={authLinkClass}>
            {t("Create an account")}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-3.5">
        <div className="dp-rise" style={{ animationDelay: "260ms" }}>
          <GoogleButton onClick={google} loading={busy} />
        </div>

        {/* "Continue with Email" turns into the email + password boxes */}
        <div className="dp-rise" style={{ animationDelay: "340ms" }}>
          {!emailOpen && <EmailButton onClick={openEmail} />}
          <div className="dp-expand" data-open={emailOpen} aria-hidden={!emailOpen}>
            <div className="space-y-3.5">
              <Field label={t("Email")}>
                <input
                  ref={emailRef}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                  tabIndex={emailOpen ? 0 : -1}
                />
              </Field>
              <Field label={t("Password")}>
                <PasswordInput
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  tabIndex={emailOpen ? 0 : -1}
                />
              </Field>
              <div className="-mt-1 flex justify-end">
                <Link to="/forgot-password" className="-my-1 inline-flex min-h-11 items-center px-1 text-[14px] font-semibold text-primary underline-offset-4 hover:underline" tabIndex={emailOpen ? 0 : -1}>
                  {t("Forgot password?")}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {!emailOpen && (
          <div className="dp-rise" style={{ animationDelay: "420ms" }}>
            <OrDivider />
          </div>
        )}

        {error && <FormError>{error}</FormError>}

        <div className="dp-rise" style={{ animationDelay: "480ms" }}>
          <PrimaryButton busy={busy}>{busy ? t("Logging in…") : t("Login to Dream Pocket")}</PrimaryButton>
        </div>
      </form>
    </AuthLayout>
  );
}
