import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useRef } from "react";
import { Mail, CheckCircle2, RefreshCw, LogOut, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { friendlyAuthError, isUserEmailVerificationRequired, useAuth } from "@/lib/auth";
import { goAfterAuth } from "@/lib/afterAuth";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/verify-email")({
  ssr: false,
  head: () => ({
    meta: [
      { title: t("Verify Your Email — Dream Pocket") },
      {
        name: "description",
        content: "Verify your email address to access Dream Pocket personal finance dashboard.",
      },
    ],
  }),
  component: VerifyEmailPage,
});

const COOLDOWN_KEY = "dp_verify_email_cooldown_until";

function getRemainingCooldown(): number {
  try {
    const raw = sessionStorage.getItem(COOLDOWN_KEY);
    if (!raw) return 0;
    const until = parseInt(raw, 10);
    const diff = Math.ceil((until - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  } catch {
    return 0;
  }
}

function setCooldown(seconds: number) {
  try {
    const until = Date.now() + seconds * 1000;
    sessionStorage.setItem(COOLDOWN_KEY, until.toString());
  } catch {
    // Non-blocking
  }
}

function VerifyEmailPage() {
  const { user, loading, checkVerification, sendVerification, logout } = useAuth();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldownSeconds] = useState<number>(() => getRemainingCooldown());
  const checkingRef = useRef(false);

  // Redirect logic:
  // If no user -> /login
  // If user is already verified or OAuth user -> /
  useEffect(() => {
    if (!loading) {
      if (!user) {
        navigate({ to: "/login", replace: true });
      } else if (!isUserEmailVerificationRequired(user)) {
        goAfterAuth(navigate, false);
      }
    }
  }, [loading, user, navigate]);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      const remaining = getRemainingCooldown();
      setCooldownSeconds(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Handler: check if user verified email
  const handleCheckVerified = useCallback(
    async (isBackgroundCheck = false) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      if (!isBackgroundCheck) setChecking(true);

      try {
        const verified = await checkVerification();
        if (verified) {
          toast.success(t("Email verified successfully! Welcome to Dream Pocket."));
          goAfterAuth(navigate, false);
        } else if (!isBackgroundCheck) {
          toast.error(t("Email not verified yet. Please click the link in your inbox and try again."));
        }
      } catch (err) {
        if (!isBackgroundCheck) {
          toast.error(friendlyAuthError(err));
        }
      } finally {
        checkingRef.current = false;
        if (!isBackgroundCheck) setChecking(false);
      }
    },
    [checkVerification, navigate],
  );

  // Auto-detect verification when user returns to this browser tab from their email client
  useEffect(() => {
    const onFocus = () => {
      if (user && isUserEmailVerificationRequired(user)) {
        handleCheckVerified(true);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, handleCheckVerified]);

  // Handler: resend verification email with 60s cooldown
  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    try {
      await sendVerification();
      setCooldown(60);
      setCooldownSeconds(60);
      toast.success(t("Verification email resent! Please check your inbox and spam folder."));
    } catch (err) {
      toast.error(friendlyAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logout();
      navigate({ to: "/login", replace: true });
    } catch (err) {
      toast.error(friendlyAuthError(err));
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="fade-in flex flex-col items-center gap-4">
          <div className="size-8 rounded-full border-[3px] border-primary border-t-transparent animate-spin" />
          <p className="text-[15px] text-muted-foreground">{t("Checking authentication status...")}</p>
        </div>
      </div>
    );
  }

  const userEmail = user?.email || t("your registered email");

  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 pb-10 md:justify-center md:py-20 pt-[calc(env(safe-area-inset-top)+3rem)] sm:justify-center sm:py-14">
      <div className="stagger w-full max-w-[440px] md:max-w-[560px]">
        {/* Dream Pocket Branding */}
        <div className="mb-8 flex flex-col items-center text-center md:mb-12">
          <div className="group mb-6 grid size-[72px] place-items-center rounded-[20px] bg-card p-3 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_30px_-10px_rgb(0_0_0/0.2)]">
            <img src="/logo.png" alt={t("Dream Pocket Logo")} className="size-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[-8deg]" />
          </div>
          <img src="/logo-text.png" alt="Dream Pocket" className="mb-5 h-[18px] object-contain opacity-90 dark:hidden" />
          <span className="slide-down inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary">
            <ShieldCheck className="size-3.5" />
            {t("Step 2 of 2: Security Verification")}
          </span>
          <h1 className="mt-4 font-display text-[32px] font-semibold leading-[1.1] tracking-tight text-foreground sm:text-[40px] md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">
            {t("Verify Your Email")}
          </h1>
          <p className="mt-2.5 max-w-sm text-[17px] leading-snug text-muted-foreground md:mt-4 md:max-w-[480px] md:text-[21px] md:leading-[1.38]">
            {t("We sent a verification link to your email address. Please click the link to confirm your account and get started.")}
          </p>
        </div>

        {/* Verification Card */}
        <div className="rounded-[28px] bg-card p-6 md:mx-auto md:max-w-[480px] md:rounded-[36px] md:p-12 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] shadow-[0_4px_12px_rgb(0_0_0/0.03),0_12px_40px_6px_rgb(0_0_0/0.06)] sm:p-8 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.06)]">
          {/* Email icon */}
          <div className="mb-5 flex justify-center">
            <div className="relative">
              <div className="grid size-16 place-items-center rounded-[18px] bg-primary/10 text-primary">
                <Mail className="size-8 stroke-[1.8]" />
              </div>
              <div className="pop-in absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground ring-4 ring-card">
                <Sparkles className="size-3.5" />
              </div>
            </div>
          </div>

          {/* Registered email */}
          <div className="mb-6 text-center">
            <div className="pop-in inline-flex max-w-full items-center justify-center break-all rounded-full bg-secondary px-4 py-2 text-[14px] font-medium text-foreground">
              <span className="truncate">{userEmail}</span>
            </div>
          </div>

          {/* Primary Action: I've Verified My Email */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => handleCheckVerified(false)}
              disabled={checking}
              className="group btn-pill btn-primary h-12 w-full cursor-pointer text-[17px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-50"
            >
              {checking ? (
                <>
                  <RefreshCw className="size-4 animate-spin" />
                  <span>{t("Checking status...")}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-[18px]" />
                  <span>{t("I've Verified My Email")}</span>
                </>
              )}
            </button>

            {/* Secondary Action: Resend Verification Email */}
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
              className="group btn-pill btn-secondary h-12 w-full cursor-pointer text-[16px] font-medium outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
            >
              {resending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin text-primary" />
                  <span>{t("Sending email...")}</span>
                </>
              ) : cooldown > 0 ? (
                <span className="num tabular-nums">{t("Resend verification email in {n}s", { n: cooldown })}</span>
              ) : (
                <>
                  <RefreshCw className="size-3.5 text-muted-foreground transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-180" />
                  <span>{t("Resend Verification Email")}</span>
                </>
              )}
            </button>
          </div>

          {/* Helpful Information Box */}
          <div className="mt-6 space-y-1 rounded-2xl bg-secondary/60 p-4 text-[13px] text-muted-foreground dark:bg-white/5">
            <p className="font-medium text-foreground">
              💡 {t("Didn't receive an email?")}
            </p>
            <p className="leading-relaxed">
              {t("Check your Spam, Junk, or Promotions folder. It typically takes less than a minute to arrive.")}
            </p>
          </div>

          {/* Sign Out Option */}
          <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-[14px]">
            <span className="min-w-0 text-muted-foreground">{t("Wrong email address?")}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="group -my-2 -mr-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 font-medium text-destructive transition-[background-color,scale] duration-200 hover:bg-destructive/10 active:scale-95"
            >
              <LogOut className="size-3.5 transition-[translate] duration-200 group-hover:translate-x-0.5" />
              <span>{t("Sign out")}</span>
            </button>
          </div>
        </div>

        {/* Footer Note */}
        <p className="mt-6 text-center text-[13px] text-muted-foreground">
          {t("Dream Pocket keeps your household expenses secure and private.")}
        </p>
      </div>
    </div>
  );
}
