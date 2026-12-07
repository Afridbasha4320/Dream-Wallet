import { ArrowRight, BarChart3, Eye, EyeOff, Languages, Mail, Target, Users } from "lucide-react";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { languageInfo, t, tk, tRich } from "@/lib/i18n";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LanguageSettings } from "@/components/settings/LanguageSettings";
import { HeroPhoto } from "@/components/auth/HeroPhoto";
import { heroAction } from "@/components/auth/heroEvents";

/*
 * Sign-in screens (login, sign-up, forgot password), after docs/design/login-reference.png:
 * laptop = sunrise photo across the screen, story on the left, glass card on the right;
 * phone = photo hero with the jar on top, white sheet with a soft wave below.
 * Colours and motion live in styles.css ("Auth screens"); `.dp-auth` scopes the violet theme.
 */

/** Language choice before sign-in, for people who don't read English. */
function LanguageButton() {
  const [open, setOpen] = useState(false);
  const lang = languageInfo();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("Language")}
        className="dp-glass-pill press absolute end-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-30 inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[15px] font-medium lg:end-8 lg:top-7"
      >
        <Languages className="size-[17px] text-primary" strokeWidth={2.2} />
        <span lang={lang.code}>{lang.native}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-[1.75rem] border-0 bg-background p-0 pb-4 sm:max-w-md">
          <DialogHeader className="px-5 pt-6 text-start">
            <DialogTitle className="font-display text-[22px] font-semibold tracking-tight">{t("Language")}</DialogTitle>
          </DialogHeader>
          <LanguageSettings />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Logo tile + "Dream Pocket" + tagline. */
function Brand({ size = "md", center = false }: { size?: "sm" | "md"; center?: boolean }) {
  const tile = size === "sm" ? "size-12 rounded-[15px] p-2" : "size-[58px] rounded-[18px] p-2.5";
  return (
    <div className={`flex items-center gap-3 ${center ? "flex-col gap-2 text-center" : ""}`}>
      <span className={`dp-logo-tile grid shrink-0 place-items-center ${tile}`}>
        <img src="/logo.png" alt="" className="size-full object-contain" />
      </span>
      <span className="min-w-0">
        <span className={`block font-[Poppins] font-bold leading-none tracking-[-0.02em] text-[var(--auth-ink)] ${size === "sm" ? "text-[22px]" : "text-[26px]"}`}>
          Dream <span className="text-primary">Pocket</span>
        </span>
        <span className="mt-1 block text-[13px] font-medium text-[var(--auth-muted)]">{t("Your Smart Money Companion")}</span>
      </span>
    </div>
  );
}

const FEATURES = [
  { icon: BarChart3, title: tk("Track Expenses"), text: tk("Know where your money goes") },
  { icon: Users, title: tk("Family Groups"), text: tk("Manage money together") },
  { icon: Target, title: tk("Plan Budgets"), text: tk("Stay in control") },
] as const;

