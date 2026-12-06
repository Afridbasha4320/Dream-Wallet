import { Languages, Wallet } from "lucide-react";
import { useState, type ReactNode } from "react";
import { languageInfo, t } from "@/lib/i18n";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LanguageSettings } from "@/components/settings/LanguageSettings";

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
        className="press absolute end-4 top-[calc(env(safe-area-inset-top)+0.75rem)] inline-flex h-10 items-center gap-1.5 rounded-full bg-secondary/80 px-3.5 text-[15px] font-medium text-foreground transition-colors hover:bg-secondary md:end-8 md:top-8"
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

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center bg-background px-4 pb-10 md:justify-center md:py-20 pt-[calc(env(safe-area-inset-top)+3rem)] sm:justify-center sm:py-14">
      <LanguageButton />
      <div className="stagger w-full max-w-[440px] md:max-w-[560px]">
        {/* Brand + title — Apple ID sign-in style */}
        <div className="mb-8 flex flex-col items-center text-center md:mb-12">
          <div className="group mb-6 grid size-[72px] place-items-center rounded-[20px] bg-card p-3 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_30px_-10px_rgb(0_0_0/0.2)]">
            <img src="/logo.png" alt={t("DreamPocket Logo")} className="size-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[-8deg]" />
          </div>
          <img src="/logo-text.png" alt="DreamPocket" className="mb-5 h-[18px] object-contain opacity-90 dark:hidden" />
          <h1 className="font-display text-[32px] font-semibold leading-[1.1] tracking-tight text-foreground sm:text-[40px] md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">{title}</h1>
          <p className="mt-2.5 max-w-sm text-[17px] leading-snug text-muted-foreground md:mt-4 md:max-w-[480px] md:text-[21px] md:leading-[1.38]">{subtitle}</p>
        </div>

        <div className="rounded-[28px] bg-card p-6 md:[&_input]:h-14 md:[&_input]:rounded-[14px] md:[&_input]:px-5 md:[&_button]:h-14 md:mx-auto md:max-w-[480px] md:rounded-[36px] md:p-12 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] shadow-[0_4px_12px_rgb(0_0_0/0.03),0_12px_40px_6px_rgb(0_0_0/0.06)] sm:p-8 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.06)]">{children}</div>
        {footer && <div className="mt-7 text-center text-[15px] text-muted-foreground [&_a]:font-medium [&_a]:text-primary hover:[&_a]:underline">{footer}</div>}
      </div>
    </div>
  );
}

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
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="btn-pill h-12 w-full cursor-pointer gap-3 border border-input bg-card text-[16px] font-medium text-foreground outline-none hover:bg-secondary/50 focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-60"
    >
      <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
        <path
          fill="#4285F4"
          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24Z"
        />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
        <path
          fill="#EA4335"
          d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8Z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function AppleButton({
  onClick,
  loading,
  label = t("Continue with Apple"),
}: {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="btn-pill h-12 w-full cursor-pointer gap-3 bg-foreground text-[16px] font-medium text-background outline-none hover:bg-foreground/85 focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-60"
    >
      <svg viewBox="0 0 24 24" className="size-5 shrink-0 fill-current" aria-hidden="true">
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.84c.64-.78 1.08-1.87.96-2.96-.93.04-2.06.62-2.72 1.39-.58.67-1.09 1.76-.95 2.83 1.04.08 2.07-.48 2.71-1.26" />
      </svg>
      <span>{label}</span>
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
      <span className="mb-1.5 ml-1 block text-[13px] font-medium text-muted-foreground">{label}</span>
      {children}
      {error && <span className="slide-down ml-1 mt-1.5 block text-[13px] text-destructive">{error}</span>}
    </label>
  );
}

export const inputClass =
  "h-12 w-full rounded-xl border border-input bg-card px-4 text-[17px] text-foreground outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground/80 hover:border-muted-foreground/50 focus:border-primary focus:ring-4 focus:ring-primary/15";

export const primaryButtonClass =
  "btn-pill btn-primary h-12 w-full cursor-pointer text-[17px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-50";
