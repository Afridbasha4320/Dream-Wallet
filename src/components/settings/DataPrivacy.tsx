import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { FileText, Database, ChevronRight, ShieldCheck } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t } from "@/lib/i18n";

export function DataPrivacy() {
  const navigate = useNavigate();

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-7">
      <div className="flex flex-col items-center px-6 pt-2 text-center">
        <span aria-hidden className="mb-4 grid size-14 place-items-center rounded-[16px] bg-[#0a84ff] text-white">
          <ShieldCheck className="size-7" />
        </span>
        <p className="max-w-[300px] text-[15px] leading-snug text-muted-foreground">{t("Your financial information is private to your account.")}</p>
      </div>

      <SettingsGroup title={t("Personal Data")}>
        <SettingsRow
          icon={FileText}
          iconBg="bg-blue-500"
          title={t("Privacy Policy")}
          onClick={() => navigate({ to: '/settings', search: { view: 'about', subview: 'privacy-policy' } })}
        />
        <SettingsRow
          icon={Database}
          iconBg="bg-indigo-500"
          title={t("Data Usage")}
          onClick={() => {}}
        />
      </SettingsGroup>
    </div>
  );
}
