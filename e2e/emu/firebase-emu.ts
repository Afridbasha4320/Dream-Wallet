// QA only (vite.emu.config.ts): the real src/lib/firebase.ts, but talking to the local Auth +
// Firestore emulators (project demo-dreampocket) with the repo's firestore.rules loaded.
import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import type { Messaging } from "firebase/messaging";

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

export function initFirebase(config: FirebaseOptions) {
  if (!app) {
    app = getApps().length ? getApps()[0]! : initializeApp({ ...config, projectId: "demo-dreampocket", apiKey: "demo-key" });
    authInstance = getAuth(app);
    connectAuthEmulator(authInstance, "http://127.0.0.1:9099", { disableWarnings: true });
    dbInstance = getFirestore(app);
    connectFirestoreEmulator(dbInstance, "127.0.0.1", 8181);
    storageInstance = getStorage(app);
  }
  return { auth: authInstance!, db: dbInstance!, storage: storageInstance! };
}

export function firebaseAuth(): Auth {
  if (!authInstance) throw new Error("Firebase is still starting up. Please try again.");
  return authInstance;
}
export function firebaseDb(): Firestore {
  if (!dbInstance) throw new Error("Firebase is still starting up. Please try again.");
  return dbInstance;
}
export function firebaseStorage(): FirebaseStorage {
  if (!storageInstance) throw new Error("Firebase is still starting up. Please try again.");
  return storageInstance;
}
export function isFirebaseReady() {
  return Boolean(authInstance && dbInstance);
}
export async function firebaseMessaging(): Promise<Messaging | null> {
  return null;
}
