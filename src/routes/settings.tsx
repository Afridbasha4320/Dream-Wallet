import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Download,
  Share,
  PlusSquare,
  Search,
  User,
  Bell,
  Eye,
  Lock,
  Headphones,
  HelpCircle,
  ChevronRight,
  Smartphone,
  CheckCircle2,
  Info,
  ExternalLink,
  Sparkles,
  Compass,
  Languages,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { AppShell } from "@/components/AppShell";
import { NotificationSettings } from "@/components/NotificationSettings";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { toast } from "sonner";
import { t, tk, tRich } from "@/lib/i18n";

import { AccountSettings } from "@/components/settings/AccountSettings";
import { ChangePassword } from "@/components/settings/ChangePassword";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { LanguageSettings } from "@/components/settings/LanguageSettings";
import { PrivacySettings } from "@/components/settings/PrivacySettings";
import { DataPrivacy } from "@/components/settings/DataPrivacy";
import { HelpSettings } from "@/components/settings/HelpSettings";
import { FAQ } from "@/components/settings/FAQ";
import { HowToUse } from "@/components/settings/HowToUse";
import { ContactSupport, ReportProblem, SendFeedback } from "@/components/settings/HelpForms";
import { AboutSettings } from "@/components/settings/AboutSettings";
import { WhatsNew, PrivacyPolicy, TermsOfService, OpenSourceLicenses } from "@/components/settings/AboutSubpages";

type SettingsSearch = {
  view?: string;
  subview?: string;
};

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): SettingsSearch => {
    return {
      view: search.view as string | undefined,
      subview: search.subview as string | undefined,
    };
  },
  component: SettingsRoute,
});

function getTitle(view?: string, subview?: string): string {
  if (subview) {
    const titles: Record<string, string> = {
      'change-password': tk("Change Password"),
      'data': tk("Data & Privacy"),
      'faq': tk("FAQ"),
      'how-to-use': tk("How to Use"),
      'contact': tk("Contact Support"),
      'report': tk("Report a Problem"),
      'feedback': tk("Send Feedback"),
      'whats-new': tk("What's New"),
      'privacy-policy': tk("Privacy Policy"),
      'terms': tk("Terms of Service"),
      'licenses': tk("Open Source Licenses")
    };
    return t(titles[subview] || tk("Settings"));
  }
  
  if (view) {
    const titles: Record<string, string> = {
      'account': tk("Account"),
      'notifications': tk("Notifications"),
      'appearance': tk("Appearance"),
      'language': tk("Language"),
      'privacy': tk("Privacy & Security"),
      'help': tk("Help and Support"),
      'about': tk("About")
    };
    return t(titles[view] || tk("Settings"));
  }
  
  return t("Settings");
}

