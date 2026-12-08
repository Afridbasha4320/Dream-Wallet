/**
 * "External trip": the user tapped something that leaves the app on purpose for a moment
 * (camera or photo picker, share sheet, UPI app, WhatsApp, email). App Lock must not lock
 * for that round trip, or the photo / payment comes back to a locked screen (founder bug
 * 2026-12-08: Scan bill with App Lock on locked the app and the unlock failed).
 */
let markedAt = 0;

/** Call right before opening something outside the app. Valid for 15 s. */
export function markExternalTrip() {
  markedAt = Date.now();
}

/** True (once) when a trip was marked in the last 15 s. */
export function takeExternalTrip(): boolean {
  const ok = Date.now() - markedAt < 15_000;
  markedAt = 0;
  return ok;
}

/** True when a click should count as a trip: file inputs, non-web links (upi:, mailto:, tel:), wa.me, [data-external-trip]. */
export function isTripTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLInputElement && target.type === "file") return true;
  if (target.closest("[data-external-trip]")) return true;
  const a = target.closest("a[href]");
  if (!a) return false;
  const href = a.getAttribute("href") || "";
  return /^(upi|mailto|tel|sms|intent|whatsapp|tez|phonepe|paytmmp):/i.test(href) || /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href);
}

let shareWrapped = false;
/** navigator.share opens the system share sheet: mark a trip every time it is called. */
export function wrapShareOnce() {
  if (shareWrapped || typeof navigator === "undefined" || typeof navigator.share !== "function") return;
  shareWrapped = true;
  const original = navigator.share.bind(navigator);
  try {
    navigator.share = (data?: ShareData) => {
      markExternalTrip();
      return original(data);
    };
  } catch {
    /* read-only in this browser: the share sheet then locks like before */
  }
}
