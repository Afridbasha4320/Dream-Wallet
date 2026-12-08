/**
 * App update state + the "Update now" flow with a REAL progress number, and update reminders.
 *
 * PWAPrompt (the only place that registers the service worker) hands us the registration and the
 * `updateServiceWorker` function from vite-plugin-pwa. The What's New page reads the state with
 * useAppUpdate() and calls startUpdate().
 *
 * Progress is measured, never timed:
 *   1. /sw.js is fetched and the precache manifest that vite-plugin-pwa injected into it is parsed
 *      (every file of the new version: url + revision → workbox cache key).
 *   2. Download share (0-90 %) = manifest entries already present in the workbox precache cache /
 *      all entries. While the new worker is still installing we re-count every 300 ms.
 *   3. Activation share (90-100 %): the waiting worker's real state changes (activating → activated),
 *      then the page reloads into the new version (vite-plugin-pwa reloads on "controlling").
 * When the worker is already fully installed (the usual case), step 2 is 100 % at once, so the
 * ring moves straight up: it is never slowed down on purpose.
 */
import { useSyncExternalStore } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { firebaseDb, isFirebaseReady } from "./firebase";
import { t } from "./i18n";

export type UpdatePhase = "idle" | "downloading" | "ready" | "checking" | "activating" | "reloading" | "error";

export type UpdateState = {
  /** A new version is installed and waiting. */
  available: boolean;
  phase: UpdatePhase;
  /** 0..100, measured. */
  percent: number;
  /** Files of the new version already on this device / all files (null until measured). */
  done: number | null;
  total: number | null;
  error?: string;
};

let state: UpdateState = { available: false, phase: "idle", percent: 0, done: null, total: null };
const listeners = new Set<() => void>();
function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const snapshot = () => state;

export function useAppUpdate(): UpdateState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

let registration: ServiceWorkerRegistration | null = null;
let apply: ((reload?: boolean) => Promise<void>) | null = null;

/* ------------------------------------------------------------ manifest + counting */

type Manifest = { keys: string[]; hash: string };
let manifestCache: { at: number; value: Manifest } | null = null;

function hashText(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Parses the `[{url,revision}]` list workbox-build injected into sw.js into workbox cache keys. */
export function parsePrecacheManifest(text: string, origin: string): string[] {
  const keys: string[] = [];
  const str = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|null)`;
  const re = new RegExp(`\\{\\s*"?(url|revision)"?\\s*:\\s*${str}\\s*,\\s*"?(url|revision)"?\\s*:\\s*${str}\\s*\\}`, "g");
  const unq = (v: string) => (v === "null" ? null : (JSON.parse(v.startsWith("'") ? `"${v.slice(1, -1).replace(/"/g, '\\"')}"` : v) as string));
  for (const m of text.matchAll(re)) {
    if (m[1] === m[3]) continue;
    const url = unq(m[1] === "url" ? m[2] : m[4]);
    const revision = unq(m[1] === "revision" ? m[2] : m[4]);
    if (!url) continue;
    const u = new URL(url, origin + "/");
    if (revision) u.searchParams.set("__WB_REVISION__", revision);
    keys.push(u.href);
  }
  return [...new Set(keys)];
}

async function readManifest(force = false): Promise<Manifest | null> {
  if (!force && manifestCache && Date.now() - manifestCache.at < 60_000) return manifestCache.value;
  try {
    const url = registration?.waiting?.scriptURL || registration?.installing?.scriptURL || "/sw.js";
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const text = await res.text();
    const value = { keys: parsePrecacheManifest(text, location.origin), hash: hashText(text) };
    manifestCache = { at: Date.now(), value };
    return value;
  } catch {
    return null;
  }
}

async function countCached(keys: string[]): Promise<number> {
  if (!("caches" in window)) return 0;
  const names = (await caches.keys()).filter((n) => n.startsWith("workbox-precache"));
  const have = new Set<string>();
  for (const n of names) {
    const c = await caches.open(n);
    for (const r of await c.keys()) have.add(r.url);
  }
  return keys.filter((k) => have.has(k)).length;
}

async function measure(force = false) {
  const m = await readManifest(force);
  if (!m || m.keys.length === 0) return null;
  const done = await countCached(m.keys);
  return { done, total: m.keys.length };
}

/* ------------------------------------------------------------ wiring from PWAPrompt */

let polling: number | null = null;

function trackInstalling(w: ServiceWorker | null) {
  if (!w) return;
  if (!state.available && state.phase === "idle") set({ phase: "downloading", percent: 0 });
  const tick = async () => {
    const r = await measure(true);
    if (r && (state.phase === "downloading" || state.phase === "checking")) {
      set({ done: r.done, total: r.total, percent: Math.min(90, Math.floor((r.done / r.total) * 90)) });
    }
  };
  void tick();
  if (polling) window.clearInterval(polling);
  polling = window.setInterval(tick, 300);
  w.addEventListener("statechange", () => {
    if (w.state === "installed" || w.state === "redundant" || w.state === "activated") {
      if (polling) window.clearInterval(polling);
      polling = null;
      if (w.state === "redundant" && state.phase === "downloading") set({ phase: "idle", percent: 0 });
    }
  });
}

/** Called by PWAPrompt from onRegistered. */
export function bindRegistration(r: ServiceWorkerRegistration) {
  if (registration === r) return;
  registration = r;
  if (r.installing && navigator.serviceWorker.controller) trackInstalling(r.installing);
  r.addEventListener("updatefound", () => {
    // The very first install (no controller yet) is not an "update".
    if (navigator.serviceWorker.controller) trackInstalling(r.installing);
  });
}

