import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { formatINR } from "@/lib/expense-utils";
import { t } from "@/lib/i18n";

/**
 * Purely visual money feedback.
 *  - income  → gold coins and notes rain into the wallet
 *  - expense → coins and notes fly out of the wallet
 *
 * Fire-and-forget: `playMoneyAnimation()` only dispatches a window event.
 * It never touches app state, data or navigation. The layer is mounted once
 * at the root, so it keeps playing across the route change after a save.
 */

type MoneyKind = "income" | "expense";
type MoneyDetail = { type: MoneyKind; amount: number };

const EVENT = "dp:money";
const DURATION = 2600;

export function playMoneyAnimation(detail: MoneyDetail) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<MoneyDetail>(EVENT, { detail }));
  } catch {
    /* visual only — never let this affect the app */
  }
}

type Piece = {
  id: number;
  kind: "coin" | "note";
  style: CSSProperties;
};

type Run = { id: number; type: MoneyKind; amount: number; pieces: Piece[] };

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function buildPieces(type: MoneyKind): Piece[] {
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const vw = typeof window !== "undefined" ? Math.min(window.innerWidth, 520) : 400;
  const pieces: Piece[] = [];
  const coinCount = 14;
  const noteCount = 3;

  for (let i = 0; i < coinCount + noteCount; i++) {
    const kind = i < coinCount ? "coin" : "note";
    const base = type === "expense" ? 480 : 0; // expense: let the wallet shake first
    const delay = base + (kind === "coin" ? i * 85 : 180 + (i - coinCount) * 260);
    let vars: Record<string, string>;
    if (type === "income") {
      const sx = rand(-vw * 0.45, vw * 0.45);
      vars = {
        "--sx": `${sx}px`,
        "--sy": `${-vh * 0.6 - rand(0, 120)}px`,
        "--mx": `${sx * 0.35}px`,
        "--my": `${-150 - rand(0, 40)}px`,
        "--ex": `${rand(-26, 26)}px`,
        "--ey": `${-14 + rand(-4, 6)}px`,
        "--rot": `${rand(-40, 40)}deg`,
      };
    } else {
      const dir = Math.random() > 0.5 ? 1 : -1;
      vars = {
        "--sx": `${rand(-18, 18)}px`,
        "--sy": `26px`,
        "--mx": `${dir * rand(50, vw * 0.32)}px`,
        "--my": `${-170 - rand(0, 90)}px`,
        "--ex": `${dir * rand(vw * 0.3, vw * 0.55)}px`,
        "--ey": `${vh * 0.55 + rand(0, 80)}px`,
        "--rot": `${dir * rand(120, 300)}deg`,
      };
    }
    pieces.push({
      id: i,
      kind,
      style: {
        ...(vars as CSSProperties),
        animationDelay: `${delay}ms`,
        animationDuration: `${kind === "coin" ? rand(820, 980) : 1250}ms`,
      },
    });
  }
  return pieces;
}

