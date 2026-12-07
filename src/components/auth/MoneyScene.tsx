import { useId } from "react";

/**
 * The sign-in hero: a glass jar on a rock, coins dropping in, a plant growing out of it,
 * a rising bar chart and a glowing trend line. Pure SVG + CSS keyframes (styles.css,
 * "Auth screens" block). Every element's resting style is its final look; the keyframes
 * only animate FROM hidden, so with reduced motion everything simply shows, fully grown.
 */

/** Coins inside the jar, bottom row first: [x, y, tilt]. */
const JAR_COINS: [number, number, number][] = [
  [196, 384, -4], [232, 386, 3], [268, 385, -2], [302, 383, 5],
  [206, 372, 6], [244, 373, -5], [282, 371, 2], [312, 368, -8],
  [192, 360, -10], [226, 360, 4], [262, 358, -3], [296, 356, 7],
  [210, 346, 3], [246, 344, -6], [284, 343, 5],
  [198, 333, 8], [232, 330, -3], [268, 329, 4], [304, 331, -9],
  [220, 318, -5], [256, 315, 3], [290, 317, -4],
];

/** Coin stacks beside the jar on the rock: [x, base y, coins]. */
const STACKS: [number, number, number][] = [
  [362, 404, 7],
  [404, 410, 4],
];

const BARS = [
  { x: 342, h: 70 },
  { x: 378, h: 104 },
  { x: 414, h: 146 },
  { x: 450, h: 196 },
  { x: 486, h: 252 },
];

function Coin({ rx = 22, top }: { rx?: number; top: string }) {
  const ry = rx * 0.3;
  return (
    <>
      <ellipse cy={ry * 0.75} rx={rx} ry={ry} fill="#a8741a" />
      <rect x={-rx} y={0} width={rx * 2} height={ry * 0.75} fill="#c48a1e" />
      <ellipse rx={rx} ry={ry} fill={top} stroke="#b07d1d" strokeWidth={1} />
      <ellipse rx={rx * 0.68} ry={ry * 0.62} fill="none" stroke="#fff3c4" strokeOpacity={0.55} strokeWidth={1} />
    </>
  );
}

