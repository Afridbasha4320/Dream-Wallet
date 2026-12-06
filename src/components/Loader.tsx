import { useEffect, useState } from "react";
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

  useEffect(() => {
    // While this boot loader is up, the launch splash waits for it (one animation, not two).
    const release = isInitialBoot ? boot.hold() : undefined;
    return () => {
      release?.();
      // When the loader unmounts, mark boot splash as done permanently for this session
      initialSplashCompleted = true;
    };
  }, [isInitialBoot]);

  // First app open (signing in, first data): no splash or animation, just the plain background
  // for the moment it takes, so the app opens straight away.
  if (isInitialBoot) {
    return <div aria-hidden className="fixed inset-0 z-[100] bg-background" />;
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
