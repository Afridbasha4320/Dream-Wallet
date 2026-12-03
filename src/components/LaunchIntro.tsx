import { useEffect, useState } from "react";
import { DotRing } from "./DotRing";

/**
 * Cinematic opening sequence, played once per app session.
 * Purely visual: it overlays the app while it boots and then reveals it
 * with a circular wipe. It never blocks or alters any app logic.
 */
const KEY = "dp-intro-played";
const TOTAL_MS = 2200;
const WORD = "DreamPocket";

function shouldPlay() {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* storage unavailable — still play once for this mount */
  }
  return true;
}

export function LaunchIntro() {
  const [show, setShow] = useState(shouldPlay);

  useEffect(() => {
    if (!show) return;
    const total = 4500; // slow ring loader on every screen size
    const t = window.setTimeout(() => setShow(false), total);
    // Never hold the user hostage: any key skips the intro.
    const onKey = () => setShow(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [show]);

  if (!show) return null;

  return (
    <div className="dp-intro" aria-hidden onPointerDown={() => setShow(false)}>

      <div className="dp-intro-center">
        <div>
          <DotRing size={300} variant="toward" />
        </div>
        <div className="dp-intro-mark !hidden">
          <svg className="dp-intro-ring" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="56" pathLength={1} />
          </svg>
          <div className="dp-intro-tile">
            <img src="/logo.png" alt="" />
          </div>
        </div>

        <div className="dp-intro-word !hidden">
          {WORD.split("").map((ch, i) => (
            <span
              key={i}
              className={i >= 5 ? "is-accent" : undefined}
              style={{ animationDelay: `${420 + i * 32}ms` }}
            >
              {ch}
            </span>
          ))}
        </div>
        <p className="dp-intro-tag !hidden">Track · Manage · Save · Grow</p>
        <p className="dp-intro-skip !hidden">Tap to skip</p>
        <div className="dp-intro-bar !hidden">
          <span />
        </div>
      </div>
    </div>
  );
}
