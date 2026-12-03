import { Sparkles } from "lucide-react";

export function WhatsNew() {
  const updates = [
    { version: "1.0.0", date: "October 2026", features: ["Initial release of Expense Manager", "Add and track daily expenses", "Set monthly budgets", "Family Budget sharing", "Dark mode support", "App Lock security"] }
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
              <h3 className="font-display text-[19px] font-semibold tracking-tight text-foreground">Version {update.version}</h3>
            </div>
            <span className="text-[13px] text-muted-foreground">{update.date}</span>
          </div>
          <ul className="stagger space-y-3 px-5 pb-5 pt-2">
            {update.features.map((feat, fidx) => (
              <li key={fidx} className="flex items-start gap-3 text-[15px] text-foreground/90">
                <span className="mt-[1px] shrink-0 text-[18px] leading-none text-primary">•</span>
                <span>{feat}</span>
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
        <h3 className="mb-3 font-display text-[22px] font-semibold tracking-tight text-foreground">Privacy Policy</h3>
        <p className="text-muted-foreground">
          Your privacy is important to us. This privacy statement explains the personal data we process, how we process it, and for what purposes.
        </p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">1. Data we collect</h4>
        <p className="text-muted-foreground">We collect data to operate effectively and provide you the best experiences. You provide some of this data directly, such as when you create an account.</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">2. How we use your data</h4>
        <p className="text-muted-foreground">We use the data we collect to operate our business and provide the products we offer, which includes using data to improve our products and personalize your experiences.</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">3. Data security</h4>
        <p className="text-muted-foreground">We use a variety of security technologies and procedures to help protect your personal data from unauthorized access, use, or disclosure.</p>
      </div>
    </div>
  );
}

export function TermsOfService() {
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface px-5 py-6 text-[15px] leading-relaxed sm:px-7">
        <h3 className="mb-3 font-display text-[22px] font-semibold tracking-tight text-foreground">Terms of Service</h3>
        <p className="text-muted-foreground">
          By accessing or using Expense Manager, you agree to be bound by these terms. If you disagree with any part of the terms then you may not access the service.
        </p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">1. Accounts</h4>
        <p className="text-muted-foreground">When you create an account with us, you must provide us information that is accurate, complete, and current at all times.</p>
        <h4 className="mb-1.5 mt-6 font-display text-[17px] font-semibold tracking-tight text-foreground">2. Termination</h4>
        <p className="text-muted-foreground">We may terminate or suspend access to our service immediately, without prior notice or liability, for any reason whatsoever.</p>
      </div>
    </div>
  );
}

export function OpenSourceLicenses() {
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-5">
      <div className="px-1">
        <h3 className="mb-1.5 font-display text-[22px] font-semibold tracking-tight text-foreground">Open Source Licenses</h3>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          Expense Manager is made possible by open source software. Below is a list of some of the key open source libraries we use:
        </p>
      </div>
      <div className="stagger group-list [&>div]:flex [&>div]:min-h-[52px] [&>div]:items-center [&>div]:justify-between [&>div]:gap-3 [&>div]:px-4 [&>div]:py-3 [&_h4]:text-[16px] [&_h4]:!font-normal [&_p]:!mt-0 [&_p]:!text-[15px]">
        <div>
          <h4 className="font-bold text-foreground">React</h4>
          <p className="mt-1 text-xs text-muted-foreground">MIT License</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Vite</h4>
          <p className="mt-1 text-xs text-muted-foreground">MIT License</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Tailwind CSS</h4>
          <p className="mt-1 text-xs text-muted-foreground">MIT License</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Lucide React</h4>
          <p className="mt-1 text-xs text-muted-foreground">ISC License</p>
        </div>
        <div>
          <h4 className="font-bold text-foreground">Firebase</h4>
          <p className="mt-1 text-xs text-muted-foreground">Apache License 2.0</p>
        </div>
      </div>
    </div>
  );
}
