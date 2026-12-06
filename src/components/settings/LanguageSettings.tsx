import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AVAILABLE_LANGUAGES, setLanguage, t, useLanguage, type Language } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { updateUserDoc } from "@/lib/data";

/** Settings > Language: every screen, notification and Dream AI reply follows this choice. */
export function LanguageSettings() {
  const current = useLanguage();
  const { user } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);

  const choose = async (l: Language) => {
    if (l.code === current || busy) return;
    setBusy(l.code);
    const ok = await setLanguage(l.code);
    setBusy(null);
    if (!ok) {
      toast.error(t("Couldn't load this language. Check your internet and try again."));
      return;
    }
    // Saved on the account too, so other phones and the daily notifications use it.
    if (user) updateUserDoc(user.uid, { language: l.code }).catch(() => {});
    toast.success(t("Language changed"));
  };

  const english = AVAILABLE_LANGUAGES.filter((l) => l.code === "en");
  const india = AVAILABLE_LANGUAGES.filter((l) => l.group === "india" && l.code !== "en");
  const world = AVAILABLE_LANGUAGES.filter((l) => l.group === "world");

  const group = (title: string, list: Language[], showTitle = true) =>
    list.length ? (
      <div className="mb-7">
        {showTitle && (
          <h4 className="mb-1.5 px-4 text-[13px] font-normal uppercase tracking-[0.02em] text-muted-foreground">{title}</h4>
        )}
        <div className="group-list" role="radiogroup" aria-label={title}>
          {list.map((l) => {
            const active = l.code === current;
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={active}
                lang={l.code}
                dir={l.rtl ? "rtl" : "ltr"}
                onClick={() => void choose(l)}
                className="relative flex min-h-[56px] w-full items-center justify-between gap-3 bg-card px-4 py-2.5 text-start transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:end-0 after:start-4 after:h-px after:bg-border last:after:hidden hover:bg-muted/70 active:bg-secondary/80"
              >
                <span className="flex min-w-0 flex-col">
                  <span
                    className="text-[17px] leading-snug text-foreground"
                    style={l.font ? { fontFamily: `"${l.font}", var(--font-body)` } : undefined}
                  >
                    {l.native}
                  </span>
                  {l.native !== l.name && (
                    <span dir="ltr" lang="en" className="text-[13px] leading-snug text-muted-foreground">
                      {l.name}
                    </span>
                  )}
                </span>
                <span className="grid size-6 shrink-0 place-items-center">
                  {busy === l.code ? (
                    <Loader2 className="size-[18px] animate-spin text-muted-foreground" />
                  ) : active ? (
                    <Check className="size-[20px] text-primary" strokeWidth={2.6} />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <p className="mb-6 px-4 text-[14px] leading-relaxed text-muted-foreground">
        {t("Choose the language for the whole app. Your notifications and Dream AI replies will use it too.")}
      </p>
      {group("English", english, false)}
      {group(t("Indian languages"), india)}
      {group(t("World languages"), world)}
      <p className="-mt-3 px-4 text-[13px] leading-relaxed text-muted-foreground">
        {t("Amounts always show in ₹ with the usual digits. PDF reports stay in English.")}
      </p>
    </div>
  );
}
