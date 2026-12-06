import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCircle2, Fingerprint, Sparkles } from "lucide-react";

import { boot } from "@/lib/boot";
import { fetchUserDoc, updateUserDoc } from "@/lib/data";
import { pushStatus, requestNotificationPermissionAndSaveToken, type PushStatus } from "@/lib/notifications";
import { isMobileOrTablet, useAppLock } from "@/components/AppLockProvider";
import { t, tk } from "@/lib/i18n";

/**
 * First-run guided tour on Home: spotlights the main features, then asks for notification
 * permission (the phone's own Allow popup needs a tap, so the step has a button) and ends with
 * turning on App Lock. Shown once per user (localStorage + users/{uid}.tourDoneAt).
 */

type Step = { id: string; target?: string; title: string; body: string; kind?: "notify" | "applock" };

const STEPS: Step[] = [
  { id: "welcome", title: tk("Welcome to DreamPocket"), body: tk("A one-minute tour of what you can do here. You can skip it anytime.") },
  { id: "add", target: "add", title: tk("Add an expense"), body: tk("Tap + to record what you spend. It takes 10 seconds, and you can attach a photo of the bill.") },
  { id: "summary", target: "summary", title: tk("Your month at a glance"), body: tk("Balance, income and spending for this month. Tap the eye to hide the amounts.") },
  { id: "budget", target: "budget", title: tk("Set a monthly budget"), body: tk("Pick a limit for the month. DreamPocket warns you at 80% and 100%.") },
  { id: "family", target: "family", title: tk("Budget together with family"), body: tk("Create a family group, invite people with a WhatsApp link, and track spending together.") },
  { id: "dreamai", target: "dreamai", title: tk("Ask Dream AI"), body: tk("Ask in plain words, like \"How much did I spend on food this month?\"") },
  { id: "notify", target: "bell", kind: "notify", title: tk("Turn on notifications"), body: tk("Get budget alerts, daily money tips and family invites on your phone.") },
  { id: "applock", kind: "applock", title: tk("Protect your money with App Lock"), body: tk("Lock DreamPocket with your fingerprint, face or phone screen lock, so only you can open it.") },
];

const doneKey = (uid: string) => `dp-tour-v1-${uid}`;