function SettingsRoute() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { view, subview } = Route.useSearch();
  const [searchQuery, setSearchQuery] = useState('');
  const [showAndroidManualModal, setShowAndroidManualModal] = useState(false);

  const {
    installStatus,
    isInstalled,
    isIOS,
    isIOSSafari,
    isIOSOtherBrowser,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  } = usePWAInstall();

  const handleInstallClick = async () => {
    if (isInstalled) {
      toast.info(t("Dream Pocket is already installed and running on your device."));
      return;
    }

    const result = await promptInstall();
    if (result === "accepted") {
      toast.success(t("Dream Pocket installed successfully!"));
    } else if (result === "dismissed") {
      toast(t("Installation was cancelled"));
    } else if (result === "already-installed") {
      toast.info(t("Dream Pocket is already installed on your device."));
    } else if (result === "unsupported") {
      setShowAndroidManualModal(true);
    }
  };

  const menuItems = [
    { id: 'account', icon: User, label: tk("Account") },
    { id: 'notifications', icon: Bell, label: tk("Notifications") },
    { id: 'appearance', icon: Eye, label: tk("Appearance") },
    { id: 'language', icon: Languages, label: tk("Language") },
    { id: 'privacy', icon: Lock, label: tk("Privacy & Security") },
    { id: 'help', icon: Headphones, label: tk("Help and Support") },
    { id: 'about', icon: HelpCircle, label: tk("About") },
  ];

  // Match the label as shown (translated), and the English one too.
  const filteredMenuItems = menuItems.filter(m =>
    [t(m.label), m.label].some((l) => l.toLowerCase().includes(searchQuery.toLowerCase().trim()))
  );

  const renderContent = () => {
    if (!view) {
      return (
        <>
          {/* Search */}
          <div className="slide-down mb-6 px-4 md:hidden">
            <div className="group/search relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-[17px] -translate-y-1/2 text-muted-foreground transition-colors duration-200 group-focus-within/search:text-primary" strokeWidth={2.2} />
              <Input
                placeholder={t("Search for a setting...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-[11px] border-0 bg-secondary/80 pl-9 text-[16px] text-foreground shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 md:text-[15px]"
              />
            </div>
          </div>

          {/* Menu List */}
          <div className="mb-7 px-4 md:hidden">
            <div className="stagger group-list flex flex-col">
              {filteredMenuItems.map((item) => (
                <div
                  key={item.id}
                  className="group relative flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:start-[60px] after:end-0 after:h-px after:bg-border last:after:hidden hover:bg-muted/70 active:bg-secondary/80"
                  onClick={() => navigate({ search: { view: item.id } })}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`grid size-[30px] shrink-0 place-items-center rounded-[8px] text-white ${
                        item.id === "account"
                          ? "bg-[#0a84ff]"
                          : item.id === "notifications"
                          ? "bg-[#ff3b30]"
                          : item.id === "appearance"
                          ? "bg-[#5e5ce6]"
                          : item.id === "language"
                          ? "bg-[#30b0c7]"
                          : item.id === "privacy"
                          ? "bg-primary"
                          : item.id === "help"
                          ? "bg-[#ff9500]"
                          : "bg-[#8e8e93]"
                      }`}
                    >
                      <item.icon className="size-[17px]" strokeWidth={2.1} />
                    </span>
                    <span className="text-[16px] font-normal tracking-[-0.012em] text-foreground">{t(item.label)}</span>
                  </div>
                  <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
                </div>
              ))}
            </div>
          </div>

          {/* ========================================================================= */}
          {/* INSTALL DREAM POCKET CARD (Moved to bottom of settings)                   */}
          {/* ========================================================================= */}
          <div className="fade-in mb-6 px-4 md:px-0">
            <div
              onClick={handleInstallClick}
              className="group hero-card cursor-pointer p-5 transition-[scale] duration-200 active:scale-[0.98] md:rounded-[28px] md:p-10 md:transition-[scale,box-shadow] md:duration-500 md:hover:scale-[1.015] md:hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="grid size-12 shrink-0 place-items-center rounded-[13px] bg-primary text-primary-foreground">
                    {isInstalled ? (
                      <CheckCircle2 className="size-6 stroke-[2]" />
                    ) : (
                      <Download className="size-6 stroke-[2]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-[17px] font-semibold leading-tight tracking-tight text-foreground">
                        {t("Install Dream Pocket")}
                      </h3>
                      {/* Status indicator badge */}
                      {installStatus === "Installed" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                          <CheckCircle2 className="size-3 stroke-[2.5]" />
                          {t("Installed")}
                        </span>
                      ) : installStatus === "Installation Available" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                          <Sparkles className="size-3" />
                          {t("Installation Available")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">
                          {t("Not Installed")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
                      {t("Install Dream Pocket on your device for a faster, app-like experience.")}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-center">
                  <ChevronRight className="size-[18px] text-muted-foreground/50 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* iOS IN-APP INSTALLATION GUIDE DIALOG                                      */}
          {/* ========================================================================= */}
          <Dialog open={showIOSGuide} onOpenChange={setShowIOSGuide}>
            <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
              <DialogHeader className="space-y-1.5 pb-2 text-left">
                <div className="flex items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-primary text-primary-foreground">
                    <Smartphone className="size-[21px] stroke-[2]" />
                  </div>
                  <div>
                    <DialogTitle className="font-display text-[19px] font-semibold tracking-tight">{t("Install Dream Pocket")}</DialogTitle>
                    <DialogDescription className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
                      {t("Follow these steps to add Dream Pocket to your iPhone or iPad Home Screen.")}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Warning notice if opened in third-party browser on iOS */}
              {isIOSOtherBrowser && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-[#ff9500]/10 p-3.5">
                  <Info className="mt-0.5 size-5 shrink-0 text-[#c96f00] dark:text-[#ff9f0a]" />
                  <div className="text-[13px] leading-relaxed text-foreground/85">
                    {tRich("<b>Safari Recommended:</b> You are currently using a third-party browser. For the best installation experience, please open <u>dreampocket.app</u> directly in Apple Safari.", {
                      b: (c) => <strong>{c}</strong>,
                      u: (c) => <span className="font-semibold underline">{c}</span>,
                    })}
                  </div>
                </div>
              )}

              {/* Step by step cards */}
              <div className="stagger flex flex-col gap-2 py-1">
                {/* Step 1 */}
                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    1
                  </div>
                  <div className="text-[15px] leading-snug text-foreground">
                    {tRich("Open Dream Pocket in <b>Safari</b> and tap the <chip>Share</chip> button on the bottom bar.", {
                      b: (c) => <strong>{c}</strong>,
                      chip: (c) => (
                        <span className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 align-middle font-medium text-primary shadow-[0_0_0_1px_var(--border)]">
                          <Share className="size-3.5" /> {c}
                        </span>
                      ),
                    })}
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    2
                  </div>
                  <div className="text-[15px] leading-snug text-foreground">
                    {tRich("Scroll down the menu list and tap <chip>Add to Home Screen</chip>.", {
                      chip: (c) => (
                        <span className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 align-middle font-medium text-primary shadow-[0_0_0_1px_var(--border)]">
                          <PlusSquare className="size-3.5" /> {c}
                        </span>
                      ),
                    })}
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    3
                  </div>
                  <div className="text-[15px] leading-snug text-foreground">
                    <span>{tRich("Confirm by tapping <b>Add</b> in the top right corner. Dream Pocket is now installed on your Home Screen!", { b: (c) => <strong>{c}</strong> })}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setShowIOSGuide(false)}
                  className="h-12 w-full rounded-full bg-primary px-7 text-[16px] font-semibold text-primary-foreground shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98] sm:w-auto"
                >
                  {t("Got It")}
                </Button>
              </div>
            </DialogContent>
          </Dialog>

          {/* ========================================================================= */}
          {/* ANDROID / CHROME MANUAL INSTALLATION MODAL (Fallback when prompt omitted) */}
          {/* ========================================================================= */}
          <Dialog open={showAndroidManualModal} onOpenChange={setShowAndroidManualModal}>
            <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
              <DialogHeader className="space-y-1.5 pb-2 text-left">
                <div className="flex items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-primary text-primary-foreground">
                    <Download className="size-[21px] stroke-[2]" />
                  </div>
                  <div>
                    <DialogTitle className="font-display text-[19px] font-semibold tracking-tight">{t("Install Dream Pocket")}</DialogTitle>
                    <DialogDescription className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
                      {t("Install directly from your browser menu")}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="stagger flex flex-col gap-2 py-1">
                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    1
                  </div>
                  <p className="text-[15px] leading-snug text-foreground">
                    {tRich("Tap the <b>three dots menu (⋮)</b> in the top right or bottom corner of your browser.", { b: (c) => <strong>{c}</strong> })}
                  </p>
                </div>

                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    2
                  </div>
                  <p className="text-[15px] leading-snug text-foreground">
                    {tRich("Select <b>\"Install app\"</b> or <b>\"Add to Home screen\"</b>.", { b: (c) => <strong>{c}</strong> })}
                  </p>
                </div>

                <div className="flex items-start gap-3.5 rounded-2xl bg-secondary/60 p-3.5 dark:bg-white/5">
                  <div className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                    3
                  </div>
                  <p className="text-[15px] leading-snug text-foreground">
                    {tRich("Confirm <b>Install</b> to add Dream Pocket to your phone's app drawer.", { b: (c) => <strong>{c}</strong> })}
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setShowAndroidManualModal(false)}
                  className="h-12 w-full rounded-full bg-primary px-7 text-[16px] font-semibold text-primary-foreground shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98] sm:w-auto"
                >
                  {t("Understood")}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </>
      );
    }

    if (view === 'account') {
      if (subview === 'change-password') return <div className="px-4 md:px-0 md:max-w-[680px]"><ChangePassword /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AccountSettings /></div>;
    }
    if (view === 'notifications') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><NotificationSettings /></div>;
    }
    if (view === 'appearance') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AppearanceSettings /></div>;
    }
    if (view === 'language') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><LanguageSettings /></div>;
    }
    if (view === 'privacy') {
      if (subview === 'data') return <div className="px-4 md:px-0 md:max-w-[680px]"><DataPrivacy /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><PrivacySettings /></div>;
    }
    if (view === 'help') {
      if (subview === 'faq') return <div className="px-4 md:px-0 md:max-w-[680px]"><FAQ /></div>;
      if (subview === 'how-to-use') return <div className="px-4 md:px-0 md:max-w-[680px]"><HowToUse /></div>;
      if (subview === 'contact') return <div className="px-4 md:px-0 md:max-w-[680px]"><ContactSupport /></div>;
      if (subview === 'report') return <div className="px-4 md:px-0 md:max-w-[680px]"><ReportProblem /></div>;
      if (subview === 'feedback') return <div className="px-4 md:px-0 md:max-w-[680px]"><SendFeedback /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><HelpSettings /></div>;
    }
    if (view === 'about') {
      if (subview === 'whats-new') return <div className="px-4 md:px-0 md:max-w-[680px]"><WhatsNew /></div>;
      if (subview === 'privacy-policy') return <div className="px-4 md:px-0 md:max-w-[680px]"><PrivacyPolicy /></div>;
      if (subview === 'terms') return <div className="px-4 md:px-0 md:max-w-[680px]"><TermsOfService /></div>;
      if (subview === 'licenses') return <div className="px-4 md:px-0 md:max-w-[680px]"><OpenSourceLicenses /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AboutSettings /></div>;
    }

    return null;
  };

  return (
    <AppShell>
      <div className="mx-auto min-h-screen max-w-xl pb-12 md:relative md:max-w-[1100px] md:pb-24 md:pl-[320px]">
        {/* Desktop sidebar — macOS System Settings */}
        <aside className="hidden md:absolute md:left-0 md:top-0 md:block md:w-[280px]">
          <div className="sticky top-36">
            <div className="group/search relative mb-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-[16px] -translate-y-1/2 text-muted-foreground" strokeWidth={2.2} />
              <Input
                placeholder={t("Search for a setting...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-full rounded-[10px] border-0 bg-secondary/80 pl-8 text-[14px] shadow-none placeholder:text-muted-foreground focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15"
              />
            </div>
            <nav className="flex flex-col gap-0.5">
              {filteredMenuItems.map((item) => (
                <div
                  key={item.id}
                  className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5 text-[15px] transition-[background-color] duration-150 ${
                    view === item.id ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-secondary/70"
                  }`}
                  onClick={() => navigate({ search: { view: item.id } })}
                >
                  <span
                    className={`grid size-[26px] shrink-0 place-items-center rounded-[7px] text-white ${
                      item.id === "account"
                        ? "bg-[#0a84ff]"
                        : item.id === "notifications"
                        ? "bg-[#ff3b30]"
                        : item.id === "appearance"
                        ? "bg-[#5e5ce6]"
                        : item.id === "language"
                        ? "bg-[#30b0c7]"
                        : item.id === "privacy"
                        ? "bg-primary ring-1 ring-white/40"
                        : item.id === "help"
                        ? "bg-[#ff9500]"
                        : "bg-[#8e8e93]"
                    }`}
                  >
                    <item.icon className="size-[15px]" strokeWidth={2.1} />
                  </span>
                  <span className="truncate" title={t(item.label)}>{t(item.label)}</span>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Header */}
        <div className="mb-5 px-4 pt-1 md:mb-10 md:px-0 md:pt-0">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => window.history.back()} 
            className="group grid size-10 place-items-center rounded-full bg-secondary text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          >
            <ArrowLeft className="size-[19px] text-foreground transition-[translate] duration-200 group-hover:-translate-x-0.5" strokeWidth={2.3} />
          </Button>
          <h1 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-tight text-foreground md:mt-6 md:text-[48px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[56px]">
            {getTitle(view, subview)}
          </h1>
        </div>
        
        {renderContent()}
      </div>
    </AppShell>
  );
}
