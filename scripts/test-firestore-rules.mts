/**
 * Firestore rules test: every real app action must work, every attack must be blocked.
 * Run: npm run test:rules   (starts the Firestore emulator with firestore.rules, then this file)
 * The calls below copy the shapes in src/lib/data.ts, notifications.ts, notificationHistory.ts,
 * dream-ai.ts, AppLockProvider.tsx and api/dream-ai.ts. Change them together with the app.
 */
import { initializeApp } from "firebase/app";
import {
  addDoc, arrayRemove, arrayUnion, collection, connectFirestoreEmulator, deleteDoc, deleteField, doc,
  getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, setDoc,
  terminate, Timestamp, updateDoc, where, writeBatch, type Firestore,
} from "firebase/firestore";
import { applyPayment } from "../src/lib/travel.ts";

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8181").split(":");
const dbs: Firestore[] = [];

function as(name: string, token?: Record<string, unknown> | string): Firestore {
  const app = initializeApp({ projectId: "demo-dreampocket", apiKey: "test" }, name);
  const f = getFirestore(app);
  connectFirestoreEmulator(f, host!, Number(port), token ? { mockUserToken: token as any } : undefined);
  dbs.push(f);
  return f;
}
const person = (uid: string, extra: Record<string, unknown> = {}) => ({
  sub: uid, user_id: uid, email: `${uid}@test.dev`, email_verified: true,
  firebase: { sign_in_provider: "password" }, ...extra,
});

const A = as("alice", person("alice", { email: "alice@gmail.com", firebase: { sign_in_provider: "google.com" } }));
const B = as("bob", person("bob"));
const D = as("dave", person("dave"));
const E = as("erin", person("erin"));
const F = as("fiona", person("fiona"));
const O = as("olga", person("olga"));
const P = as("pat", person("pat"));
const M = as("mallory", person("mallory"));
const U = as("unverified", person("unv", { email_verified: false }));
const X = as("signed-out");
const AN = as("anonymous", { sub: "anon1", user_id: "anon1", firebase: { sign_in_provider: "anonymous" } });

let pass = 0;
const problems: string[] = [];
async function ok(name: string, fn: () => Promise<unknown>) {
  try { await fn(); pass++; } catch (e: any) { problems.push(`SHOULD WORK   ${name}  ->  ${e?.code ?? e?.message}`); }
}
async function no(name: string, fn: () => Promise<unknown>) {
  try { await fn(); problems.push(`SHOULD BLOCK  ${name}`); } catch (e: any) {
    if (e?.code === "permission-denied") pass++;
    else problems.push(`BLOCKED, WRONG REASON  ${name}  ->  ${e?.code ?? e?.message}`);
  }
}

/* ------------------------------------------------------------- app copies */

/** Writes as the emulator's admin (skips the rules): sets up data the app can no longer make. */
async function adminPatch(path: string, fields: Record<string, unknown>) {
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await fetch(`http://${host}:${port}/v1/projects/demo-dreampocket/databases/(default)/documents/${path}?${mask}`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`adminPatch ${res.status}`);
}

