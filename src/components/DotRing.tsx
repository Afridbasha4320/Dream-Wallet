import type { CSSProperties } from "react";

/**
 * Decorative "blooming dot rings" hero mark (inspired by the Apple account
 * pages): four concentric rings of 24 dots in a full-spectrum sweep that
 * bloom outward from the centre on mount, with the DreamPocket logo inside.
 * Pure presentation — no state, no data.
 */

// Hue sweep, clockwise from 12 o'clock (sampled reference palette).
const STOPS: [number, [number, number, number]][] = [
  [0, [155, 184, 180]],
  [30, [44, 183, 234]],
  [90, [78, 134, 238]],
  [135, [138, 92, 235]],
  [165, [195, 58, 224]],
  [190, [226, 47, 181]],
  [225, [236, 58, 122]],
  [255, [238, 77, 98]],
  [285, [242, 113, 106]],
  [315, [243, 154, 111]],
  [340, [232, 177, 122]],
  [360, [155, 184, 180]],
];

function colourAt(deg: number, whiten: number) {
  const d = ((deg % 360) + 360) % 360;
  let i = 0;
  while (i < STOPS.length - 2 && d > STOPS[i + 1][0]) i++;
  const [a, ca] = STOPS[i];
  const [b, cb] = STOPS[i + 1];
  const t = (d - a) / (b - a || 1);
  const mix = (k: number) => Math.round((ca[k] + (cb[k] - ca[k]) * t) * (1 - whiten) + 255 * whiten);
  return `rgb(${mix(0)} ${mix(1)} ${mix(2)})`;
}

// outer → inner
const RINGS = [
  { r: 140, dot: 9.5, whiten: 0 },
  { r: 117, dot: 8, whiten: 0.12 },
  { r: 95, dot: 6.4, whiten: 0.28 },
  { r: 75, dot: 5, whiten: 0.45 },
];
const PER_RING = 24;

export function DotRing({
  size = 280,
  className = "",
  variant = "bloom",
}: {
  size?: number;
  className?: string;
  /** "bloom": one-time bloom into place. "toward": looping loader, rings fly toward the viewer. */
  variant?: "bloom" | "toward";
}) {
  const dots: { cx: number; cy: number; r: number; fill: string; style: CSSProperties; ring: number }[] = [];
  RINGS.forEach((ring, ri) => {
    const offset = ri % 2 === 0 ? 0 : 7.5; // alternate rings are staggered half a step
    for (let k = 0; k < PER_RING; k++) {
      const deg = k * (360 / PER_RING) + offset;
      const rad = ((deg - 90) * Math.PI) / 180;
      const cx = 150 + ring.r * Math.cos(rad);
      const cy = 150 + ring.r * Math.sin(rad);
      const innerIndex = RINGS.length - 1 - ri; // inner rings bloom first
      dots.push({
        cx,
        cy,
        r: ring.dot,
        fill: colourAt(deg, ring.whiten),
        ring: ri,
        style: {
          // start pulled toward the centre
          ["--dx" as string]: `${(150 - cx) * 0.55}px`,
          ["--dy" as string]: `${(150 - cy) * 0.55}px`,
          animationDelay: `${180 + innerIndex * 90 + (deg / 360) * 160}ms`,
        },
      });
    }
  });

  if (variant === "toward") {
    return (
      <div className={`dp-dotring-toward relative ${className}`} style={{ width: size, height: size }} aria-hidden>
        <svg viewBox="0 0 300 300" className="absolute inset-0 size-full overflow-visible">
          {RINGS.map((_, ri) => (
            <g
              key={ri}
              className="dp-ring-wave"
              style={{
                animationDelay: `${-(ri * 1.25)}s`,
                // every ring starts on a clear circle (radius 66 of 300) around the logo, never over it
                ["--s0" as string]: String(66 / RINGS[ri].r),
              }}
            >
              {dots
                .filter((d) => d.ring === ri)
                .map((d, i) => (
                  <circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill={d.fill} />
                ))}
            </g>
          ))}
        </svg>
        <div className="dp-dotring-pulse absolute inset-0 grid place-items-center">
          <img src="/logo.png" alt="" className="object-contain" style={{ width: size * 0.2, height: size * 0.2 }} />
        </div>
      </div>
    );
  }

  return (
    <div className={`dp-dotring relative ${className}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 300 300" className="absolute inset-0 size-full overflow-visible">
        {dots.map((d, i) => (
          <circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill={d.fill} className="dp-dot" style={d.style} />
        ))}
      </svg>
      <div className="dp-dotring-logo absolute inset-0 grid place-items-center">
        <img src="/logo.png" alt="" className="object-contain" style={{ width: size * 0.26, height: size * 0.26 }} />
      </div>
    </div>
  );
}
