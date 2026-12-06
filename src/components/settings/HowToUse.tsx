import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { PlusCircle, Wallet, PieChart, Users, Bell, Lock } from "lucide-react";
import { t, tk } from "@/lib/i18n";

export function HowToUse() {
  const sections = [
    { icon: PlusCircle, bg: "bg-blue-500", title: tk("Adding expenses"), desc: tk("Tap the floating + button anytime to quickly log an expense. Categorize it to track your spending habits.") },
    { icon: Wallet, bg: "bg-emerald-500", title: tk("Managing Monthly Income"), desc: tk("Set your monthly income in the Budget tab to see exactly how much you have left to spend.") },
    { icon: PieChart, bg: "bg-indigo-500", title: tk("Viewing spending"), desc: tk("The Expenses tab shows your recent transactions. You can filter them by category or time.") },
    { icon: Users, bg: "bg-amber-500", title: tk("Using Family Budget"), desc: tk("Create a Family Budget and share the code. All members will see the same unified expenses list.") },
    { icon: Bell, bg: "bg-teal-500", title: tk("Managing notifications"), desc: tk("Enable daily reminders to log expenses, or get alerted when you're close to your budget limit.") },
    { icon: Lock, bg: "bg-slate-700", title: tk("Using App Lock"), desc: tk("Keep your financial data private by requiring a PIN or Biometrics every time you open the app.") }
  ];

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="stagger group-list">
        {sections.map((section, idx) => (
          <div key={idx} className="group relative flex gap-3.5 px-4 py-4 shadow-none after:pointer-events-none after:absolute after:bottom-0 after:start-[60px] after:end-0 after:h-px after:bg-border last:after:hidden">
            <div className={`grid size-[30px] shrink-0 place-items-center rounded-[8px] text-white ${section.bg}`}>
              <section.icon className="size-[17px]" strokeWidth={2.1} />
            </div>
            <div className="min-w-0">
              <h3 className="mb-1 text-[16px] font-medium tracking-[-0.012em] text-foreground">{t(section.title)}</h3>
              <p className="text-[14px] leading-relaxed text-muted-foreground">{t(section.desc)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
