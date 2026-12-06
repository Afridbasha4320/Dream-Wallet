import { Sparkles } from "lucide-react";
import { t, tk, formatDate } from "@/lib/i18n";

export function WhatsNew() {
  const updates = [
    { version: "1.0.0", date: new Date(2026, 9, 1), features: [tk("Initial release of Dream Pocket"), tk("Add and track daily expenses"), tk("Set monthly budgets"), tk("Family Budget sharing"), tk("Dark mode support"), tk("App Lock security")] }
  ];

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-4">
      {updates.map((update, idx) => (
        <div key={idx} className="surface overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-10 place-items-center rounded-[12px] bg-primary/10 text-primary">
                <Sparkles className="size-[19px]" />
              </span>
              <h3 className="font-display text-[19px] font-semibold tracking-tight text-foreground">{t("Version {version}", { version: update.version })}</h3>
            </div>
            <span className="text-[13px] text-muted-foreground">{formatDate(update.date, { month: "long", year: "numeric" })}</span>
          </div>
          <ul className="stagger space-y-3 px-5 pb-5 pt-2">
            {update.features.map((feat, fidx) => (
              <li key={fidx} className="flex items-start gap-3 text-[15px] text-foreground/90">
                <span className="mt-[1px] shrink-0 text-[18px] leading-none text-primary">•</span>
                <span>{t(feat)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function PrivacyPolicy() {
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface px-5 py-6 text-[15px] leading-relaxed sm:px-7">
        <h3 className="mb-3 font-display text-[22px] font-semibold tracking-tight text-foreground">{t("Privacy Policy")}</h3>
        <p className="text-muted-foreground">
          {t("Your privacy is important to us. This privacy statement explains the personal data we process, how we process it, and for what purposes.")}
        </p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">{t("1. Data we collect")}</h4>
        <p className="text-muted-foreground">{t("We collect data to operate effectively and provide you the best experiences. You provide some of this data directly, such as when you create an account.")}</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">{t("2. How we use your data")}</h4>
        <p className="text-muted-foreground">{t("We use the data we collect to operate our business and provide the products we offer, which includes using data to improve our products and personalize your experiences.")}</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">{t("3. Data security")}</h4>
        <p className="text-muted-foreground">{t("We use a variety of security technologies and procedures to help protect your personal data from unauthorized access, use, or disclosure.")}</p>
      </div>
    </div>
  );
}

export function TermsOfService() {
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface px-5 py-6 text-[15px] leading-relaxed sm:px-7">
        <h3 className="mb-3 font-display text-[22px] font-semibold tracking-tight text-foreground">{t("Terms of Service")}</h3>
        <p className="text-muted-foreground">
          {t("By accessing or using Dream Pocket, you agree to be bound by these terms. If you disagree with any part of the terms then you may not access the service.")}
        </p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">{t("1. Accounts")}</h4>
        <p className="text-muted-foreground">{t("When you create an account with us, you must provide us information that is accurate, complete, and current at all times.")}</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">{t("2. Termination")}</h4>
        <p className="text-muted-foreground">{t("We may terminate or suspend access to our service immediately, without prior notice or liability, for any reason whatsoever.")}</p>
      </div>
    </div>
  );
}

export function OpenSourceLicenses() {
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-5">
      <div className="px-1">
        <h3 className="mb-1.5 font-display text-[22px] font-semibold tracking-tight text-foreground">{t("Open Source Licenses")}</h3>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {t("Dream Pocket is made possible by open source software. Below is a list of some of the key open source libraries we use:")}
        </p>
      </div>
      <div className="stagger group-list [&>div]:flex [&>div]:min-h-[52px] [&>div]:items-center [&>div]:justify-between [&>div]:gap-3 [&>div]:px-4 [&>div]:py-3 [&_h4]:text-[16px] [&_h4]:!font-normal [&_p]:!mt-0 [&_p]:!text-[15px]">
        <div>
          <h4 className="font-bold text-foreground">React</h4>
          <p className="mt-1 text-xs text-muted-foreground">{t("MIT License")}</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Vite</h4>
          <p className="mt-1 text-xs text-muted-foreground">{t("MIT License")}</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Tailwind CSS</h4>
          <p className="mt-1 text-xs text-muted-foreground">{t("MIT License")}</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Lucide React</h4>
          <p className="mt-1 text-xs text-muted-foreground">{t("ISC License")}</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Firebase</h4>
          <p className="mt-1 text-xs text-muted-foreground">{t("Apache License 2.0")}</p>
        </div>
      </div>
    </div>
  );
}