export function WelcomeTour({ uid }: { uid: string }) {
  const introVisible = useSyncExternalStore(boot.subscribe, boot.introVisible, () => false);
  const { isLocked } = useAppLock();
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);

  // Decide once whether this user still needs the tour.
  useEffect(() => {
    let live = true;
    try {
      if (localStorage.getItem(doneKey(uid))) return;
    } catch {
      /* storage blocked: fall back to the account flag */
    }
    fetchUserDoc(uid)
      .then((d) => {
        if (!live) return;
        if (d?.["tourDoneAt"]) {
          try {
            localStorage.setItem(doneKey(uid), "1");
          } catch {
            /* ignore */
          }
          return;
        }
        setReady(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);

  // Start only after the launch splash is gone and the app is unlocked.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!ready || started || introVisible || isLocked) return;
    const t = window.setTimeout(() => setStarted(true), 700);
    return () => window.clearTimeout(t);
  }, [ready, started, introVisible, isLocked]);

  function finish() {
    setStarted(false);
    setReady(false);
    try {
      localStorage.setItem(doneKey(uid), "1");
    } catch {
      /* ignore */
    }
    void updateUserDoc(uid, { tourDoneAt: new Date().toISOString() }).catch(() => {});
  }

  if (!started) return null;
  const step = STEPS[index]!;
  const next = () => (index < STEPS.length - 1 ? setIndex(index + 1) : finish());
  // Skipping the feature tour still offers the two settings that matter (notifications, App Lock).
  const skip = () => setIndex(STEPS.findIndex((s) => s.id === "notify"));

  return createPortal(
    <TourOverlay key={step.id} step={step} index={index} total={STEPS.length} onNext={next} onSkip={skip} onFinish={finish} uid={uid} />,
    document.body,
  );
}

/* ----------------------------------------------------------------- overlay */

type Rect = { top: number; left: number; width: number; height: number };

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`));
  return all.find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  }) ?? null;
}

function TourOverlay({
  step,
  index,
  total,
  onNext,
  onSkip,
  onFinish,
  uid,
}: {
  step: Step;
  index: number;
  total: number;
  onNext: () => void;
  onSkip: () => void;
  onFinish: () => void;
  uid: string;
}) {
  const [rect, setRect] = useState<Rect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // Each step (the overlay is keyed per step) moves focus to its card once.
  useEffect(() => cardRef.current?.focus({ preventScroll: true }), []);

  useLayoutEffect(() => {
    const el = findTarget(step.target);
    if (!el) {
      setRect(null);
      return;
    }
    const pos = getComputedStyle(el).position;
    if (pos !== "fixed" && !el.closest(".fixed")) el.scrollIntoView({ block: "center", behavior: "smooth" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    const t1 = window.setTimeout(measure, 380);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [step.target]);

  const pad = 8;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const hole = rect && {
    top: rect.top - pad,
    left: rect.left - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  };
  const below = hole ? hole.top + hole.height + 14 : 0;
  const placeBelow = hole ? hole.top + hole.height / 2 < vh / 2 : false;
  const last = index === total - 1;
  const special = step.kind === "notify" || step.kind === "applock";

  return (
    <div className="fixed inset-0 z-[400] font-[Inter,ui-sans-serif,system-ui,sans-serif]" role="dialog" aria-modal="true" aria-labelledby="dp-tour-title">
      {hole ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-[22px] ring-2 ring-white/90 transition-[top,left,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ ...hole, boxShadow: "0 0 0 9999px rgb(8 10 18 / 0.66)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[rgb(8_10_18/0.66)] backdrop-blur-[2px]" />
      )}

      <div
        tabIndex={-1}
        ref={cardRef}
        className="tour-card absolute outline-none left-1/2 w-[min(360px,calc(100vw-32px))] -translate-x-1/2 rounded-[24px] bg-white p-5 text-[#14151a] shadow-[0_24px_60px_-20px_rgb(0_0_0/0.55)] dark:bg-[#1c1c1f] dark:text-white"
        style={
          hole
            ? placeBelow
              ? { top: Math.min(below, vh - 280) }
              : { bottom: Math.max(vh - hole.top + 14, 16) }
            : { top: "50%", translate: "-50% -50%" }
        }
      >
        <div className="flex items-center justify-between">
          <span className="num text-[12px] font-medium text-[#6b6f7b] dark:text-white/50">
            {t("{n} of {total}", { n: index + 1, total })}
          </span>
          {!special && (
            <button type="button" onClick={onSkip} className="-mr-2 h-8 rounded-full px-3 text-[13px] font-medium text-[#6b6f7b] hover:bg-black/5 dark:text-white/60 dark:hover:bg-white/10">
              {t("Skip tour")}
            </button>
          )}
        </div>
        {step.id === "welcome" && (
          <span className="mt-3 grid size-12 place-items-center rounded-2xl bg-[#e3f8f0] text-[#0a8a5f] dark:bg-[#10b981]/15">
            <Sparkles className="size-6" />
          </span>
        )}
        <h2 id="dp-tour-title" className="mt-2.5 text-[19px] font-semibold tracking-[-0.01em]">
          {t(step.title)}
        </h2>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#3f434d] dark:text-white/75">{t(step.body)}</p>

        {step.kind === "notify" ? (
          <NotifyActions uid={uid} onDone={onNext} />
        ) : step.kind === "applock" ? (
          <AppLockActions onDone={onFinish} />
        ) : (
          <div className="mt-4 flex items-center justify-between gap-3">
            <Dots index={index} total={total} />
            <button
              type="button"
              onClick={onNext}
              className="h-11 rounded-full bg-[#0a8a5f] px-6 outline-none focus-visible:ring-4 focus-visible:ring-[#0a8a5f]/25 text-[15px] font-semibold text-white transition-[scale] active:scale-95"
            >
              {index === 0 ? t("Start") : last ? t("Done") : t("Next")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Dots({ index, total }: { index: number; total: number }) {
  return (
    <span className="flex gap-1.5" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-5 bg-[#0a8a5f]" : "w-1.5 bg-black/15 dark:bg-white/20"}`} />
      ))}
    </span>
  );
}

