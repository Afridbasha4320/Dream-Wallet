import { getToken, onMessage } from "firebase/messaging";
import { doc, setDoc, deleteDoc, collection, getDocs } from "firebase/firestore";
import { firebaseMessaging, firebaseDb } from "./firebase";
import { toast } from "sonner";
import { router } from "@/main";
import { t } from "./i18n";
import { Capacitor } from "@capacitor/core";

// Define the preferences interface
export interface NotificationPreferences {
  expenseReminders: boolean;
  incomeReminders: boolean;
  familyActivity: boolean;
  monthlySummary: boolean;
}

export const defaultPreferences: NotificationPreferences = {
  expenseReminders: true,
  incomeReminders: true,
  familyActivity: true,
  monthlySummary: true,
};

/** A stable id for this browser/app install (tokens rotate; the device does not). */
function deviceId(): string {
  try {
    let id = localStorage.getItem("dp-device-id");
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem("dp-device-id", id);
    }
    return id;
  } catch {
    return "";
  }
}

/**
 * Saves this device's token and removes this device's older tokens, so one phone gets
 * each push once (an old rotated token kept next to the new one sent every push twice).
 * Older saves without a device id are matched by the same browser (user agent).
 */
async function saveDeviceToken(uid: string, token: string, extra: Record<string, unknown>) {
  const dev = deviceId();
  await setDoc(
    doc(firebaseDb(), `users/${uid}/fcmTokens`, token),
    {
      token,
      deviceId: dev,
      devicePlatform: navigator.platform,
      userAgent: navigator.userAgent,
      updatedAt: new Date().toISOString(),
      ...extra,
    },
    { merge: true },
  );
  try {
    const all = await getDocs(collection(firebaseDb(), `users/${uid}/fcmTokens`));
    await Promise.all(
      all.docs
        .filter((d) => d.id !== token)
        .filter((d) => {
          const x = d.data();
          return (dev && x.deviceId === dev) || (!x.deviceId && x.userAgent === navigator.userAgent);
        })
        .map((d) => deleteDoc(d.ref)),
    );
  } catch (e) {
    console.warn("old token cleanup skipped", e);
  }
}

/** Why the last enablePush failed (shown in the Settings error toast). */
let lastPushError = "";

/** Gets this device's FCM token and saves it for the user (permission must already be granted). */
async function registerDeviceToken(uid: string, preferences: NotificationPreferences): Promise<boolean> {
  const messaging = await firebaseMessaging();
  if (!messaging) {
    lastPushError = t("Firebase Messaging is not supported on this browser.");
    return false;
  }
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await navigator.serviceWorker.ready;
  } catch (e) {
    console.error("Error waiting for service worker:", e);
  }
  if (!registration) {
    lastPushError = t("Service worker not found. Please refresh the page and try again.");
    return false;
  }
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    console.error("Missing VITE_FIREBASE_VAPID_KEY in .env");
    lastPushError = t("Missing VAPID key configuration.");
    return false;
  }
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) {
    lastPushError = t("Failed to generate notification token.");
    return false;
  }
  await saveDeviceToken(uid, token, { createdAt: new Date().toISOString(), preferences });
  try {
    localStorage.setItem(`dp-push-token-v2-${uid}`, new Date().toISOString().slice(0, 10));
  } catch {
    /* ignore */
  }
  return true;
}

export type EnablePushResult = PushStatus | "dismissed" | "native" | "error";

/**
 * Turns push on for this device with the phone's / browser's OWN permission popup (the app
 * shows no popup of its own first). Call it straight from a tap: browsers show the popup only
 * for a real user action, so nothing is awaited before Notification.requestPermission runs.
 * - granted: FCM token registered and saved for the user ("granted")
 * - blocked earlier: never asks again ("denied"); the caller may show the Settings help
 * - iPhone outside the installed app / old browsers: "ios-install" / "unsupported"
 * No toasts here: the caller decides what (if anything) to show.
 */
export async function enablePush(uid: string, preferences: NotificationPreferences = defaultPreferences): Promise<EnablePushResult> {
  lastPushError = "";
  if (Capacitor.isNativePlatform()) return "native";
  const status = pushStatus();
  if (status === "unsupported" || status === "ios-install" || status === "denied") return status;
  try {
    let permission: NotificationPermission = Notification.permission;
    if (permission === "default") {
      // Old Safari only has the callback form; new browsers return a promise.
      permission = await new Promise<NotificationPermission>((resolve, reject) => {
        const promise = Notification.requestPermission((result) => resolve(result));
        if (promise) promise.then(resolve).catch(reject);
      });
    }
    if (permission === "denied") return "denied";
    if (permission !== "granted") return "dismissed";
    return (await registerDeviceToken(uid, preferences)) ? "granted" : "error";
  } catch (error: any) {
    console.error("Error getting notification permission or token", error);
    lastPushError = error?.message || t("Unknown error");
    return "error";
  }
}