async function upsertUser(f: Firestore, uid: string, email: string, provider: string) {
  const ref = doc(f, "users", uid);
  const ex = await getDoc(ref);
  if (ex.exists()) await updateDoc(ref, { username: uid, email, photoURL: null, updatedAt: serverTimestamp() });
  else await setDoc(ref, { uid, username: uid, email, photoURL: null, provider, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}
async function addNote(f: Firestore, uid: string, n: Record<string, unknown>) {
  const ref = doc(collection(f, `users/${uid}/notifications`));
  await setDoc(ref, { ...n, id: ref.id, createdAt: new Date().toISOString() });
  return ref.id;
}
const fetchUserDoc = (f: Firestore, uid: string) => getDoc(doc(f, "users", uid));
async function createExpense(f: Firestore, uid: string, input: Record<string, unknown>) {
  const ref = await addDoc(collection(f, "expenses"), { userId: uid, ...input, description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}
async function saveMonthly(f: Firestore, coll: "budgets" | "monthlyIncome", uid: string, month: string, amount: number) {
  const ref = doc(f, coll, `${uid}_${month}`);
  const ex = await getDoc(ref);
  const value = coll === "budgets" ? { budget: amount } : { amount };
  await setDoc(ref, { userId: uid, month, ...value, createdAt: ex.exists() ? ex.data()["createdAt"] : serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
}
async function saveFamilyMemberBudget(f: Firestore, familyId: string, uid: string, month: string, amount: number) {
  const ref = doc(f, "familyBudgets", `${familyId}_${uid}_${month}`);
  const ex = await getDoc(ref);
  await setDoc(ref, { familyId, userId: uid, month, budget: amount, createdAt: ex.exists() ? ex.data()["createdAt"] : serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
}
async function createFamily(f: Firestore, name: string, ownerId: string, initialBudget: number) {
  const ref = await addDoc(collection(f, "families"), { familyName: name, ownerId, memberIds: [ownerId], pendingMemberIds: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await setDoc(doc(f, `families/${ref.id}/members`, ownerId), { userId: ownerId, role: "owner", status: "active", joinedAt: serverTimestamp() });
  if (initialBudget > 0) await saveFamilyMemberBudget(f, ref.id, ownerId, "2026-12", initialBudget);
  return ref.id;
}
async function createFamilyInvitation(f: Firestore, familyId: string, familyName: string, invitedUserId: string, invitedBy: string) {
  const famRef = doc(f, "families", familyId);
  const fam = await getDoc(famRef);
  const pending = (fam.data()?.["pendingMemberIds"] as string[]) || [];
  const members = (fam.data()?.["memberIds"] as string[]) || [];
  if (!pending.includes(invitedUserId) && !members.includes(invitedUserId)) {
    await updateDoc(famRef, { pendingMemberIds: [...pending, invitedUserId], updatedAt: serverTimestamp() });
  }
  const inv = await addDoc(collection(f, "familyInvitations"), { familyId, familyName, invitedUserId, invitedBy, status: "pending", createdAt: serverTimestamp() });
  return inv.id; // the invitee's note is saved by api/family-push.ts
}
/** data.ts joinWrites: family + own member row (+ invitation) in one batch. */
async function joinWrites(f: Firestore, familyId: string, uid: string, via: Record<string, unknown> = {}, invitationId?: string) {
  const b = writeBatch(f);
  b.update(doc(f, "families", familyId), { memberIds: arrayUnion(uid), pendingMemberIds: arrayRemove(uid), updatedAt: serverTimestamp() });
  b.set(doc(f, `families/${familyId}/members`, uid), { userId: uid, role: "member", status: "active", joinedAt: serverTimestamp(), ...via });
  if (invitationId) b.update(doc(f, "familyInvitations", invitationId), { status: "accepted" });
  await b.commit();
}
/** The old app's two separate writes (rules v1). Must now be refused. */
async function oldJoinWrites(f: Firestore, familyId: string, uid: string, via: Record<string, unknown> = {}) {
  await updateDoc(doc(f, "families", familyId), { memberIds: arrayUnion(uid), pendingMemberIds: arrayRemove(uid), updatedAt: serverTimestamp() });
  await setDoc(doc(f, `families/${familyId}/members`, uid), { userId: uid, role: "member", status: "active", joinedAt: serverTimestamp(), ...via });
}
async function acceptInvitation(f: Firestore, familyId: string, uid: string, invitationId: string) {
  await getDoc(doc(f, "families", familyId));
  await joinWrites(f, familyId, uid, {}, invitationId);
}
async function rejectInvitation(f: Firestore, familyId: string, uid: string, invitationId: string) {
  await getDoc(doc(f, "families", familyId));
  await updateDoc(doc(f, "families", familyId), { pendingMemberIds: arrayRemove(uid), updatedAt: serverTimestamp() });
  await updateDoc(doc(f, "familyInvitations", invitationId), { status: "declined" });
}
async function createInviteLink(f: Firestore, familyId: string, familyName: string, uid: string, code: string) {
  await fetchUserDoc(f, uid);
  await setDoc(doc(f, "familyInviteLinks", code), { familyId, familyName, createdBy: uid, createdByName: uid, active: true, createdAt: serverTimestamp() });
  await updateDoc(doc(f, "families", familyId), { inviteCode: code, updatedAt: serverTimestamp() });
  return code;
}
async function getOrCreateInviteLink(f: Firestore, familyId: string, uid: string, newCode: string) {
  const fam = (await getDoc(doc(f, "families", familyId))).data()!;
  if (fam["inviteCode"]) {
    const link = await getDoc(doc(f, "familyInviteLinks", fam["inviteCode"]));
    if (link.data()?.["active"]) return fam["inviteCode"] as string;
  }
  return createInviteLink(f, familyId, fam["familyName"], uid, newCode);
}
async function resetInviteLink(f: Firestore, familyId: string, uid: string, newCode: string) {
  const fam = (await getDoc(doc(f, "families", familyId))).data()!;
  if (fam["inviteCode"]) await updateDoc(doc(f, "familyInviteLinks", fam["inviteCode"]), { active: false });
  return createInviteLink(f, familyId, fam["familyName"], uid, newCode);
}
async function joinFamilyByLink(f: Firestore, code: string, uid: string) {
  const link = (await getDoc(doc(f, "familyInviteLinks", code))).data();
  if (!link?.["active"]) throw new Error("link off");
  const famSnap = await getDoc(doc(f, "families", link["familyId"]));
  const fam = famSnap.data()!;
  if ((fam["memberIds"] as string[]).includes(uid)) return famSnap.id;
  await joinWrites(f, famSnap.id, uid, { joinedVia: "link", inviteCode: code });
  const pending = await getDocs(query(collection(f, "familyInvitations"), where("invitedUserId", "==", uid), where("status", "==", "pending")));
  await Promise.all(pending.docs.filter((d) => d.data()["familyId"] === famSnap.id).map((d) => updateDoc(d.ref, { status: "accepted" })));
  return famSnap.id;
}
const HISTORY_RULE_START = Date.parse("2026-12-06T00:00:00Z") / 1000;
/** data.ts historySince: the viewer's join time when they are a limited late joiner, else null. */
async function historySince(f: Firestore, familyId: string, uid: string) {
  const fam = (await getDoc(doc(f, "families", familyId))).data()!;
  const me = await getDoc(doc(f, `families/${familyId}/members`, uid));
  if (fam["ownerId"] === uid || !me.exists()) return null;
  const m = me.data();
  const joined = m["joinedAt"] as Timestamp | undefined;
  if (m["role"] === "owner" || m["historyFrom"] === "all" || !joined || joined.seconds < HISTORY_RULE_START) return null;
  return joined;
}
/** data.ts fetchFamilyExpenses / the live listener: what the app asks for. */
async function fetchFamilyExpenses(f: Firestore, familyId: string, uid: string) {
  const since = await historySince(f, familyId, uid);
  const c = collection(f, `families/${familyId}/expenses`);
  const snap = since ? await getDocs(query(c, where("createdAt", ">=", since))) : await getDocs(query(c, orderBy("date", "desc"), limit(1000)));
  if (!since) await getDocs(c); // the live listener (whole collection)
  return snap.docs.map((d) => d.id);
}
async function familyPageData(f: Firestore, familyId: string, uid: string) {
  await getDoc(doc(f, "families", familyId));
  await getDocs(collection(f, `families/${familyId}/members`));
  await fetchFamilyExpenses(f, familyId, uid);
  await getDocs(collection(f, `families/${familyId}/travelWeeks`));
  await getDocs(query(collection(f, "familyBudgets"), where("familyId", "==", familyId)));
}
async function createFamilyExpense(f: Firestore, familyId: string, addedBy: string, input: Record<string, unknown>) {
  const ref = await addDoc(collection(f, `families/${familyId}/expenses`), { familyId, addedBy, ...input, description: "", imageUrl: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}
async function setMemberHistory(f: Firestore, familyId: string, memberId: string, share: boolean) {
  await updateDoc(doc(f, `families/${familyId}/members`, memberId), { historyFrom: share ? "all" : deleteField() });
}
async function saveTravelSettings(f: Firestore, familyId: string, uid: string, next: { enabled: boolean; payerIds: string[] }) {
  const travel = { enabled: next.enabled, payerIds: next.payerIds, enabledAt: new Date().toISOString(), enabledBy: uid };
  await updateDoc(doc(f, "families", familyId), { travel, updatedAt: serverTimestamp() });
}
async function markTravelWeekPaid(f: Firestore, familyId: string, weekId: string, items: { id: string; amount: number; addedBy: string }[], by: string) {
  const ref = doc(f, `families/${familyId}/travelWeeks`, weekId);
  return runTransaction(f, async (tx) => {
    const snap = await tx.get(ref);
    const next = applyPayment(snap.exists() ? (snap.data() as any) : null, items as any, by, new Date().toISOString());
    if (!next) throw new Error("already-paid");
    tx.set(ref, { weekId, paidIds: next.paidIds, payments: next.payments, updatedAt: serverTimestamp() }, { merge: true });
    return next.payment;
  });
}

/* ------------------------------------------------------------------ tests */

const exp = { title: "Milk", amount: 50, category: "Food", date: "2026-12-06", paymentType: "cash", paymentMethod: "upi" };

// Signed out and anonymous
await no("signed out: read a profile", () => getDoc(doc(X, "users", "alice")));
await no("signed out: list users", () => getDocs(collection(X, "users")));
await no("signed out: list expenses", () => getDocs(collection(X, "expenses")));
await no("signed out: add expense", () => addDoc(collection(X, "expenses"), { userId: "alice", ...exp }));
await no("signed out: list families", () => getDocs(collection(X, "families")));
await no("anonymous sign-in: list users", () => getDocs(collection(AN, "users")));
await no("anonymous sign-in: own expense", () => createExpense(AN, "anon1", exp));

// Profiles
await ok("alice creates her profile (Google sign-in)", () => upsertUser(A, "alice", "alice@gmail.com", "google"));
await ok("alice signs in again (profile update)", () => upsertUser(A, "alice", "alice@gmail.com", "google"));
for (const [f, uid] of [[B, "bob"], [D, "dave"], [E, "erin"], [F, "fiona"], [O, "olga"], [P, "pat"], [M, "mallory"]] as const) {
  await ok(`${uid} creates profile (email sign-up)`, () => upsertUser(f, uid, `${uid}@test.dev`, "email"));
}
await ok("unverified new user creates own profile at sign-up", () => upsertUser(U, "unv", "unv@test.dev", "email"));
await ok("profile email with capitals of own address", () => updateDoc(doc(U, "users", "unv"), { email: "UNV@Test.dev" }));
await ok("alice: language, tour, photo, name", () => updateDoc(doc(A, "users", "alice"), { language: "te", tourDoneAt: new Date().toISOString(), photoURL: "https://res.cloudinary.com/x.png", username: "Alice", updatedAt: serverTimestamp() }));
await ok("alice: app lock fields", () => updateDoc(doc(A, "users", "alice"), { "biometricLock.mobileEnabled": true, "biometricLock.enabled": true, "biometricLock.credentialId": "cred", "biometricLock.updatedAt": serverTimestamp() }));
await ok("unverified user reads own profile (app lock)", () => getDoc(doc(U, "users", "unv")));
await ok("bob: Add member search (all users, limit 100)", () => getDocs(query(collection(B, "users"), limit(100))));
await ok("bob: member names (uid in [...])", () => getDocs(query(collection(B, "users"), where("uid", "in", ["alice", "bob"]))));
await ok("bob: one profile", () => getDoc(doc(B, "users", "alice")));
await no("mallory puts alice's email on her profile", () => updateDoc(doc(M, "users", "mallory"), { email: "alice@gmail.com" }));
await no("mallory changes alice's language", () => updateDoc(doc(M, "users", "alice"), { language: "ur" }));
await no("mallory overwrites alice's profile", () => setDoc(doc(M, "users", "alice"), { uid: "alice", username: "hacked" }));
await no("mallory deletes alice's profile", () => deleteDoc(doc(M, "users", "alice")));
await no("mallory creates a profile for someone else", () => setDoc(doc(M, "users", "victim"), { uid: "victim", email: "" }));
await no("profile language far too long", () => updateDoc(doc(A, "users", "alice"), { language: "x".repeat(50) }));
await no("unverified user lists all users", () => getDocs(query(collection(U, "users"), limit(100))));
await no("unverified user reads another profile", () => getDoc(doc(U, "users", "alice")));

// Push tokens, Dream AI chats, inbox, bin
await ok("alice saves push token", () => setDoc(doc(A, "users/alice/fcmTokens", "tok1"), { token: "tok1", deviceId: "d1", userAgent: "ua", updatedAt: "x" }, { merge: true }));
await ok("alice cleans old tokens", async () => {
  const all = await getDocs(collection(A, "users/alice/fcmTokens"));
  await Promise.all(all.docs.filter((d) => d.id !== "tok1").map((d) => deleteDoc(d.ref)));
});
await ok("settings watches own token", () => getDoc(doc(A, "users/alice/fcmTokens", "tok1")));
await no("mallory reads alice's push tokens", () => getDocs(collection(M, "users/alice/fcmTokens")));
await no("mallory adds a token to alice", () => setDoc(doc(M, "users/alice/fcmTokens", "evil"), { token: "evil" }));
await ok("Dream AI: save chat", () => addDoc(collection(A, "users", "alice", "aiChats"), { role: "user", text: "hi", chart: null, clientAt: "x", createdAt: serverTimestamp() }));
await ok("Dream AI: load chats", () => getDocs(query(collection(A, "users", "alice", "aiChats"), orderBy("createdAt", "desc"), limit(60))));
await ok("Dream AI: clear chats", async () => {
  const s = await getDocs(collection(A, "users", "alice", "aiChats"));
  await Promise.all(s.docs.map((d) => deleteDoc(d.ref)));
});
await no("mallory reads alice's Dream AI chats", () => getDocs(collection(M, "users", "alice", "aiChats")));
let ownNote = "";
await ok("own note (push shown in app)", async () => { ownNote = await addNote(A, "alice", { title: "Hi", body: "b", type: "system", read: false, data: { url: "/" } }); });
await ok("unread count query", () => getDocs(query(collection(A, "users/alice/notifications"), where("read", "==", false))));
await ok("inbox query", () => getDocs(query(collection(A, "users/alice/notifications"), orderBy("createdAt", "desc"))));
await ok("mark read / unread", async () => { await updateDoc(doc(A, "users/alice/notifications", ownNote), { read: true }); await updateDoc(doc(A, "users/alice/notifications", ownNote), { read: false }); });
await ok("move to bin, restore, delete forever", async () => {
  const n = (await getDoc(doc(A, "users/alice/notifications", ownNote))).data()!;
  let b = writeBatch(A);
  b.set(doc(A, "users/alice/notificationsBin", ownNote), { ...n, deletedAt: new Date().toISOString() });
  b.delete(doc(A, "users/alice/notifications", ownNote));
  await b.commit();
  await getDocs(query(collection(A, "users/alice/notificationsBin"), orderBy("deletedAt", "desc")));
  b = writeBatch(A);
  b.set(doc(A, "users/alice/notifications", ownNote), n);
  b.delete(doc(A, "users/alice/notificationsBin", ownNote));
  await b.commit();
});
await no("mallory reads alice's inbox", () => getDocs(collection(M, "users/alice/notifications")));
await no("mallory reads alice's bin", () => getDocs(collection(M, "users/alice/notificationsBin")));
await no("mallory marks alice's note read", () => updateDoc(doc(M, "users/alice/notifications", ownNote), { read: true }));
await no("mallory deletes alice's note", () => deleteDoc(doc(M, "users/alice/notifications", ownNote)));
await no("mallory sends alice a fake 'system' note", () => addNote(M, "alice", { title: "Bank", body: "pay now", type: "system", read: false }));
await no("a verified user drops a normal family note in alice's inbox", () => addNote(B, "alice", { title: "Invitation accepted", body: "bob accepted", type: "family", read: false, route: "/family-budget", data: { category: "family" } }));
await no("mallory sends a family note with an outside link", () => addNote(M, "alice", { title: "x", body: "y", type: "family", read: false, route: "https://evil.example" }));
await no("mallory sends a note already marked read", () => addNote(M, "alice", { title: "x", body: "y", type: "family", read: true }));
await no("mallory sends a note with extra fields", () => addNote(M, "alice", { title: "x", body: "y", type: "family", read: false, html: "<b>" }));
await no("signed out: note to alice", () => addNote(X, "alice", { title: "x", body: "y", type: "family", read: false }));
await no("unverified: family note to alice", () => addNote(U, "alice", { title: "x", body: "y", type: "family", read: false }));

// Personal expenses, budgets, income (also the Dream AI server queries)
let aliceExp = "";
await ok("alice adds expense", async () => { aliceExp = await createExpense(A, "alice", exp); });
await ok("alice: expense list (userId ==, limit 1000)", () => getDocs(query(collection(A, "expenses"), where("userId", "==", "alice"), limit(1000))));
await ok("alice: open one expense", () => getDoc(doc(A, "expenses", aliceExp)));
await ok("alice: edit expense", () => updateDoc(doc(A, "expenses", aliceExp), { ...exp, title: "Milk 2", description: "", imageUrl: null, updatedAt: serverTimestamp() }));
await ok("opening a deleted expense reads as empty", () => getDoc(doc(A, "expenses", "gone")));
await no("mallory reads alice's expense", () => getDoc(doc(M, "expenses", aliceExp)));
await no("mallory lists alice's expenses", () => getDocs(query(collection(M, "expenses"), where("userId", "==", "alice"))));
await no("mallory lists all expenses", () => getDocs(collection(M, "expenses")));
await no("mallory edits alice's expense", () => updateDoc(doc(M, "expenses", aliceExp), { amount: 1 }));
await no("mallory deletes alice's expense", () => deleteDoc(doc(M, "expenses", aliceExp)));
await no("mallory adds an expense in alice's name", () => createExpense(M, "alice", exp));
await no("alice hands her expense to mallory", () => updateDoc(doc(A, "expenses", aliceExp), { userId: "mallory" }));
await ok("alice deletes her expense", () => deleteDoc(doc(A, "expenses", aliceExp)));
await ok("unverified user saves own expense", () => createExpense(U, "unv", exp));
for (const coll of ["budgets", "monthlyIncome"] as const) {
  await ok(`alice: ${coll} new month`, () => saveMonthly(A, coll, "alice", "2026-12", 5000));
  await ok(`alice: ${coll} change`, () => saveMonthly(A, coll, "alice", "2026-12", 6000));
  await ok(`alice: ${coll} list`, () => getDocs(query(collection(A, coll), where("userId", "==", "alice"))));
  await no(`mallory takes alice's ${coll} month`, () => setDoc(doc(M, coll, "alice_2026-11"), { userId: "mallory", month: "2026-11" }));
  await no(`mallory reads alice's ${coll}`, () => getDoc(doc(M, coll, "alice_2026-12")));
  await no(`mallory changes alice's ${coll}`, () => saveMonthly(M, coll, "alice", "2026-12", 1));
  await no(`mallory lists all ${coll}`, () => getDocs(collection(M, coll)));
  await ok(`alice: ${coll} remove`, () => deleteDoc(doc(A, coll, "alice_2026-12")));
}

// Families: create
let fid = "";
await ok("alice creates a family (with first budget)", async () => { fid = await createFamily(A, "Home", "alice", 10000); });
await ok("alice: my families (memberIds array-contains)", () => getDocs(query(collection(A, "families"), where("memberIds", "array-contains", "alice"))));
let oldFamExp = "";
await ok("alice adds a family expense before anyone joins", async () => { oldFamExp = await createFamilyExpense(A, fid, "alice", { ...exp, title: "Old rent" }); });
await no("mallory creates a family owned by alice", () => addDoc(collection(M, "families"), { familyName: "x", ownerId: "alice", memberIds: ["alice"], pendingMemberIds: [] }));
await no("mallory creates a family with alice inside", () => addDoc(collection(M, "families"), { familyName: "x", ownerId: "mallory", memberIds: ["mallory", "alice"], pendingMemberIds: [] }));
await no("unverified user creates a family", () => addDoc(collection(U, "families"), { familyName: "x", ownerId: "unv", memberIds: ["unv"], pendingMemberIds: [] }));
await no("mallory: alice's families", () => getDocs(query(collection(M, "families"), where("memberIds", "array-contains", "alice"))));
await no("mallory: all families", () => getDocs(collection(M, "families")));
await no("mallory opens alice's family", () => getDoc(doc(M, "families", fid)));
await no("mallory: family members", () => getDocs(collection(M, `families/${fid}/members`)));
await no("mallory: family expenses", () => getDocs(collection(M, `families/${fid}/expenses`)));
await no("mallory: family budgets", () => getDocs(query(collection(M, "familyBudgets"), where("familyId", "==", fid))));
await no("mallory: one family budget", () => getDoc(doc(M, "familyBudgets", `${fid}_alice_2026-12`)));

// Invite, accept
let invB = "";
await ok("alice invites bob (family, invitation, bob's inbox)", async () => { invB = await createFamilyInvitation(A, fid, "Home", "bob", "alice"); });
await ok("bob: pending invitations (list + live listener)", () => getDocs(query(collection(B, "familyInvitations"), where("invitedUserId", "==", "bob"), where("status", "==", "pending"))));
await ok("bob: invitation status (notifications page)", () => getDoc(doc(B, "familyInvitations", invB)));
await ok("bob: opens the family he is invited to", () => getDoc(doc(B, "families", fid)));
await no("mallory reads bob's invitation", () => getDoc(doc(M, "familyInvitations", invB)));
await no("mallory lists bob's invitations", () => getDocs(query(collection(M, "familyInvitations"), where("invitedUserId", "==", "bob"))));
await no("mallory answers bob's invitation", () => updateDoc(doc(M, "familyInvitations", invB), { status: "accepted" }));
await no("mallory invites people into alice's family", () => addDoc(collection(M, "familyInvitations"), { familyId: fid, familyName: "Home", invitedUserId: "dave", invitedBy: "mallory", status: "pending" }));
await no("bob accepts with extra power (status + family)", () => updateDoc(doc(B, "familyInvitations", invB), { status: "accepted", familyId: "other" }));
await no("bob accepts the old way (family first, member row later)", () => oldJoinWrites(B, fid, "bob"));
await no("bob joins without writing his member row", () => updateDoc(doc(B, "families", fid), { memberIds: arrayUnion("bob"), pendingMemberIds: arrayRemove("bob") }));
await ok("bob accepts (one batch: family, member row, invitation)", () => acceptInvitation(B, fid, "bob", invB));
await ok("bob: family page data (members, expenses since he joined, budgets, travel)", () => familyPageData(B, fid, "bob"));
await ok("alice: family page data", () => familyPageData(A, fid, "alice"));

// Late joiners (bob joined after 2026-12-06)
await ok("bob does not get alice's older expense", async () => {
  const ids = await fetchFamilyExpenses(B, fid, "bob");
  if (ids.includes(oldFamExp)) throw new Error("old expense returned");
});
await no("bob lists every family expense (no join-time filter)", () => getDocs(collection(B, `families/${fid}/expenses`)));
await no("bob lists by date (no join-time filter)", () => getDocs(query(collection(B, `families/${fid}/expenses`), orderBy("date", "desc"), limit(1000))));
await no("bob asks from an earlier time than he joined", () => getDocs(query(collection(B, `families/${fid}/expenses`), where("createdAt", ">=", Timestamp.fromDate(new Date("2020-01-01"))))));
await no("bob opens alice's older expense directly", () => getDoc(doc(B, `families/${fid}/expenses`, oldFamExp)));
await ok("alice shares the earlier history with bob: he sees everything", async () => {
  await setMemberHistory(A, fid, "bob", true);
  const ids = await fetchFamilyExpenses(B, fid, "bob");
  if (!ids.includes(oldFamExp)) throw new Error("old expense missing");
  await getDoc(doc(B, `families/${fid}/expenses`, oldFamExp));
});
await ok("alice hides it again", () => setMemberHistory(A, fid, "bob", false));
await no("bob lists every expense again after it was hidden", () => getDocs(collection(B, `families/${fid}/expenses`)));
await ok("member who joined before 2026-12-06 still sees everything", async () => {
  await adminPatch(`families/${fid}`, { memberIds: { arrayValue: { values: ["alice", "bob", "olga", "pat"].map((v) => ({ stringValue: v })) } } });
  await adminPatch(`families/${fid}/members/olga`, { userId: { stringValue: "olga" }, role: { stringValue: "member" }, status: { stringValue: "active" }, joinedAt: { timestampValue: "2026-11-01T10:00:00Z" } });
  await familyPageData(O, fid, "olga");
  await getDocs(collection(O, `families/${fid}/expenses`));
  await getDoc(doc(O, `families/${fid}/expenses`, oldFamExp));
});
await ok("member without a member row (very old groups) still sees everything", async () => {
  await familyPageData(P, fid, "pat");
  await getDocs(collection(P, `families/${fid}/expenses`));
});
await ok("bob: Add member dialog (members + family)", async () => { await getDocs(collection(B, `families/${fid}/members`)); await getDoc(doc(B, "families", fid)); });
let invF = "";
await ok("alice invites fiona", async () => { invF = await createFamilyInvitation(A, fid, "Home", "fiona", "alice"); });
await no("fiona backdates her member row in the join batch", async () => {
  const b = writeBatch(F);
  b.update(doc(F, "families", fid), { memberIds: arrayUnion("fiona"), pendingMemberIds: arrayRemove("fiona"), updatedAt: serverTimestamp() });
  b.set(doc(F, `families/${fid}/members`, "fiona"), { userId: "fiona", role: "member", status: "active", joinedAt: Timestamp.fromDate(new Date("2026-01-01")) });
  await b.commit();
});
await ok("fiona accepts (one batch)", () => acceptInvitation(F, fid, "fiona", invF));
await ok("fiona: family page data", () => familyPageData(F, fid, "fiona"));
await ok("alice re-invites bob, bob accepts again (already a member)", async () => {
  const inv = await createFamilyInvitation(A, fid, "Home", "bob", "alice");
  await acceptInvitation(B, fid, "bob", inv);
});
let bobFamExp = "";
await ok("bob adds family expense", async () => { bobFamExp = await createFamilyExpense(B, fid, "bob", exp); });
await ok("bob sets his family budget", () => saveFamilyMemberBudget(B, fid, "bob", "2026-12", 3000));
await no("bob sets alice's family budget", () => saveFamilyMemberBudget(B, fid, "alice", "2026-12", 1));
await no("bob renames the family", () => updateDoc(doc(B, "families", fid), { familyName: "Bob's" }));
await no("bob turns on Travel Tracker", () => saveTravelSettings(B, fid, "bob", { enabled: true, payerIds: ["bob"] }));
await no("bob adds mallory as a member", () => updateDoc(doc(B, "families", fid), { memberIds: arrayUnion("mallory") }));
await no("bob makes himself owner", () => updateDoc(doc(B, "families", fid), { ownerId: "bob" }));
await no("bob removes alice", () => updateDoc(doc(B, "families", fid), { memberIds: ["bob"] }));
await no("bob deletes the family", () => deleteDoc(doc(B, "families", fid)));
await no("bob invites with a fake family name", () => addDoc(collection(B, "familyInvitations"), { familyId: fid, familyName: "Send 5000 to win", invitedUserId: "dave", invitedBy: "bob", status: "pending" }));
await no("bob adds an expense as alice", () => createFamilyExpense(B, fid, "alice", exp));
let aliceFamExp = "";
await ok("alice adds family expense", async () => { aliceFamExp = await createFamilyExpense(A, fid, "alice", exp); });
await no("bob deletes alice's family expense", () => deleteDoc(doc(B, `families/${fid}/expenses`, aliceFamExp)));
await no("bob edits alice's family expense", () => updateDoc(doc(B, `families/${fid}/expenses`, aliceFamExp), { amount: 1 }));
await ok("alice (owner) deletes bob's family expense", () => deleteDoc(doc(A, `families/${fid}/expenses`, bobFamExp)));
await no("bob backdates his join time", () => setDoc(doc(B, `families/${fid}/members`, "bob"), { userId: "bob", role: "member", status: "active", joinedAt: Timestamp.fromDate(new Date("2020-01-01")) }));
await no("bob makes himself owner in his member row", () => setDoc(doc(B, `families/${fid}/members`, "bob"), { userId: "bob", role: "owner", status: "active", joinedAt: serverTimestamp() }));
await no("bob deletes his member row", () => deleteDoc(doc(B, `families/${fid}/members`, "bob")));
await no("mallory joins without invite or link", () => updateDoc(doc(M, "families", fid), { memberIds: arrayUnion("mallory") }));
await no("mallory adds her own member row", () => setDoc(doc(M, `families/${fid}/members`, "mallory"), { userId: "mallory", role: "member", status: "active", joinedAt: serverTimestamp() }));

// Decline
let invD = "";
await ok("alice invites dave", async () => { invD = await createFamilyInvitation(A, fid, "Home", "dave", "alice"); });
await ok("alice invites gina (no account yet)", () => createFamilyInvitation(A, fid, "Home", "gina", "alice"));
await ok("dave declines (family, invitation, alice's inbox)", () => rejectInvitation(D, fid, "dave", invD));
await no("dave clears the whole pending list", () => updateDoc(doc(D, "families", fid), { pendingMemberIds: [] }));
await no("dave joins after declining", () => updateDoc(doc(D, "families", fid), { memberIds: arrayUnion("dave") }));
await no("dave reads the family after declining", () => getDoc(doc(D, "families", fid)));

// Join link
const code1 = "AbCdEfGhJk23", code2 = "ZyXwVuTsRq98";
await ok("alice makes the join link", () => getOrCreateInviteLink(A, fid, "alice", code1));
await ok("bob (member) opens the existing link", () => getOrCreateInviteLink(B, fid, "bob", "unused000000"));
await ok("signed-out visitor opens the join link", () => getDoc(doc(X, "familyInviteLinks", code1)));
await no("nobody can list join links (signed out)", () => getDocs(collection(X, "familyInviteLinks")));
await no("nobody can list join links (signed in)", () => getDocs(collection(M, "familyInviteLinks")));
await no("bob switches off alice's link", () => updateDoc(doc(B, "familyInviteLinks", code1), { active: false }));
await no("member makes a short, guessable link", () => setDoc(doc(B, "familyInviteLinks", "abc"), { familyId: fid, familyName: "Home", createdBy: "bob", createdByName: "bob", active: true }));
await no("mallory makes a link for alice's family", () => setDoc(doc(M, "familyInviteLinks", "MmMmMmMmMmMm"), { familyId: fid, familyName: "Home", createdBy: "mallory", createdByName: "x", active: true }));
await no("link joiner moves the link to another family", () => updateDoc(doc(M, "familyInviteLinks", code1), { familyId: "other" }));
await ok("erin opens the family from the link", () => getDoc(doc(E, "families", fid)));
await no("mallory joins knowing only the family id (no link code)", () => joinWrites(M, fid, "mallory", { joinedVia: "link" }));
await no("mallory joins with a made-up link code", () => joinWrites(M, fid, "mallory", { joinedVia: "link", inviteCode: "GuessGuess12" }));
await no("erin joins by link the old way (two writes)", () => oldJoinWrites(E, fid, "erin", { joinedVia: "link" }));
await ok("erin joins by link (one batch with the code, then invitations)", () => joinFamilyByLink(E, code1, "erin"));
await ok("erin: family page data", () => familyPageData(E, fid, "erin"));
await no("erin (late joiner) lists every expense", () => getDocs(collection(E, `families/${fid}/expenses`)));
await ok("alice resets the link", () => resetInviteLink(A, fid, "alice", code2));
await no("mallory turns the old (reset) link back on", async () => {
  const link = (await getDoc(doc(M, "familyInviteLinks", code1))).data()!;
  if (link["active"]) throw new Error("old link still active");
  await updateDoc(doc(M, "familyInviteLinks", code1), { active: true });
});
await ok("alice switches the link off (reset button)", () => updateDoc(doc(A, "familyInviteLinks", code2), { active: false }));
await no("with every link off, mallory cannot open the family", () => getDoc(doc(M, "families", fid)));
await no("with every link off, mallory cannot join", () => updateDoc(doc(M, "families", fid), { memberIds: arrayUnion("mallory") }));
await no("with every link off, the old code does not work", () => joinWrites(M, fid, "mallory", { joinedVia: "link", inviteCode: code1 }));
await ok("alice makes a fresh link again", () => getOrCreateInviteLink(A, fid, "alice", "NewNewNew234"));

// "Share earlier history" (owner only)
await ok("alice shares earlier history with erin", () => setMemberHistory(A, fid, "erin", true));
await ok("alice hides it again", () => setMemberHistory(A, fid, "erin", false));
await no("bob shares erin's history", () => updateDoc(doc(B, `families/${fid}/members`, "erin"), { historyFrom: "all" }));
await no("erin shares her own history", () => updateDoc(doc(E, `families/${fid}/members`, "erin"), { historyFrom: "all" }));
await no("alice changes erin's role with it", () => updateDoc(doc(A, `families/${fid}/members`, "erin"), { historyFrom: "all", role: "owner" }));
await no("alice sets a different history value", () => updateDoc(doc(A, `families/${fid}/members`, "erin"), { historyFrom: "2020-01-01" }));

// Travel Tracker
await no("alice makes an outsider the payer", () => saveTravelSettings(A, fid, "alice", { enabled: true, payerIds: ["mallory"] }));
await ok("alice turns Travel Tracker on, bob pays", () => saveTravelSettings(A, fid, "alice", { enabled: true, payerIds: ["bob"] }));
await no("bob changes Travel Tracker", () => saveTravelSettings(B, fid, "bob", { enabled: true, payerIds: ["bob", "erin"] }));
const t1 = await createFamilyExpense(E, fid, "erin", { ...exp, travel: true, amount: 300 });
const t2 = await createFamilyExpense(A, fid, "alice", { ...exp, travel: true, amount: 200 });
const week = "2026-11-30";
await ok("bob: Payment Done (transaction)", () => markTravelWeekPaid(B, fid, week, [{ id: t1, amount: 300, addedBy: "erin" }, { id: t2, amount: 200, addedBy: "alice" }], "bob"));
const t3 = await createFamilyExpense(E, fid, "erin", { ...exp, travel: true, amount: 50 });
await ok("bob: second payment (added after payment)", () => markTravelWeekPaid(B, fid, week, [{ id: t1, amount: 300, addedBy: "erin" }, { id: t3, amount: 50, addedBy: "erin" }], "bob"));
await ok("erin: reads travel weeks", () => getDocs(collection(E, `families/${fid}/travelWeeks`)));
const weekRef = (f: Firestore) => doc(f, `families/${fid}/travelWeeks`, week);
await no("bob pays an already-paid expense again", async () => {
  const w = (await getDoc(weekRef(B))).data()!;
  await setDoc(weekRef(B), { ...w, payments: [...w["payments"], { at: "x", by: "bob", amount: 300, ids: [t1], perMember: { erin: 300 } }] });
});
await no("bob rewrites payment history", async () => {
  const w = (await getDoc(weekRef(B))).data()!;
  await setDoc(weekRef(B), { weekId: week, paidIds: w["paidIds"], payments: [w["payments"][1]] });
});
await no("bob records a payment in alice's name", async () => {
  const t4 = await createFamilyExpense(E, fid, "erin", { ...exp, travel: true, amount: 10 });
  const w = (await getDoc(weekRef(B))).data()!;
  await setDoc(weekRef(B), { weekId: week, paidIds: [...w["paidIds"], t4], payments: [...w["payments"], { at: "x", by: "alice", amount: 10, ids: [t4], perMember: { erin: 10 } }] });
});
await no("erin (not a payer) marks a week paid", () => markTravelWeekPaid(E, fid, "2026-12-07", [{ id: t3, amount: 50, addedBy: "erin" }], "erin"));
await no("bob deletes the week record", () => deleteDoc(weekRef(B)));
await no("mallory reads travel weeks", () => getDocs(collection(M, `families/${fid}/travelWeeks`)));
await ok("alice turns Travel Tracker off", () => saveTravelSettings(A, fid, "alice", { enabled: false, payerIds: ["bob"] }));
await no("bob pays while Travel Tracker is off", () => markTravelWeekPaid(B, fid, "2026-12-07", [{ id: t3, amount: 50, addedBy: "erin" }], "bob"));

// Server-only data
await no("app writes notifyRuns", () => setDoc(doc(A, "notifyRuns", "x"), { a: 1 }));
await no("app reads notifyRuns", () => getDocs(collection(A, "notifyRuns")));
await no("unknown collection", () => setDoc(doc(A, "anything", "x"), { a: 1 }));

/* ------------------------------------------------------------------ report */

await Promise.all(dbs.map((f) => terminate(f)));
const total = pass + problems.length;
console.log(`\nFirestore rules: ${pass}/${total} checks passed`);
if (problems.length) {
  console.log(problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log("Every app action works and every attack is blocked.");
