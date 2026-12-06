import { collection, doc, query, orderBy, onSnapshot, writeBatch, deleteDoc, setDoc, getDocs, updateDoc, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { firebaseDb } from "./firebase";

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: "expense" | "income" | "family" | "system";
  createdAt: string;
  read: boolean;
  route?: string;
  data?: any;
}

// Add a notification to history
export async function addNotificationHistory(uid: string, notification: Omit<AppNotification, "id">) {
  if (!uid) return;
  const docRef = doc(collection(firebaseDb(), `users/${uid}/notifications`));
  await setDoc(docRef, {
    ...notification,
    id: docRef.id,
    createdAt: new Date().toISOString()
  });
}

// Subscribe to unread count
export function subscribeToUnreadCount(uid: string, callback: (count: number) => void) {
  if (!uid) {
    callback(0);
    return () => {};
  }
  const q = query(
    collection(firebaseDb(), `users/${uid}/notifications`),
    where("read", "==", false)
  );
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.size);
  });
}

// Subscribe to all notifications
export function subscribeToNotifications(uid: string, callback: (notifications: AppNotification[]) => void) {
  if (!uid) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(firebaseDb(), `users/${uid}/notifications`),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(q, (snapshot) => {
    const notifications: AppNotification[] = [];
    snapshot.forEach((doc) => {
      notifications.push({ id: doc.id, ...doc.data() } as AppNotification);
    });
    callback(notifications);
  });
}

export async function markNotificationAsRead(uid: string, notificationId: string) {
  if (!uid || !notificationId) return;
  const docRef = doc(firebaseDb(), `users/${uid}/notifications`, notificationId);
  await updateDoc(docRef, { read: true });
}

export async function markAllNotificationsAsRead(uid: string) {
  if (!uid) return;
  const q = query(
    collection(firebaseDb(), `users/${uid}/notifications`),
    where("read", "==", false)
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return;
  
  const batch = writeBatch(firebaseDb());
  snapshot.forEach((d) => {
    batch.update(d.ref, { read: true });
  });
  await batch.commit();
}

export async function deleteNotification(uid: string, notificationId: string) {
  if (!uid || !notificationId) return;
  await deleteDoc(doc(firebaseDb(), `users/${uid}/notifications`, notificationId));
}

// Firestore batches hold at most 500 writes, so big lists are written in chunks.
async function inChunks<T>(items: T[], apply: (batch: ReturnType<typeof writeBatch>, item: T) => void) {
  for (let i = 0; i < items.length; i += 450) {
    const batch = writeBatch(firebaseDb());
    items.slice(i, i + 450).forEach((item) => apply(batch, item));
    await batch.commit();
  }
}

export async function deleteSelectedNotifications(uid: string, notificationIds: string[]) {
  if (!uid || !notificationIds.length) return;
  await inChunks(notificationIds, (batch, id) =>
    batch.delete(doc(firebaseDb(), `users/${uid}/notifications`, id)),
  );
}

export async function deleteAllNotifications(uid: string) {
  if (!uid) return;
  const q = query(collection(firebaseDb(), `users/${uid}/notifications`));
  const snapshot = await getDocs(q);
  if (snapshot.empty) return;
  await inChunks(snapshot.docs, (batch, d) => batch.delete(d.ref));
}

export async function markNotificationAsUnread(uid: string, notificationId: string) {
  if (!uid || !notificationId) return;
  await updateDoc(doc(firebaseDb(), `users/${uid}/notifications`, notificationId), { read: false });
}

export async function markNotificationsRead(uid: string, notificationIds: string[], read = true) {
  if (!uid || !notificationIds.length) return;
  await inChunks(notificationIds, (batch, id) =>
    batch.update(doc(firebaseDb(), `users/${uid}/notifications`, id), { read }),
  );
}

/** Puts deleted notifications back exactly as they were (used by "Undo"). */
export async function restoreNotifications(uid: string, notifications: AppNotification[]) {
  if (!uid || !notifications.length) return;
  await inChunks(notifications, (batch, n) => {
    const clean = Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined));
    batch.set(doc(firebaseDb(), `users/${uid}/notifications`, n.id), clean);
  });
}

/* --------------------------------------------------------- live unread count */

/** Live number of unread notifications (one Firestore listener per screen that shows a bell). */
export function useUnreadCount(uid: string | undefined) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!uid) {
      setCount(0);
      return;
    }
    return subscribeToUnreadCount(uid, setCount);
  }, [uid]);
  return count;
}

/* ---------------------------------------------------------------- Recycle Bin */
// Deleting moves a notification to users/{uid}/notificationsBin (same id, plus deletedAt).
// From there it can be restored as it was, or deleted forever. Items older than 30 days are purged.

export type BinNotification = AppNotification & { deletedAt: string };

const BIN_DAYS = 30;
const binPath = (uid: string) => `users/${uid}/notificationsBin`;
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function subscribeToBin(uid: string, callback: (items: BinNotification[]) => void) {
  if (!uid) {
    callback([]);
    return () => {};
  }
  const q = query(collection(firebaseDb(), binPath(uid)), orderBy("deletedAt", "desc"));
  return onSnapshot(q, (snap) => callback(snap.docs.map((d) => ({ ...(d.data() as BinNotification), id: d.id }))));
}

export async function moveToBin(uid: string, items: AppNotification[]) {
  if (!uid || !items.length) return;
  const deletedAt = new Date().toISOString();
  await inChunks(items, (batch, n) => {
    batch.set(doc(firebaseDb(), binPath(uid), n.id), clean({ ...n, deletedAt }));
    batch.delete(doc(firebaseDb(), `users/${uid}/notifications`, n.id));
  });
}

export async function restoreFromBin(uid: string, items: BinNotification[]) {
  if (!uid || !items.length) return;
  await inChunks(items, (batch, n) => {
    const { deletedAt: _d, ...rest } = n;
    batch.set(doc(firebaseDb(), `users/${uid}/notifications`, n.id), clean(rest));
    batch.delete(doc(firebaseDb(), binPath(uid), n.id));
  });
}

export async function deleteFromBinForever(uid: string, ids: string[]) {
  if (!uid || !ids.length) return;
  await inChunks(ids, (batch, id) => batch.delete(doc(firebaseDb(), binPath(uid), id)));
}

/** Removes bin items older than 30 days. Safe to call on every visit. */
export async function purgeOldBin(uid: string, items: BinNotification[]) {
  const cutoff = Date.now() - BIN_DAYS * 86400000;
  const old = items.filter((n) => Date.parse(n.deletedAt) < cutoff).map((n) => n.id);
  if (old.length) await deleteFromBinForever(uid, old);
}

export const binDaysLeft = (n: BinNotification) =>
  Math.max(0, BIN_DAYS - Math.floor((Date.now() - Date.parse(n.deletedAt)) / 86400000));
