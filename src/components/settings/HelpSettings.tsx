import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { HelpCircle, BookOpen, Mail, AlertTriangle, MessageSquare, ChevronRight } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t } from "@/lib/i18n";

export function HelpSettings() {
  const navigate = useNavigate();

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <SettingsGroup title={t("Need Help?")}>
        <SettingsRow
          icon={HelpCircle}
          iconBg="bg-blue-500"
          title={t("Frequently Asked Questions")}
          onClick={() => navigate({ to: '/settings', search: { view: 'help', subview: 'faq' } })}
        />
        <SettingsRow
          icon={BookOpen}
          iconBg="bg-indigo-500"
          title={t("How to Use Dream Pocket")}
          onClick={() => navigate({ to: '/settings', search: { view: 'help', subview: 'how-to-use' } })}
        />
        <SettingsRow
          icon={Mail}
          iconBg="bg-teal-500"
          title={t("Contact Support")}
          onClick={() => navigate({ to: '/settings', search: { view: 'help', subview: 'contact' } })}
        />
        <SettingsRow
          icon={AlertTriangle}
          iconBg="bg-amber-500"
          title={t("Report a Problem")}
          onClick={() => navigate({ to: '/settings', search: { view: 'help', subview: 'report' } })}
        />
        <SettingsRow
          icon={MessageSquare}
          iconBg="bg-emerald-500"
          title={t("Send Feedback")}
          onClick={() => navigate({ to: '/settings', search: { view: 'help', subview: 'feedback' } })}
        />
      </SettingsGroup>
    </div>
  );
}