/** Settings switch: same as enablePush, with a short message when it can't be turned on. */
export async function requestNotificationPermissionAndSaveToken(uid: string, preferences: NotificationPreferences = defaultPreferences) {
  const result = await enablePush(uid, preferences);
  if (result === "granted") return true;
  const help = pushHelp(result);
  if (help) toast.error(help);
  else if (result === "error") toast.error(t("Failed to enable notifications: {error}", { error: lastPushError || t("Unknown error") }));
  return false;
}

/** The one-line help for a device that can't get notifications right now (or ""). */
export function pushHelp(status: EnablePushResult): string {
  switch (status) {
    case "denied":
      return t("Notifications are blocked. Turn them on in your phone's Settings > Notifications > DreamPocket (or the browser's site settings).");
    case "ios-install":
      return t("On iPhone, notifications work in the installed app: tap Share > Add to Home Screen, then open DreamPocket from your Home Screen.");
    case "unsupported":
      return t("This browser can't show notifications. Install the app on your phone to get them.");
    case "native":
      return t("Web push is not supported in the native app yet. Please use the website.");
    default:
      return "";
  }
}

export async function disableNotifications(uid: string) {
  try {
    const messaging = await firebaseMessaging();
    if (!messaging) return;
    
    const registration = await navigator.serviceWorker.getRegistration();
    const token = await getToken(messaging, { 
      vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: registration,
    });

    if (token) {
      // Delete the token from Firestore
      const tokenDocRef = doc(firebaseDb(), `users/${uid}/fcmTokens`, token);
      await deleteDoc(tokenDocRef);
    }
  } catch (error) {
    console.error("Error disabling notifications", error);
  }
}

export async function setupForegroundMessageListener(uid?: string) {
  const messaging = await firebaseMessaging();
  if (!messaging) return () => {};

  return onMessage(messaging, async (payload) => {
    console.log("Received foreground message:", payload);
    const title = payload.notification?.title || "New Notification";
    const body = payload.notification?.body || "";
    const url = payload.data?.url || "";
    // The server already saved its own notifications to the inbox (data.stored = "1").
    const alreadyStored = payload.data?.stored === "1";
    
    // The stored copy keeps the English fallback title; only the toast is translated.
    toast(payload.notification?.title || t("New Notification"), {
      description: body,
      action: url ? {
        label: t("View"),
        onClick: () => {
          router.navigate({ to: url });
        }
      } : undefined
    });

    if (uid && !alreadyStored) {
      const { addNotificationHistory } = await import("./notificationHistory");
      await addNotificationHistory(uid, {
        title,
        body,
        type: "system",
        read: false,
        route: url || undefined,
        data: payload.data,
        createdAt: new Date().toISOString()
      });
    }
  });
}

/* ---------------------------------------------------------- push status */

export type PushStatus = "unsupported" | "ios-install" | "default" | "granted" | "denied";

const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);

/** What the "Allow notifications" step can do on this device. */
export function pushStatus(): PushStatus {
  if (typeof window === "undefined") return "unsupported";
  // iPhone/iPad: web push works only in the app added to the Home Screen (iOS 16.4+).
  if (isIOS() && !isStandalone()) return "ios-install";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  return Notification.permission as PushStatus;
}

/**
 * Keeps this device's push token saved while permission is granted (tokens rotate; the
 * cron only reaches saved tokens). Silent, at most once a day per device.
 */
export async function refreshPushToken(uid: string) {
  try {
    if (pushStatus() !== "granted") return;
    // v2: re-save once with a device id so the old duplicate tokens are cleaned up.
    const key = `dp-push-token-v2-${uid}`;
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key) === today) return;
    const messaging = await firebaseMessaging();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!messaging || !vapidKey) return;
    const registration = await navigator.serviceWorker.ready;
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
    if (!token) return;
    await saveDeviceToken(uid, token, {});
    localStorage.setItem(key, today);
  } catch (e) {
    console.warn("push token refresh skipped", e);
  }
}

/** India-time slot that is due now (same hours as api/cron/notify.ts). */
function dueSlot(): string | null {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  const h = d.getUTCHours();
  const slot = h >= 21 ? "night" : h >= 17 ? "evening" : h >= 13 ? "midday" : h >= 9 ? "morning" : null;
  return slot ? `${d.toISOString().slice(0, 10)}_${slot}` : null;
}

/**
 * Backup trigger for the day's notification slots: the first app open after a slot is due
 * starts it (the server runs each slot once for everyone, so extra pings send nothing).
 */
export function kickNotificationSlot() {
  try {
    const run = dueSlot();
    if (!run || localStorage.getItem("dp-slot-kick") === run) return;
    localStorage.setItem("dp-slot-kick", run);
    void fetch("/api/cron/notify?run=app", { keepalive: true }).catch(() => {});
  } catch {
    /* storage blocked: skip */
  }
}
