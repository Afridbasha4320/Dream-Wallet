import { useEffect } from "react";

/**
 * Purely visual, app-wide interaction effects. Renders nothing and touches
 * no app state — it only decorates elements that opt in via CSS classes:
 *
 *  - `.spotlight`  → cursor-follow glow (sets --mx / --my CSS variables)
 *  - `.ripple`     → material-style touch ripple on press
 *
 * Disabled entirely when the user prefers reduced motion.
 */
export function MotionEffects() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) return;

    let frame = 0;
    let lastEvent: PointerEvent | null = null;

    const applySpotlight = () => {
      frame = 0;
      const e = lastEvent;
      if (!e) return;
      const target = (e.target as Element | null)?.closest?.(".spotlight") as HTMLElement | null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      target.style.setProperty("--my", `${e.clientY - rect.top}px`);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lastEvent = e;
      if (!frame) frame = requestAnimationFrame(applySpotlight);
    };

    const onPointerDown = (e: PointerEvent) => {
      const host = (e.target as Element | null)?.closest?.(".ripple") as HTMLElement | null;
      if (!host || (host as HTMLButtonElement).disabled) return;
      const rect = host.getBoundingClientRect();
      const size = Math.hypot(rect.width, rect.height) * 2;
      const wave = document.createElement("span");
      wave.className = "dp-ripple-wave";
      wave.setAttribute("aria-hidden", "true");
      wave.style.width = wave.style.height = `${size}px`;
      wave.style.left = `${e.clientX - rect.left}px`;
      wave.style.top = `${e.clientY - rect.top}px`;
      host.appendChild(wave);
      window.setTimeout(() => wave.remove(), 650);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
