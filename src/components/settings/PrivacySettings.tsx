import { AppLockSettings } from "@/components/AppLockSettings";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { Shield, ChevronRight } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t } from "@/lib/i18n";

export function PrivacySettings() {
  const navigate = useNavigate();

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-6">
      <AppLockSettings />

      <SettingsGroup title={t("Privacy")}>
        <SettingsRow
          icon={Shield}
          iconBg="bg-blue-500"
          title={t("Data & Privacy")}
          onClick={() => navigate({ to: '/settings', search: { view: 'privacy', subview: 'data' } })}
        />
      </SettingsGroup>
    </div>
  );
}