function Story() {
  return (
    <div className="relative z-10 max-w-[520px]">
      <h2 className="dp-rise font-[Poppins] text-[clamp(42px,4.3vw,62px)] font-extrabold italic leading-[1.06] tracking-[-0.025em] text-[var(--auth-ink)]" style={{ animationDelay: "120ms" }}>
        {tRich("Take Control of <b>Your Money</b>", {
          b: (c) => (
            <span className="relative inline-block pb-3">
              <span className="dp-ink-gradient pe-2">{c}</span>
              <svg viewBox="0 0 220 14" preserveAspectRatio="none" className="absolute inset-x-[18%] bottom-0 h-3 w-[60%] overflow-visible" aria-hidden>
                <path className="dp-swoosh" pathLength={1} d="M4 10 C60 2 150 2 216 8" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" />
              </svg>
            </span>
          ),
        })}
      </h2>
      <p className="dp-rise mt-6 max-w-[380px] text-[19px] leading-[1.5] text-[var(--auth-ink)]/80" style={{ animationDelay: "220ms" }}>
        {t("Track expenses, plan budgets, manage together and build better money habits.")}
      </p>
      <ul className="mt-9 space-y-5">
        {FEATURES.map((f, i) => (
          <li key={f.title} className="dp-rise group flex items-center gap-4" style={{ animationDelay: `${340 + i * 90}ms` }}>
            <span className="dp-feature-tile grid size-[52px] shrink-0 place-items-center rounded-[16px] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]">
              <f.icon className="size-6 text-primary" strokeWidth={2.2} />
            </span>
            <span>
              <span className="block text-[17px] font-semibold text-[var(--auth-ink)]">{t(f.title)}</span>
              <span className="block text-[14px] text-[var(--auth-muted)]">{t(f.text)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Keeps the emoji on the same line as the title's last word. */
function TitleWithEmoji({ title, emoji }: { title: string; emoji: string }) {
  const cut = title.lastIndexOf(" ") + 1;
  return (
    <>
      {title.slice(0, cut)}
      <span className="whitespace-nowrap">
        {title.slice(cut)}
        <span aria-hidden className="dp-wave ms-2 inline-block">
          {emoji}
        </span>
      </span>
    </>
  );
}

let lastTypeSparkle = 0;

export function AuthLayout({
  title,
  emoji,
  subtitle,
  children,
  footer,
}: {
  title: string;
  /** Shown after the title with a small wave (e.g. 👋). */
  emoji?: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div
      className="dp-auth relative min-h-dvh overflow-x-clip bg-[var(--auth-bg)] text-[var(--auth-ink)]"
      // Every action on the page moves the money picture: a tap drops a coin in the jar, typing
      // makes the coins sparkle, sending a form drops a few coins (submit buttons count as submit).
      onClickCapture={(e) => {
        const el = (e.target as HTMLElement).closest("button, a, [role='button']");
        if (el && !(el instanceof HTMLButtonElement && el.type === "submit")) heroAction("tap");
      }}
      onSubmitCapture={() => heroAction("submit")}
      onInputCapture={() => {
        const now = Date.now();
        if (now - lastTypeSparkle > 450) {
          lastTypeSparkle = now;
          heroAction("type");
        }
      }}
    >
      <LanguageButton />

      {/* Laptop: the hero picture fills the whole screen */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
        <HeroPhoto variant="wide" className="absolute inset-0" />
        <div className="dp-auth-wash absolute inset-0" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-[1360px] flex-col lg:flex-row lg:gap-10 lg:px-10 xl:gap-16 xl:px-16">
        {/* Phone/tablet hero */}
        <div className="relative h-[clamp(330px,50dvh,460px)] shrink-0 overflow-hidden lg:hidden">
          <HeroPhoto variant="phone" className="absolute inset-0" />
          <div aria-hidden className="dp-auth-wash-top absolute inset-0" />
          <div className="dp-rise relative z-10 flex justify-center pt-[calc(env(safe-area-inset-top)+3.75rem)]">
            <Brand size="sm" center />
          </div>
        </div>

        {/* Laptop story column */}
        <section className="relative hidden min-h-dvh flex-1 flex-col pt-10 pb-12 lg:flex">
          <div className="dp-rise">
            <Brand />
          </div>
          <div className="mt-[clamp(40px,9dvh,96px)]">
            <Story />
          </div>
        </section>

        {/* Card: glass card on laptop, white sheet on phone */}
        <main className="relative z-20 -mt-10 flex flex-1 flex-col lg:mt-0 lg:w-[440px] lg:flex-none lg:items-center lg:justify-center lg:py-12 xl:w-[460px]">
          <svg aria-hidden viewBox="0 0 400 44" preserveAspectRatio="none" className="absolute -top-[30px] left-0 h-[44px] w-full lg:hidden">
            <path d="M0 44 L0 30 C60 30 96 2 170 4 C240 6 270 26 330 26 C364 26 384 20 400 14 L400 44 Z" fill="var(--auth-sheet)" />
          </svg>
          <div className="dp-card-in flex-1 bg-[var(--auth-sheet)] px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+2rem)] xs:px-6 md:px-0 lg:w-full lg:flex-none lg:rounded-[34px] lg:p-10 dp-card">
            <div className="mx-auto w-full max-w-[440px]">
              <div className="mb-6 hidden justify-center lg:flex">
                <Brand size="sm" center />
              </div>
              <div className="mb-6 text-center">
                <h1 className="text-balance font-[Poppins] text-[28px] font-bold leading-tight tracking-[-0.02em] text-[var(--auth-ink)] xs:text-[30px] lg:text-[32px]">
                  {emoji ? <TitleWithEmoji title={title} emoji={emoji} /> : title}
                </h1>
                <p className="mt-1.5 text-[15px] text-[var(--auth-muted)] lg:text-[16px]">{subtitle}</p>
              </div>
              {children}
              {footer && <div className="mt-6 text-center text-[15px] text-[var(--auth-muted)]">{footer}</div>}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8Z" />
    <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8Z" />
  </svg>
);

export function GoogleButton({
  onClick,
  loading,
  label = t("Continue with Google"),
}: {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}) {
  return (
    <button type="button" onClick={onClick} disabled={loading} className="dp-btn dp-btn-white">
      <GoogleLogo />
      <span>{label}</span>
    </button>
  );
}

export function EmailButton({ onClick, label = t("Continue with Email") }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="dp-btn dp-btn-soft">
      <Mail className="size-5 text-primary" strokeWidth={2} />
      <span>{label}</span>
    </button>
  );
}

/** "or" between the sign-in choices. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-4 py-1 text-[14px] font-medium text-[var(--auth-muted)]">
      <span className="h-px flex-1 bg-[var(--auth-line)]" />
      {t("or")}
      <span className="h-px flex-1 bg-[var(--auth-line)]" />
    </div>
  );
}

/** Main action: violet pill with a light sweep and an arrow. */
export function PrimaryButton({ children, busy, arrow = true }: { children: ReactNode; busy?: boolean; arrow?: boolean }) {
  return (
    <button type="submit" disabled={busy} aria-busy={busy || undefined} className="dp-btn dp-btn-primary">
      {busy && <span aria-hidden className="dp-spinner" />}
      <span>{children}</span>
      {arrow && !busy && <ArrowRight className="dp-arrow-icon size-[18px]" strokeWidth={2.4} />}
    </button>
  );
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 ms-1 block text-[13px] font-semibold text-[var(--auth-muted)]">{label}</span>
      {children}
      {error && <span className="slide-down ms-1 mt-1.5 block text-[13px] font-medium text-destructive">{error}</span>}
    </label>
  );
}

export const inputClass = "dp-input";

/** Password box with a show/hide eye. */
export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`${inputClass} pe-12`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? t("Hide password") : t("Show password")}
        aria-pressed={show}
        className="absolute end-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-[var(--auth-muted)] transition-colors hover:text-primary"
      >
        {show ? <EyeOff className="size-[19px]" /> : <Eye className="size-[19px]" />}
      </button>
    </div>
  );
}

/** Red note under a form. */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="slide-down rounded-2xl bg-destructive/10 px-4 py-3 text-[14px] font-medium text-destructive">
      {children}
    </p>
  );
}

export const authLinkClass =
  "inline-flex min-h-11 items-center px-1 font-semibold text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary";