function CountUp({ value, duration = 1400 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{formatINR(shown)}</>;
}

function Coin() {
  return (
    <svg viewBox="0 0 64 64" className="dp-coin-face" aria-hidden>
      <defs>
        <radialGradient id="dpCoinG" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff7c2" />
          <stop offset="35%" stopColor="#fcd34d" />
          <stop offset="75%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </radialGradient>
        <linearGradient id="dpCoinRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#dpCoinRim)" />
      <circle cx="32" cy="32" r="26" fill="url(#dpCoinG)" />
      <circle cx="32" cy="32" r="21.5" fill="none" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="2 2.4" />
      <text x="32" y="41" textAnchor="middle" fontSize="24" fontWeight="800" fill="#92400e" fillOpacity="0.85" fontFamily="Poppins, system-ui, sans-serif">₹</text>
      <ellipse cx="24" cy="20" rx="9" ry="4.5" fill="#fff" opacity="0.45" transform="rotate(-30 24 20)" />
    </svg>
  );
}

function Note() {
  return (
    <svg viewBox="0 0 96 48" className="dp-note-face" aria-hidden>
      <defs>
        <linearGradient id="dpNoteG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#bbf7d0" />
          <stop offset="55%" stopColor="#6ee7b7" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="94" height="46" rx="6" fill="url(#dpNoteG)" stroke="#047857" strokeOpacity="0.5" />
      <rect x="6" y="6" width="84" height="36" rx="4" fill="none" stroke="#065f46" strokeOpacity="0.35" strokeDasharray="3 2" />
      <circle cx="48" cy="24" r="11" fill="#ecfdf5" fillOpacity="0.85" stroke="#047857" strokeOpacity="0.4" />
      <text x="48" y="29.5" textAnchor="middle" fontSize="14" fontWeight="800" fill="#065f46" fontFamily="Poppins, system-ui, sans-serif">₹</text>
      <circle cx="16" cy="24" r="4" fill="#065f46" fillOpacity="0.25" />
      <circle cx="80" cy="24" r="4" fill="#065f46" fillOpacity="0.25" />
    </svg>
  );
}

function WalletBack() {
  return (
    <svg viewBox="0 0 160 120" className="absolute inset-0 size-full" aria-hidden>
      <defs>
        <linearGradient id="dpWalletBack" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b5a48" />
          <stop offset="100%" stopColor="#053b30" />
        </linearGradient>
      </defs>
      {/* back panel */}
      <rect x="10" y="22" width="140" height="92" rx="16" fill="url(#dpWalletBack)" />
      {/* cards peeking out */}
      <rect x="28" y="10" width="62" height="40" rx="6" fill="#fbbf24" transform="rotate(-8 59 30)" />
      <rect x="52" y="8" width="62" height="40" rx="6" fill="#f8fafc" transform="rotate(6 83 28)" />
      <rect x="60" y="18" width="38" height="4" rx="2" fill="#cbd5e1" transform="rotate(6 83 28)" />
    </svg>
  );
}

function WalletFront() {
  return (
    <svg viewBox="0 0 160 120" className="absolute inset-0 size-full" aria-hidden>
      <defs>
        <linearGradient id="dpWalletFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#14a37f" />
          <stop offset="55%" stopColor="#0d7a5f" />
          <stop offset="100%" stopColor="#075443" />
        </linearGradient>
        <linearGradient id="dpWalletSheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* front pocket */}
      <path d="M8 46 Q8 38 16 38 H144 Q152 38 152 46 V104 Q152 116 140 116 H20 Q8 116 8 104 Z" fill="url(#dpWalletFront)" />
      <path d="M8 46 Q8 38 16 38 H144 Q152 38 152 46 V60 H8 Z" fill="url(#dpWalletSheen)" />
      {/* stitching */}
      <path d="M15 46 H145 V104 Q145 109 140 109 H20 Q15 109 15 104 Z" fill="none" stroke="#a7f3d0" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="4 3" />
      {/* clasp strap */}
      <path d="M112 62 H156 Q160 62 160 66 V86 Q160 90 156 90 H112 Q104 90 104 82 V70 Q104 62 112 62 Z" fill="#064e3b" />
      <circle cx="122" cy="76" r="6.5" fill="#fcd34d" stroke="#b45309" strokeWidth="1.5" />
      <circle cx="120.5" cy="74.5" r="2" fill="#fff" opacity="0.7" />
    </svg>
  );
}

export function MoneyAnimationLayer() {
  const [runs, setRuns] = useState<Run[]>([]);
  const idRef = useRef(0);

  useEffect(() => {
    const onMoney = (e: Event) => {
      const detail = (e as CustomEvent<MoneyDetail>).detail;
      if (!detail || !Number.isFinite(detail.amount)) return;
      const id = ++idRef.current;
      const run: Run = { id, type: detail.type, amount: Math.abs(detail.amount), pieces: buildPieces(detail.type) };
      // Only one at a time keeps it calm and professional.
      setRuns([run]);
      window.setTimeout(() => setRuns((r) => r.filter((x) => x.id !== id)), DURATION + 450);
    };
    window.addEventListener(EVENT, onMoney);
    return () => window.removeEventListener(EVENT, onMoney);
  }, []);

  if (typeof document === "undefined" || runs.length === 0) return null;

  return createPortal(
    <>
      {runs.map((run) => {
        const income = run.type === "income";
        return (
          <div
            key={run.id}
            className={`dp-money-stage ${income ? "is-income" : "is-expense"}`}
            role="status"
            aria-live="polite"
          >
            <div className="dp-money-backdrop" />
            <div className="dp-money-center">
              <div className="dp-money-glow" />

              {/* Amount pill */}
              <div className="dp-money-pill">
                <span className="dp-money-pill-label">{income ? t("Income added") : t("Expense recorded")}</span>
                <span className="dp-money-pill-amount">
                  {income ? "+" : "−"}
                  <CountUp value={run.amount} />
                </span>
              </div>

              {/* Wallet with coins layered between back and front pocket */}
              <div className="dp-wallet">
                <WalletBack />
                <div className="dp-money-pieces">
                  {run.pieces.map((p) => (
                    <div key={p.id} className={`dp-piece dp-piece-${p.kind}`} style={p.style}>
                      <div className="dp-piece-spin">{p.kind === "coin" ? <Coin /> : <Note />}</div>
                    </div>
                  ))}
                </div>
                <WalletFront />
              </div>

              {/* Sparkle burst when the wallet is filled */}
              {income && (
                <div className="dp-sparkles" aria-hidden>
                  {Array.from({ length: 10 }).map((_, i) => (
                    <span key={i} style={{ "--a": `${i * 36}deg` } as CSSProperties} />
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>,
    document.body,
  );
}
