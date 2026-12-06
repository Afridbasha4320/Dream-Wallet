import { Moon, Sun, MoonStar } from "lucide-react";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { useTheme } from "../theme-provider";
import { Switch } from "@/components/ui/switch";
import { t } from "@/lib/i18n";

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  
  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  const toggleTheme = (checked: boolean) => {
    setTheme(checked ? "dark" : "light");
  };

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      {/* Decorative theme preview (iOS Display & Brightness style) */}
      <div aria-hidden className="mb-7 grid grid-cols-2 gap-3">
        <div className="surface flex flex-col items-center gap-3 px-4 pb-4 pt-5">
          <div className={`w-[78px] space-y-1.5 rounded-[14px] bg-[#f5f5f7] p-2 shadow-[0_0_0_1px_rgb(0_0_0/0.08)] transition-[box-shadow] duration-200 ${!isDark ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""}`}>
            <div className="h-1.5 w-8 rounded-full bg-[#1d1d1f]/70" />
            <div className="h-8 rounded-[7px] bg-white" />
            <div className="h-4 rounded-[5px] bg-white" />
            <div className="h-4 rounded-[5px] bg-white" />
          </div>
          <span className={`grid size-[22px] place-items-center rounded-full transition-colors duration-200 ${!isDark ? "bg-primary text-primary-foreground" : "shadow-[inset_0_0_0_1.5px_var(--input)]"}`}>
            <Sun className={`size-3 ${!isDark ? "" : "opacity-0"}`} />
          </span>
        </div>
        <div className="surface flex flex-col items-center gap-3 px-4 pb-4 pt-5">
          <div className={`w-[78px] space-y-1.5 rounded-[14px] bg-black p-2 shadow-[0_0_0_1px_rgb(255_255_255/0.1)] transition-[box-shadow] duration-200 ${isDark ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""}`}>
            <div className="h-1.5 w-8 rounded-full bg-white/70" />
            <div className="h-8 rounded-[7px] bg-[#1c1c1e]" />
            <div className="h-4 rounded-[5px] bg-[#1c1c1e]" />
            <div className="h-4 rounded-[5px] bg-[#1c1c1e]" />
          </div>
          <span className={`grid size-[22px] place-items-center rounded-full transition-colors duration-200 ${isDark ? "bg-primary text-primary-foreground" : "shadow-[inset_0_0_0_1.5px_var(--input)]"}`}>
            <MoonStar className={`size-3 ${isDark ? "" : "opacity-0"}`} />
          </span>
        </div>
      </div>

      <SettingsGroup title={t("Theme")}>
        <SettingsRow
          icon={Moon}
          iconBg="bg-slate-800"
          title={t("Dark Mode")}
          value={<Switch checked={isDark} onCheckedChange={toggleTheme} />}
        />
      </SettingsGroup>
      
      <p className="-mt-5 px-4 text-[13px] text-muted-foreground">
        {t("Use a dark appearance throughout the application.")}
      </p>
    </div>
  );
}
