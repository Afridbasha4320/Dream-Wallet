/**
 * Tells the login hero picture (HeroPhoto) to react: every tap drops a coin into the jar, typing
 * makes the coins sparkle,
 * a form submit drops a few, a successful login / new account rains coins and makes the jar glow.
 */
export type HeroAction = "tap" | "type" | "submit" | "success";

const EVENT = "dp-hero";
let celebrating = false;

export function heroAction(kind: HeroAction) {
  try {
    window.dispatchEvent(new CustomEvent<HeroAction>(EVENT, { detail: kind }));
  } catch {
    /* very old browser: no animation */
  }
}

export function onHeroAction(fn: (kind: HeroAction) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<HeroAction>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** While the success coin rain plays, the auth pages wait before moving on. */
export const isCelebrating = () => celebrating;

/** Plays the success coin rain, then resolves (~0.8 s; at once with reduced motion). */
export function heroCelebrate(): Promise<void> {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return Promise.resolve();
  celebrating = true;
  heroAction("success");
  return new Promise((resolve) =>
    setTimeout(() => {
      celebrating = false;
      resolve();
    }, 850),
  );
}
