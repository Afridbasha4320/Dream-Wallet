import { collection, doc, query, orderBy, onSnapshot, writeBatch, deleteDoc, setDoc, getDocs, updateDoc, where } from "firebase/firestore";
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