export function MoneyScene({ className = "" }: { className?: string }) {
  // The phone and laptop layouts each render a scene: ids must be unique per copy, or the
  // gradients resolve to the hidden copy and never paint.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${name}-${uid}`;
  const url = (name: string) => `url(#${name}-${uid})`;
  return (
    <svg
      viewBox="0 0 560 470"
      className={`dp-scene overflow-visible ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={id("dp-sun")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fffbe8" stopOpacity="1" />
          <stop offset="0.25" stopColor="#ffe2a8" stopOpacity="0.85" />
          <stop offset="0.6" stopColor="#ffc6a0" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffc6a0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("dp-coin-top")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0a8" />
          <stop offset="0.45" stopColor="#f6c445" />
          <stop offset="1" stopColor="#d99a22" />
        </linearGradient>
        <linearGradient id={id("dp-glass")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="0.18" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="0.9" stopColor="#ffffff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={id("dp-rock")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8d8399" />
          <stop offset="0.25" stopColor="#5c536b" />
          <stop offset="1" stopColor="#262033" />
        </linearGradient>
        <linearGradient id={id("dp-leaf")} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2f8f3e" />
          <stop offset="0.6" stopColor="#5cc24f" />
          <stop offset="1" stopColor="#a6e46a" />
        </linearGradient>
        <linearGradient id={id("dp-bar")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={id("dp-trend")} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.2" />
          <stop offset="0.5" stopColor="#fff6dc" />
          <stop offset="1" stopColor="#ffd77a" />
        </linearGradient>
        <filter id={id("dp-glow")} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={id("dp-jar-inside")}>
          <path d="M196 196 C196 204 176 208 174 226 L174 372 C174 386 186 392 202 392 L298 392 C314 392 326 386 326 372 L326 226 C324 208 304 204 304 196 Z" />
        </clipPath>
      </defs>

      {/* Warm sunrise glow behind the jar */}
      <circle className="dp-sun" cx="228" cy="150" r="170" fill={url("dp-sun")} />

      {/* Rising bars */}
      {BARS.map((b, i) => (
        <rect
          key={b.x}
          className="dp-bar"
          style={{ animationDelay: `${300 + i * 110}ms` }}
          x={b.x}
          y={398 - b.h}
          width={26}
          height={b.h}
          rx={7}
          fill={url("dp-bar")}
          stroke="#ffffff"
          strokeOpacity={0.55}
        />
      ))}

      {/* Glowing trend line with arrow head */}
      <g filter={url("dp-glow")}>
        <path
          className="dp-trend"
          pathLength={1}
          d="M14 420 L96 372 L146 386 L214 316 L282 336 L360 250 L404 266 L506 150"
          fill="none"
          stroke={url("dp-trend")}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path className="dp-arrow" d="M488 148 L512 144 L506 168" fill="none" stroke="#ffd77a" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Rock */}
      <path
        d="M30 470 C44 436 82 418 128 412 C160 400 204 396 238 400 C272 392 330 392 372 402 C420 404 470 418 500 438 C520 450 532 460 536 470 Z"
        fill={url("dp-rock")}
      />
      <path d="M128 412 C160 400 204 396 238 400 C272 392 330 392 372 402" fill="none" stroke="#c9bfd6" strokeOpacity={0.55} strokeWidth={2} strokeLinecap="round" />
      <ellipse cx="96" cy="432" rx="24" ry="6" fill="#5d8a3c" opacity={0.85} />
      <ellipse cx="470" cy="436" rx="18" ry="5" fill="#5d8a3c" opacity={0.8} />
      {/* Shadow under the jar */}
      <ellipse cx="252" cy="400" rx="92" ry="9" fill="#1c1626" opacity={0.45} />

      {/* Coin stacks on the rock */}
      {STACKS.map(([x, base, n], s) =>
        Array.from({ length: n }, (_, i) => (
          <g key={`${s}-${i}`} transform={`translate(${x} ${base - i * 6.5})`}>
            <g className="dp-coin-drop" style={{ animationDelay: `${900 + s * 260 + i * 90}ms` }}>
              <Coin rx={17} top={url("dp-coin-top")} />
            </g>
          </g>
        )),
      )}

      {/* Plant (behind the jar's front glass) */}
      <g className="dp-plant">
        <path
          className="dp-stem"
          pathLength={1}
          d="M250 322 C246 280 258 240 250 196 C246 168 252 140 256 112"
          fill="none"
          stroke="#3f9a3b"
          strokeWidth={5}
          strokeLinecap="round"
        />
        <g transform="translate(250 176)">
          <g className="dp-leaf" style={{ animationDelay: "1650ms" }}>
            <path d="M0 0 C-14 -34 -54 -50 -92 -40 C-74 -8 -36 6 0 0 Z" fill={url("dp-leaf")} />
            <path d="M0 0 C-30 -14 -58 -28 -86 -38" fill="none" stroke="#e8ffd0" strokeOpacity={0.6} strokeWidth={1.4} />
          </g>
        </g>
        <g transform="translate(253 146)">
          <g className="dp-leaf" style={{ animationDelay: "1850ms" }}>
            <path d="M0 0 C12 -36 50 -56 92 -50 C78 -14 38 6 0 0 Z" fill={url("dp-leaf")} />
            <path d="M0 0 C28 -16 58 -36 86 -48" fill="none" stroke="#e8ffd0" strokeOpacity={0.6} strokeWidth={1.4} />
          </g>
        </g>
        <g transform="translate(256 114)">
          <g className="dp-leaf" style={{ animationDelay: "2050ms" }}>
            <path d="M0 0 C-10 -18 -6 -40 8 -54 C20 -36 16 -14 0 0 Z" fill={url("dp-leaf")} />
          </g>
        </g>
      </g>

      {/* Coins inside the jar */}
      <g clipPath={url("dp-jar-inside")}>
        {JAR_COINS.map(([x, y, r], i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
            <g className="dp-coin-fall" style={{ animationDelay: `${200 + i * 55}ms` }}>
              <Coin top={url("dp-coin-top")} />
            </g>
          </g>
        ))}
      </g>

      {/* Glass jar */}
      <path
        d="M192 168 L192 192 C192 200 170 204 168 222 L168 372 C168 390 182 398 200 398 L300 398 C318 398 332 390 332 372 L332 222 C330 204 308 200 308 192 L308 168 Z"
        fill={url("dp-glass")}
        stroke="#ffffff"
        strokeOpacity={0.85}
        strokeWidth={2}
      />
      <path d="M194 178 L306 178 M194 186 L306 186" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1.5} />
      <ellipse cx="250" cy="168" rx="58" ry="9" fill="#ffffff" fillOpacity={0.18} stroke="#ffffff" strokeOpacity={0.9} strokeWidth={2} />
      <rect x="180" y="232" width="8" height="128" rx="4" fill="#ffffff" opacity={0.6} />
      <rect x="194" y="240" width="3" height="70" rx="1.5" fill="#ffffff" opacity={0.45} />
      <rect x="314" y="236" width="5" height="96" rx="2.5" fill="#ffffff" opacity={0.35} />

      {/* Coins floating up out of the jar, on a loop */}
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${226 + i * 26} 150)`}>
          <g className="dp-coin-float" style={{ animationDelay: `${3000 + i * 1300}ms` }}>
            <circle r="9" fill={url("dp-coin-top")} stroke="#b07d1d" />
            <text y="4" textAnchor="middle" fontSize="11" fontWeight="700" fill="#8a5a0c">₹</text>
          </g>
        </g>
      ))}

      {/* Sparkles */}
      {[
        [170, 120, 0],
        [332, 96, 900],
        [380, 190, 1700],
        [140, 250, 2500],
      ].map(([x, y, d]) => (
        <g key={`${x}`} transform={`translate(${x} ${y})`}>
          <path
            className="dp-sparkle"
            style={{ animationDelay: `${2400 + d}ms` }}
            d="M0 -9 C1 -2 2 -1 9 0 C2 1 1 2 0 9 C-1 2 -2 1 -9 0 C-2 -1 -1 -2 0 -9 Z"
            fill="#fffbe6"
          />
        </g>
      ))}
    </svg>
  );
}
