import { Loader2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DotRing } from "./DotRing";
import { boot } from "@/lib/boot";
import { t } from "@/lib/i18n";

// Track session boot state so the logo splash animation happens strictly ONCE on app opening
let initialSplashCompleted = false;

export function markInitialSplashDone() {
  initialSplashCompleted = true;
}

export function hasInitialSplashCompleted() {
  return initialSplashCompleted;
}

export function FullPageLoader({ label = t("Loading…") }: { label?: string }) {
  const [isInitialBoot] = useState(!initialSplashCompleted);
  const introVisible = useSyncExternalStore(boot.subscribe, boot.introVisible, () => false);

  useEffect(() => {
    // While this boot loader is up, the launch splash waits for it (one animation, not two).
    const release = isInitialBoot ? boot.hold() : undefined;
    return () => {
      release?.();
      // When the loader unmounts, mark boot splash as done permanently for this session
      initialSplashCompleted = true;
    };
  }, [isInitialBoot]);

  // First app open while the launch splash is showing: it covers the screen, draw nothing extra.
  if (isInitialBoot && introVisible) {
    return <div aria-hidden className="fixed inset-0 z-[100] bg-white dark:bg-black" />;
  }

  // First app open without the splash (reduced motion): show the branded splash screen
  if (isInitialBoot) {
    return (
      <div className="aurora fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background text-foreground transition-opacity duration-300">
        {/* Ambient aurora */}
        <div aria-hidden className="aurora-blob size-[380px] -top-24 -left-28" style={{ background: "var(--gradient-aurora-1)" }} />
        <div aria-hidden className="aurora-blob size-[340px] -bottom-24 -right-24" style={{ background: "var(--gradient-aurora-2)", animationDelay: "-7s" }} />
        <div aria-hidden className="aurora-blob size-[260px] top-1/3 right-1/4" style={{ background: "var(--gradient-aurora-3)", animationDelay: "-14s" }} />

        <div className="stagger flex flex-col items-center justify-center">
          <div className="mb-8 flex">
            <DotRing size={300} variant="toward" />
          </div>
          <div className="relative mb-6 hidden place-items-center">
            {/* Breathing halo + orbiting coin */}
            
            <div aria-hidden className="absolute size-[132px] sm:size-[148px] rounded-full border border-primary/20" />
            <div aria-hidden className="absolute inset-0 grid place-items-center">
              <span
                className="block size-2.5 rounded-full bg-gradient-to-br from-emerald-300 to-emerald-600 shadow-[0_0_12px_rgb(16_185_129/0.8)]"
                style={{ animation: "dp-orbit 2.8s linear infinite" }}
              />
            </div>
            <div className="float relative w-24 h-24 sm:w-28 sm:h-28 p-4 bg-card rounded-3xl shadow-[var(--shadow-float)] flex items-center justify-center border border-white/60 dark:border-white/10">
              <img
                src="/logo.png"
                alt={t("Dream Pocket Logo")}
                className="w-full h-full object-contain drop-shadow-md"
              />
            </div>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight mb-1 font-display hidden">Dream<span className="text-primary">Pocket</span></h1>
          <p className="text-[13px] font-medium text-muted-foreground hidden">{t("Track · Manage · Save · Grow")}</p>
          <div className="hidden items-center gap-2 text-muted-foreground mt-6">
            <div className="flex gap-1" aria-hidden>
              <span className="size-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
              <span className="size-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
              <span className="size-1.5 rounded-full bg-primary animate-bounce" />
            </div>
            <p className="text-xs sm:text-sm font-medium">{t("Getting things ready…")}</p>
          </div>
        </div>
      </div>
    );
  }

  // In-app navigation / section switching: Smooth, minimal, non-intrusive loader without logo animation
  return (
    <div className="fade-in fixed inset-0 z-[50] flex flex-col items-center justify-center bg-background/50 backdrop-blur-[3px] transition-opacity duration-150">
      <div className="pop-in glass flex items-center gap-2.5 px-4 py-2.5 rounded-full shadow-[var(--shadow-float)]">
        <div className="size-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-medium text-foreground">{label}</span>
      </div>
    </div>
  );
}
