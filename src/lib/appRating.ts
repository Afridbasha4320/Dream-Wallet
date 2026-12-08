import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { firebaseDb } from "./firebase";
import { APP_VERSION } from "./whatsNew";

export type AppRating = { stars: number; comment: string; version?: string };

/** The rating this user gave before (users/{uid}.appRating), or null. */
export async function fetchAppRating(uid: string): Promise<AppRating | null> {
  const snap = await getDoc(doc(firebaseDb(), "users", uid));
  const r = snap.exists() ? (snap.data()["appRating"] as Partial<AppRating> | undefined) : undefined;
  if (!r || typeof r.stars !== "number") return null;
  return { stars: r.stars, comment: typeof r.comment === "string" ? r.comment : "", version: r.version };
}

/** Saves the rating on the user's own doc (merge, so nothing else on the doc changes). */
export async function saveAppRating(uid: string, stars: number, comment: string) {
  await setDoc(
    doc(firebaseDb(), "users", uid),
    { appRating: { stars, comment: comment.trim().slice(0, 1000), at: serverTimestamp(), version: APP_VERSION } },
    { merge: true },
  );
}
