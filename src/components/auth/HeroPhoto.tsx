/**
 * The login hero picture (made in ChatGPT after docs/design/login-reference.png: glass jar of
 * gold coins with a sprout on a rock, sunrise over misty mountains, rising arrow + glass bars),
 * with light motion drawn ON the photo: a breathing sun, twinkling coins, a glowing arrow tip and
 * drifting light specks. The photo and its effects sit in one box with the photo's own aspect
 * ratio that covers the area (like object-fit: cover), so every effect stays on its spot at any
 * screen size. Points are % of the picture. Coins keep falling into the jar every few seconds
 * (founder 2026-12-07: the money going into the jar must be easy to see); reduced motion keeps
 * only a slow coin now and then.
 */

import { useEffect, useRef, useState } from "react";
import { onHeroAction, type HeroAction } from "./heroEvents";

type Spot = { x: number; y: number };
type Variant = {
  src: string;
  /** width / height of the file */
  ratio: number;
  sun: Spot;
  arrow: Spot;
  coins: Spot[];
  /** where the picture is anchored when it is cropped (CSS background-position style) */
  anchor: string;
  /** moves the light specks onto the jar (% of the picture) */
  specks: number;
  /** the jar's open top (coins fall into it) and the middle of the jar (glow) */
  mouth: Spot;
  jar: Spot;
  /** coin size on screen (container units of the hero area) */
  coin: string;
  /** how far above the jar the coins start (% of the picture) */
  fall: number;
};

const VARIANTS: Record<"wide" | "phone", Variant> = {
  wide: {
    src: "/auth-hero.webp",
    ratio: 1913 / 822,
    sun: { x: 59.8, y: 48.6 },
    arrow: { x: 70.2, y: 58.4 },
    coins: [
      { x: 55.6, y: 80.5 },
      { x: 59.6, y: 84 },
      { x: 64.4, y: 84.6 },
    ],
    // Far right: the jar lands in the middle of a laptop screen, left of the login card.
    anchor: "91% 70%",
    specks: 36,
    mouth: { x: 58, y: 65.5 },
    jar: { x: 58, y: 77 },
    coin: "4.4cqh",
    fall: 30,
  },
  phone: {
    src: "/auth-hero-phone.webp",
    ratio: 780 / 848,
    sun: { x: 53, y: 47.4 },
    arrow: { x: 79.1, y: 57 },
    coins: [
      { x: 45.5, y: 76 },
      { x: 53.2, y: 83 },
      { x: 64.5, y: 81.5 },
    ],
    anchor: "50% 60%",
    specks: 20,
    mouth: { x: 48.7, y: 63.5 },
    jar: { x: 48.7, y: 75 },
    coin: "8.4cqh",
    fall: 30,
  },
};

const SPECKS = [
  { x: 18, y: 78, d: 0, s: 5 },
  { x: 34, y: 70, d: 2.4, s: 4 },
  { x: 41, y: 84, d: 4.1, s: 6 },
  { x: 24, y: 64, d: 5.6, s: 3 },
  { x: 47, y: 74, d: 1.3, s: 4 },
  { x: 29, y: 88, d: 3.3, s: 3 },
];

type Drop = { id: number; dx: number; delay: number; size: number; spin: number };

/** How many coins each action drops, and how far apart. */
const PLAN: Record<HeroAction, { n: number; gap: number; spread: number }> = {
  tap: { n: 1, gap: 0, spread: 1.2 },
  type: { n: 0, gap: 0, spread: 0 },
  submit: { n: 3, gap: 0.12, spread: 2.2 },
  success: { n: 8, gap: 0.07, spread: 3.2 },
};

