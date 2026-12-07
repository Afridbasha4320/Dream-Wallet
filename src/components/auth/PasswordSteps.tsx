import { Check } from "lucide-react";
import { PASSWORD_STEPS, type PasswordCheck } from "@/lib/passwordStrength";
import { t, tk } from "@/lib/i18n";

const LEVELS = [
  { label: "", color: "var(--auth-line)" },
  { label: tk("Weak"), color: "#e5484d" },
  { label: tk("Fair"), color: "#f5a524" },
  { label: tk("Good"), color: "#8b5cf6" },
  { label: tk("Strong"), color: "#17a34a" },
] as const;

/** Live strength bar + the four steps (length, capital, number, symbol) under a new password. */
export function PasswordSteps({ check, id }: { check: PasswordCheck; id: string }) {
  const level = LEVELS[check.score]!;
  const label: string = check.common || check.personal ? LEVELS[1].label : level.label;
  const color = check.common || check.personal ? LEVELS[1].color : level.color;
  return (
    <div id={id} className="slide-down mt-2.5 space-y-2.5" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="dp-meter grid flex-1 grid-cols-4 gap-1.5" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-1.5 rounded-full"
              style={{
                background: i < check.score ? color : "var(--auth-line)",
                transform: i < check.score ? "scaleX(1)" : "scaleX(0.92)",
              }}
            />
          ))}
        </div>
        <span className="min-w-[52px] text-end text-[13px] font-semibold" style={{ color: label ? color : undefined }}>
          {label ? t(label) : t("Password strength")}
        </span>
      </div>
      <ul className="grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-2">
        {PASSWORD_STEPS.map((s) => {
          const ok = check.passed[s.id];
          return (
            <li key={s.id} className="dp-step flex items-center gap-2 text-[13px]" data-ok={ok}>
              <span
                aria-hidden
                className={`dp-step-dot grid size-[18px] shrink-0 place-items-center rounded-full ${ok ? "bg-[#17a34a] text-white" : "bg-[var(--auth-line)] text-transparent"}`}
              >
                <Check className="size-3" strokeWidth={3.2} />
              </span>
              <span className={ok ? "text-[var(--auth-ink)]" : "text-[var(--auth-muted)]"}>
                {t(s.label)}
                <span className="sr-only">{ok ? ` (${t("done")})` : ` (${t("not yet")})`}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {check.common && (
        <p className="text-[13px] font-medium text-destructive">{t("This password is too common. Pick something only you would know.")}</p>
      )}
      {check.personal && (
        <p className="text-[13px] font-medium text-destructive">{t("Don't use your name or email in your password.")}</p>
      )}
    </div>
  );
}
