import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { Star, ChevronRight, FileText, Sparkles, Scale, Info, ExternalLink, Heart } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t } from "@/lib/i18n";

export function AboutSettings() {
  const navigate = useNavigate();

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-7">

      {/* App identity — Apple "About" style */}
      <div className="flex flex-col items-center px-6 pb-2 pt-2 text-center">
        <div className="mb-4 grid size-[84px] place-items-center rounded-[22px] bg-card p-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_30px_-10px_rgb(0_0_0/0.18)]">
          <img src="/logo.png" alt="Dream Pocket" className="size-full object-contain" />
        </div>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-foreground">Dream Pocket</h2>
        <p className="mt-1.5 max-w-[280px] text-[15px] leading-snug text-muted-foreground">
          {t("Manage your personal expenses, income and family finances in one place.")}
        </p>
        <div className="mt-4 rounded-full bg-secondary px-3 py-1 text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
          {t("Version {version}", { version: "1.0.0" })}
        </div>
      </div>

      <SettingsGroup>
        <SettingsRow
          icon={Sparkles}
          iconBg="bg-amber-500"
          title={t("What's New")}
          onClick={() => navigate({ to: '/settings', search: { view: 'about', subview: 'whats-new' } })}
        />
        <SettingsRow
          icon={FileText}
          iconBg="bg-blue-500"
          title={t("Privacy Policy")}
          onClick={() => navigate({ to: '/settings', search: { view: 'about', subview: 'privacy-policy' } })}
        />
        <SettingsRow
          icon={Scale}
          iconBg="bg-indigo-500"
          title={t("Terms of Service")}
          onClick={() => navigate({ to: '/settings', search: { view: 'about', subview: 'terms' } })}
        />
        <SettingsRow
          icon={Info}
          iconBg="bg-muted0"
          title={t("Open Source Licenses")}
          onClick={() => navigate({ to: '/settings', search: { view: 'about', subview: 'licenses' } })}
        />
        <SettingsRow
          icon={Star}
          iconBg="bg-pink-500"
          title={t("Rate the App")}
          onClick={() => {}}
        >
          <ExternalLink className="ml-1 size-4 text-muted-foreground transition-[translate] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </SettingsRow>
      </SettingsGroup>

      <div className="flex flex-col items-center pb-8 pt-2 text-center">
        <p className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Heart aria-hidden className="size-3.5 fill-[#ff3b30] text-[#ff3b30]" />
          {t("Made with care")}
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">© 2026 Dream Pocket</p>
      </div>
    </div>
  );
}