export function HeroPhoto({ variant, className = "" }: { variant: "wide" | "phone"; className?: string }) {
  const v = VARIANTS[variant];
  const [drops, setDrops] = useState<Drop[]>([]);
  const [glow, setGlow] = useState(0);
  const [sparkle, setSparkle] = useState(0);
  const nextId = useRef(1);

  useEffect(() => {
    const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const drop = (kind: HeroAction, override?: { n: number; gap: number; spread: number }) => {
      if (kind === "type") {
        if (!reduced) setSparkle((n) => n + 1);
        return;
      }
      const plan = override ?? PLAN[kind];
      const fresh: Drop[] = Array.from({ length: plan.n }, (_, i) => ({
        id: nextId.current++,
        dx: (Math.random() * 2 - 1) * plan.spread,
        delay: i * plan.gap,
        size: 0.85 + Math.random() * 0.3,
        spin: Math.random() < 0.5 ? -1 : 1,
      }));
      setDrops((d) => [...d.slice(-14), ...fresh]);
      if (kind === "success") setGlow((g) => g + 1);
      const ids = new Set(fresh.map((f) => f.id));
      window.setTimeout(() => setDrops((d) => d.filter((x) => !ids.has(x.id))), 1600 + plan.n * plan.gap * 1000);
    };
    const off = onHeroAction((kind) => drop(kind));
    // The jar keeps "saving" while the page is open: a little burst when the page opens, then one or
    // two coins every few seconds (slower, single coins with reduced motion).
    let beat = 0;
    const first = window.setTimeout(() => drop("tap", reduced ? PLAN.tap : { n: 3, gap: 0.16, spread: 1.6 }), 700);
    const idle = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      beat += 1;
      drop("tap", !reduced && beat % 3 === 0 ? { n: 2, gap: 0.2, spread: 1.4 } : PLAN.tap);
    }, reduced ? 5200 : 2400);
    return () => {
      off();
      window.clearTimeout(first);
      window.clearInterval(idle);
    };
  }, []);

  const [ax, ay] = v.anchor.split(" ").map((p) => parseFloat(p) / 100) as [number, number];
  const shift = v.specks;
  return (
    <div aria-hidden className={`pointer-events-none overflow-hidden ${className}`} style={{ containerType: "size" }}>
      <div
        className="dp-hero-box absolute"
        style={{
          aspectRatio: String(v.ratio),
          // Cover: at least as wide and as tall as the area (container units), anchored like
          // background-position.
          width: `max(100cqw, calc(100cqh * ${v.ratio}))`,
          left: `${ax * 100}%`,
          top: `${ay * 100}%`,
          translate: `-${ax * 100}% -${ay * 100}%`,
          ["--coin" as string]: v.coin,
          transformOrigin: `${v.coins[1]!.x}% ${v.coins[1]!.y}%`,
        }}
      >
        <img src={v.src} alt="" decoding="async" fetchPriority="high" className="dp-auth-photo absolute inset-0 size-full object-cover" />
        <span className="dp-hero-sun" style={{ left: `${v.sun.x}%`, top: `${v.sun.y}%` }} />
        <span className="dp-hero-tip" style={{ left: `${v.arrow.x}%`, top: `${v.arrow.y}%` }} />
        {v.coins.map((c, i) => (
          <span key={i} className="dp-hero-glint" style={{ left: `${c.x}%`, top: `${c.y}%`, animationDelay: `${i * 1.1}s` }} />
        ))}
        {/* Coins falling into the jar: a column from above the jar down to its open top. */}
        <span className="dp-hero-chute" style={{ left: `${v.mouth.x}%`, top: `${v.mouth.y - v.fall}%`, height: `${v.fall}%` }}>
          {drops.map((d) => (
            <span key={d.id} className="dp-hero-drop" style={{ left: `calc(var(--coin) * ${d.dx.toFixed(2)} * 0.45)`, animationDelay: `${d.delay}s` }}>
              <span className="dp-hero-coin" style={{ scale: String(d.size), ["--spin" as string]: d.spin }} />
            </span>
          ))}
        </span>
        {drops.map((d) => (
          <span key={`p${d.id}`} className="dp-hero-plink" style={{ left: `${v.mouth.x}%`, top: `${v.mouth.y}%`, animationDelay: `${d.delay + 0.82}s` }} />
        ))}
        {/* Each coin that lands lights the jar up a little. */}
        {drops.map((d) => (
          <span key={`c${d.id}`} className="dp-hero-catch" style={{ left: `${v.jar.x}%`, top: `${v.jar.y}%`, animationDelay: `${d.delay + 0.85}s` }} />
        ))}
        {glow > 0 && <span key={glow} className="dp-hero-jarglow" style={{ left: `${v.jar.x}%`, top: `${v.jar.y}%` }} />}
        {sparkle > 0 &&
          v.coins.map((c, i) => (
            <span
              key={`k${sparkle}-${i}`}
              className="dp-hero-glint dp-hero-glint-once"
              style={{ left: `${c.x + (i - 1) * 0.6}%`, top: `${c.y - 2}%`, animationDelay: `${i * 0.08}s` }}
            />
          ))}
        {SPECKS.map((p, i) => (
          <span
            key={`s${i}`}
            className="dp-hero-speck"
            style={{ left: `${p.x + shift}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${p.d}s` }}
          />
        ))}
      </div>
    </div>
  );
}