/** The phone's own Allow popup only opens from a tap, so this step has the button. */
function NotifyActions({ uid, onDone }: { uid: string; onDone: () => void }) {
  const [status, setStatus] = useState<PushStatus>(() => pushStatus());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Already allowed earlier: make sure this device's token is saved.
    if (status === "granted") void requestNotificationPermissionAndSaveToken(uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function allow() {
    setBusy(true);
    const ok = await requestNotificationPermissionAndSaveToken(uid);
    setBusy(false);
    setStatus(pushStatus());
    if (ok) window.setTimeout(onDone, 900);
  }

  const note: Partial<Record<PushStatus, string>> = {
    granted: t("Notifications are on for this device."),
    denied: t("Notifications are blocked. Turn them on in your phone's Settings > Notifications > DreamPocket (or the browser's site settings)."),
    "ios-install": t("On iPhone, notifications work in the installed app: tap Share > Add to Home Screen, then open DreamPocket from your Home Screen."),
    unsupported: t("This browser can't show notifications. Install the app on your phone to get them."),
  };

  return (
    <div className="mt-4">
      {status !== "default" && (
        <p className={`mb-3 flex gap-2 rounded-2xl px-3.5 py-3 text-[13.5px] leading-snug ${status === "granted" ? "bg-[#e3f8f0] text-[#05603f] dark:bg-[#10b981]/15 dark:text-[#6ee7b7]" : "bg-[#f3f4f7] text-[#3f434d] dark:bg-white/10 dark:text-white/75"}`}>
          {status === "granted" && <CheckCircle2 className="mt-px size-4 shrink-0" />}
          {note[status]}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {status === "default" && (
          <button
            type="button"
            disabled={busy}
            onClick={allow}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white transition-[scale] active:scale-[0.98] disabled:opacity-70"
          >
            <Bell className="size-[18px]" /> {busy ? t("Waiting for your phone…") : t("Allow notifications")}
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className={`h-11 rounded-full text-[14.5px] font-medium ${status === "granted" ? "bg-[#0a8a5f] font-semibold text-white" : "text-[#6b6f7b] hover:bg-black/5 dark:text-white/60 dark:hover:bg-white/10"}`}
        >
          {status === "granted" ? t("Next") : status === "default" ? t("Not now") : t("Next")}
        </button>
      </div>
    </div>
  );
}

function AppLockActions({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const { isBiometricSupported, isBiometricEnabled, setBiometricEnabled } = useAppLock();
  const [busy, setBusy] = useState(false);
  const canEnableHere = isMobileOrTablet() && isBiometricSupported;

  async function turnOn() {
    setBusy(true);
    const ok = await setBiometricEnabled(true).catch(() => false);
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      {isBiometricEnabled ? (
        <>
          <p className="flex gap-2 rounded-2xl bg-[#e3f8f0] px-3.5 py-3 text-[13.5px] text-[#05603f] dark:bg-[#10b981]/15 dark:text-[#6ee7b7]">
            <CheckCircle2 className="mt-px size-4 shrink-0" /> {t("App Lock is already on.")}
          </p>
          <button type="button" onClick={onDone} className="h-12 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white">
            {t("Finish")}
          </button>
        </>
      ) : canEnableHere ? (
        <button
          type="button"
          disabled={busy}
          onClick={turnOn}
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white transition-[scale] active:scale-[0.98] disabled:opacity-70"
        >
          <Fingerprint className="size-5" /> {busy ? t("Confirm on your phone…") : t("Turn on App Lock")}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            onDone();
            navigate({ to: "/settings", search: { view: "privacy" } });
          }}
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a8a5f] text-[15px] font-semibold text-white"
        >
          <Fingerprint className="size-5" /> {t("Open App Lock settings")}
        </button>
      )}
      {!isBiometricEnabled && (
        <button type="button" onClick={onDone} className="h-11 rounded-full text-[14.5px] font-medium text-[#6b6f7b] hover:bg-black/5 dark:text-white/60 dark:hover:bg-white/10">
          {t("Maybe later")}
        </button>
      )}
    </div>
  );
}
