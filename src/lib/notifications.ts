import { getToken, onMessage } from "firebase/messaging";
import { doc, setDoc, deleteDoc, collection, getDocs } from "firebase/firestore";
import { firebaseMessaging, firebaseDb } from "./firebase";
import { toast } from "sonner";
import { router } from "@/main";
import { t } from "./i18n";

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

export async function requestNotificationPermissionAndSaveToken(uid: string, preferences: NotificationPreferences = defaultPreferences) {
  try {
    let permission = Notification.permission;
    if (permission !== "granted") {
      try {
        permission = await new Promise<NotificationPermission>((resolve, reject) => {
          const promise = Notification.requestPermission((result) => {
            resolve(result);
          });
          if (promise) {
            promise.then(resolve).catch(reject);
          }
        });
      } catch (err) {
        console.error("Permission request error:", err);
      }
    }

    if (permission !== "granted") {
      toast.error(t("Notification permission denied by browser"));
      return false;
    }

    const messaging = await firebaseMessaging();
    if (!messaging) {
      toast.error(t("Firebase Messaging is not supported on this browser."));
      return false;
    }

    // Wait for the service worker to be ready to avoid missing registrations in dev mode
    let registration;
    try {
      registration = await navigator.serviceWorker.ready;
    } catch (e) {
      console.error("Error waiting for service worker:", e);
    }

    if (!registration) {
      toast.error(t("Service worker not found. Please refresh the page and try again."));
      return false;
    }

    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
      console.error("Missing VITE_FIREBASE_VAPID_KEY in .env");
      toast.error(t("Missing VAPID key configuration."));
      return false;
    }

    const token = await getToken(messaging, { 
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    
    if (token) {
      // Save token securely under the user's uid in Firestore
      await saveDeviceToken(uid, token, { createdAt: new Date().toISOString(), preferences });
      return true;
    } else {
      toast.error(t("Failed to generate notification token."));
      return false;
    }
  } catch (error: any) {
    console.error("Error getting notification permission or token", error);
    // Extract a more helpful error message from Firebase if available
    const errorMessage = error?.message || t("Unknown error");
    toast.error(t("Failed to enable notifications: {error}", { error: errorMessage }));
    return false;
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