/** Called by PWAPrompt whenever vite-plugin-pwa's needRefresh changes. */
export function setUpdateAvailable(available: boolean, applyFn?: (reload?: boolean) => Promise<void>) {
  if (applyFn) apply = applyFn;
  if (import.meta.env.DEV && demo) return;
  if (available && !state.available) {
    set({ available: true, phase: state.phase === "activating" || state.phase === "reloading" ? state.phase : "ready", percent: Math.max(state.percent, 90) });
    void measure().then((r) => r && state.phase === "ready" && set({ done: r.done, total: r.total }));
  } else if (!available && state.available && state.phase === "ready") {
    set({ available: false, phase: "idle", percent: 0 });
  }
}

/* ------------------------------------------------------------ Update now */

export async function startUpdate() {
  if (state.phase === "activating" || state.phase === "reloading" || state.phase === "checking") return;
  if (import.meta.env.DEV && demo) return demoRun();
  set({ phase: "checking", error: undefined, percent: 0 });
  try {
    // 1. Download share, measured from the cache.
    const r = await measure(true);
    if (r) set({ done: r.done, total: r.total, percent: Math.floor((r.done / r.total) * 90) });

    // Still downloading: follow it until it is installed.
    const inst = registration?.installing;
    if (inst) {
      await new Promise<void>((resolve) => {
        const id = window.setInterval(async () => {
          const m = await measure(true);
          if (m) set({ done: m.done, total: m.total, percent: Math.floor((m.done / m.total) * 90) });
          if (inst.state !== "installing") {
            window.clearInterval(id);
            resolve();
          }
        }, 300);
      });
    }
    const after = await measure(true);
    set({ percent: 90, ...(after ? { done: after.done, total: after.total } : {}) });

    // 2. Activation share, from the worker's real state.
    const waiting = registration?.waiting;
    set({ phase: "activating" });
    if (waiting) {
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activating") set({ percent: 95 });
        if (waiting.state === "activated") set({ percent: 100, phase: "reloading" });
      });
    }
    navigator.serviceWorker?.addEventListener("controllerchange", () => set({ percent: 100, phase: "reloading" }));
    if (apply) await apply(true);
    else if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
      navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload());
    } else {
      window.location.reload();
    }
  } catch (e) {
    set({ phase: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

/* ------------------------------------------------------------ reminders */

const FIRST_SEEN = "dp-update-seen:";
const INBOX_DONE = "dp-update-inbox:";
const PUSH_AT = "dp-update-push-at";
const REMIND_AFTER_MS = 30 * 60 * 1000;
const PUSH_EVERY_MS = 24 * 60 * 60 * 1000;

function ls(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
  return null;
}

/**
 * Reminds the user about a waiting update: one inbox note per version (create-once id) and a
 * system notification at most once a day (only when notifications are allowed). Runs when the
 * user taps "Later" (now = true) and on app open / every few minutes once the update has waited
 * 30 minutes. Everything opens /whats-new, where the Update now button is.
 */
export async function remindAboutUpdate(uid: string | null | undefined, now = false) {
  if (!state.available || state.phase !== "ready") return;
  const m = await readManifest();
  const version = m?.hash ?? "pending";
  const seenKey = FIRST_SEEN + version;
  const first = Number(ls(seenKey) || 0);
  if (!first) ls(seenKey, String(Date.now()));
  if (!now && (!first || Date.now() - first < REMIND_AFTER_MS)) return;

  const title = t("Update available");
  const body = t("A new version of Dream Pocket is ready. Open What's New and tap Update now.");

  if (uid && isFirebaseReady() && !ls(INBOX_DONE + version)) {
    try {
      const id = `update-${version}`;
      const ref = doc(firebaseDb(), `users/${uid}/notifications`, id);
      if (!(await getDoc(ref)).exists()) {
        await setDoc(ref, {
          id,
          title,
          body,
          type: "system",
          createdAt: new Date().toISOString(),
          read: false,
          route: "/whats-new",
          data: { kind: "app-update", version },
        });
      }
      ls(INBOX_DONE + version, "1");
    } catch {
      /* offline: tried again next time */
    }
  }

  // "Later" only leaves the inbox note; the system notification is for when the app is not in use.
  if (now) return;
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && registration) {
      const last = Number(ls(PUSH_AT) || 0);
      if (Date.now() - last >= PUSH_EVERY_MS) {
        await registration.showNotification(title, {
          body,
          icon: "/pwa-192x192.png",
          badge: "/notif/badge.png",
          tag: "dp-app-update",
          data: { url: "/whats-new" },
        });
        ls(PUSH_AT, String(Date.now()));
      }
    }
  } catch {
    /* not allowed here */
  }
}

/* ------------------------------------------------------------ dev preview (QA harness only) */

let demo = false;
if (import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("demoUpdate")) {
  demo = true;
  state = { available: true, phase: "ready", percent: 90, done: 48, total: 48 };
  const at = new URLSearchParams(location.search).get("demoUpdate");
  if (at && /^\d+$/.test(at)) state = { ...state, phase: "activating", percent: Number(at) };
}
async function demoRun() {
  set({ phase: "checking", percent: 0, done: 0, total: 48 });
  for (let d = 0; d <= 48; d += 6) {
    await new Promise((r) => setTimeout(r, 120));
    set({ done: d, percent: Math.floor((d / 48) * 90) });
  }
  set({ phase: "activating", percent: 95 });
}

/** Asks the browser to look for a new version now (the "Check for updates" button). */
export async function checkForUpdate(): Promise<"none" | "found" | "unsupported"> {
  if (import.meta.env.DEV && demo) return "found";
  if (!registration) return "unsupported";
  try {
    await registration.update();
  } catch {
    return "none";
  }
  return registration.installing || registration.waiting ? "found" : "none";
}
