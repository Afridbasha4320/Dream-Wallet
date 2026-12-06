import { useEffect, useState } from "react";
import { DotRing } from "./DotRing";
import { boot } from "@/lib/boot";
import { t } from "@/lib/i18n";

/**
 * Cinematic opening sequence, played once per app session.
 * Purely visual: it overlays the app while it boots and then reveals it
 * with a circular wipe. It never blocks or alters any app logic.
 */
const KEY = "dp-intro-played";
const WORD = "DreamPocket";
/** Shortest time the ring plays (the original 4.5s design faded out from ~3.5s). */
const MIN_MS = 3500;
/** Never keep the splash longer than this, even if loading is stuck. */
const MAX_MS = 12000;
const FADE_MS = 500;

function shouldPlay() {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    // Played earlier in this session. A reload within a few seconds of that (the service
    // worker activating a new version right after launch) continues the same splash.
    const at = Number(sessionStorage.getItem(KEY) || 0);
    if (at && Date.now() - at > 8000) return false;
    if (!at) sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage unavailable — still play once for this mount */
  }
  return true;
}

export function LaunchIntro() {
  const [show, setShow] = useState(() => {
    const play = shouldPlay();
    boot.setIntroVisible(play);
    return play;
  });
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!show) return;
    const started = Date.now();
    let fadeTimer = 0;
    const finish = () => {
      if (fadeTimer) return;
      setLeaving(true);
      fadeTimer = window.setTimeout(() => {
        boot.setIntroVisible(false);
        setShow(false);
      }, FADE_MS);
    };
    // Leave once the ring has played and nothing is still loading underneath.
    const check = () => {
      const elapsed = Date.now() - started;
      if (elapsed >= MAX_MS || (elapsed >= MIN_MS && boot.holds() === 0)) finish();
    };
    const tick = window.setInterval(check, 150);
    const unsub = boot.subscribe(check);
    // Never hold the user hostage: any key skips the intro.
    window.addEventListener("keydown", finish);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(fadeTimer);
      unsub();
      window.removeEventListener("keydown", finish);
      boot.setIntroVisible(false);
    };
  }, [show]);

  if (!show) return null;

  return (
    <div className={leaving ? "dp-intro is-leaving" : "dp-intro"} aria-hidden>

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
        <p className="dp-intro-tag !hidden">{t("Track · Manage · Save · Grow")}</p>
        <p className="dp-intro-skip !hidden">{t("Tap to skip")}</p>
        <div className="dp-intro-bar !hidden">
          <span />
        </div>
      </div>
    </div>
  );
}
