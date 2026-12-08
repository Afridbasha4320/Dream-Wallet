import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Timestamp,
  type FieldValue,
} from "firebase/firestore";

import { firebaseAuth, firebaseDb } from "./firebase";
import { t } from "./i18n";
import type { Budget, Income, Expense, Family, FamilyMember, FamilyBudget, FamilyExpense, FamilyInvitation } from "./expense-utils";
import { applyPayment, type TravelSettings, type TravelWeekDoc, type TravelPayment, type TravelExpense } from "./travel";
import { historyCutoff } from "./family-history";

/* ---------------------------------- users --------------------------------- */

export async function upsertUserDoc(input: {
  uid: string;
  username: string;
  email: string;
  photoURL?: string | null;
  provider: string;
}) {
  const ref = doc(firebaseDb(), "users", input.uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, {
      username: input.username || existing.data()["username"] || "",
      email: input.email,
      photoURL: input.photoURL ?? existing.data()["photoURL"] ?? null,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      uid: input.uid,
      username: input.username,
      email: input.email,
      photoURL: input.photoURL ?? null,
      provider: input.provider,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  return (await getDoc(ref)).data() ?? null;
}

export async function fetchUserDoc(uid: string) {
  const snap = await getDoc(doc(firebaseDb(), "users", uid));
  return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
}

export async function updateUserDoc(uid: string, patch: Record<string, unknown>) {
  await updateDoc(doc(firebaseDb(), "users", uid), { ...patch, updatedAt: serverTimestamp() });
}

export async function fetchUsersByIds(uids: string[]) {
  if (!uids.length) return [];
  const q = query(collection(firebaseDb(), "users"), where("uid", "in", uids));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

/* -------------------------------- expenses -------------------------------- */

export async function fetchExpenses(userId: string): Promise<Expense[]> {
  const q = query(
    collection(firebaseDb(), "expenses"),
    where("userId", "==", userId),
    limit(1000),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, "id">) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export async function fetchExpense(id: string): Promise<Expense | null> {
  const snap = await getDoc(doc(firebaseDb(), "expenses", id));
  return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Expense, "id">) } : null;
}

export type ExpenseInput = {
  title: string;
  amount: number;
  category: string;
  date: string;
  description?: string;
  imageUrl?: string | null;
  isBudgetExpense?: boolean;
  /** yyyy-MM chosen by the user; `deleteField()` on edit clears it. Never undefined (Firestore refuses it). */
  budgetMonth?: string | FieldValue;
  paymentType?: string;
  paymentMethod?: string;
  /** Family expenses only: added while Travel Tracker Mode is on. */
  travel?: boolean;
};

export async function createExpense(userId: string, input: ExpenseInput) {
  const ref = await addDoc(collection(firebaseDb(), "expenses"), {
    userId,
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function saveExpense(id: string, input: ExpenseInput) {
  await updateDoc(doc(firebaseDb(), "expenses", id), {
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    updatedAt: serverTimestamp(),
  });
}

export async function removeExpense(id: string) {
  await deleteDoc(doc(firebaseDb(), "expenses", id));
}

/* --------------------------------- budgets -------------------------------- */

export async function fetchBudgets(userId: string): Promise<Budget[]> {
  const q = query(collection(firebaseDb(), "budgets"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Budget, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

/** One budget per user + month: the document id is deterministic. */
export async function saveBudget(userId: string, month: string, amount: number) {
  const id = `${userId}_${month}`;
  const ref = doc(firebaseDb(), "budgets", id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      userId,
      month,
      budget: amount,
      createdAt: existing.exists() ? existing.data()["createdAt"] : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return id;
}

export async function removeBudget(userId: string, month: string) {
  await deleteDoc(doc(firebaseDb(), "budgets", `${userId}_${month}`));
}

/* --------------------------------- incomes -------------------------------- */

export async function fetchIncomes(userId: string): Promise<Income[]> {
  const q = query(collection(firebaseDb(), "monthlyIncome"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Income, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

export async function saveIncome(userId: string, month: string, amount: number) {
  const id = `${userId}_${month}`;
  const ref = doc(firebaseDb(), "monthlyIncome", id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      userId,
      month,
      amount,
      createdAt: existing.exists() ? existing.data()["createdAt"] : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return id;
}

export async function removeIncome(userId: string, month: string) {
  await deleteDoc(doc(firebaseDb(), "monthlyIncome", `${userId}_${month}`));
}

/* --------------------------------- families ------------------------------- */

export async function createFamily(name: string, ownerId: string, initialBudget: number) {
  const familyRef = await addDoc(collection(firebaseDb(), "families"), {
    familyName: name,
    ownerId,
    memberIds: [ownerId],
    pendingMemberIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const memberRef = doc(firebaseDb(), `families/${familyRef.id}/members`, ownerId);
  await setDoc(memberRef, {
    userId: ownerId,
    role: "owner",
    status: "active",
    joinedAt: serverTimestamp(),
  });

  if (initialBudget > 0) {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    await saveFamilyMemberBudget(familyRef.id, ownerId, month, initialBudget);
  }

  return familyRef.id;
}

export async function fetchFamilies(userId: string): Promise<Family[]> {
  const q = query(
    collection(firebaseDb(), "families"),
    where("memberIds", "array-contains", userId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Family, "id">) }));
}

export async function fetchFamilyById(familyId: string): Promise<Family | null> {
  const snap = await getDoc(doc(firebaseDb(), "families", familyId));
  return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Family, "id">) } : null;
}

export async function fetchAllUsers() {
  const q = query(
    collection(firebaseDb(), "users"),
    limit(100)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

export async function createFamilyInvitation(familyId: string, familyName: string, invitedUserId: string, invitedBy: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) throw new Error(t("Family not found"));

  const pendingMemberIds = (fam.data()?.["pendingMemberIds"] as string[]) || [];
  const memberIds = (fam.data()?.["memberIds"] as string[]) || [];
  
  if (!pendingMemberIds.includes(invitedUserId) && !memberIds.includes(invitedUserId)) {
    await updateDoc(familyRef, {
      pendingMemberIds: [...pendingMemberIds, invitedUserId],
      updatedAt: serverTimestamp(),
    });
  }

  const invRef = await addDoc(collection(firebaseDb(), "familyInvitations"), {
    familyId,
    familyName,
    invitedUserId,
    invitedBy,
    status: "pending",
    createdAt: serverTimestamp(),
  });
  // The server saves the invitee's notification (with Accept / Decline) and pushes it.
  void sendFamilyPush({ type: "invite", invitationId: invRef.id });
}

/**
 * Tells the other person about a family event: the server (api/family-push.ts) checks the event
 * really happened, saves the note in their Notifications and pushes it to their phone. Notes for
 * other people are never written by the app itself (the rules only let you write your own inbox).
 * Best effort: the action itself is already saved.
 */
export async function sendFamilyPush(
  body:
    | { type: "invite"; invitationId: string }
    | { type: "joined"; familyId: string }
    | { type: "accepted"; invitationId: string }
    | { type: "declined"; invitationId: string }
    | { type: "history"; familyId: string; memberId: string }
    | { type: "delete-family"; familyId: string }
    | { type: "travel-expense"; familyId: string; expenseId: string }
    | { type: "travel-paid"; familyId: string; weekId: string },
) {
  try {
    const token = await firebaseAuth().currentUser?.getIdToken();
    if (!token) return;
    await fetch("/api/family-push", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    /* the in-app notification is already saved */
  }
}

/**
 * Owner only: deletes the group for everyone (members, expenses, travel weeks, budgets, open
 * invitations, join link). Done by the server so nothing is left behind; members get a note.
 */
export async function deleteFamily(familyId: string) {
  const token = await firebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ type: "delete-family", familyId }),
  });
  if (!res.ok) throw new Error(`delete failed ${res.status}`);
}

/**
 * Settings > Account > Delete Account. The server (api/family-push.ts, "delete-account") deletes
 * the groups you created, removes you from the ones you joined, erases your expenses, budgets,
 * income, notifications and AI chats, then your sign-in. `authDeleted` false = the app must still
 * delete the sign-in itself.
 */
export async function deleteMyAccount(): Promise<{ authDeleted: boolean }> {
  const token = await firebaseAuth().currentUser?.getIdToken(true);
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ type: "delete-account", confirm: "DELETE" }),
  });
  if (!res.ok) throw new Error(`delete failed ${res.status}`);
  const out = (await res.json().catch(() => ({}))) as { authDeleted?: boolean };
  return { authDeleted: !!out.authDeleted };
}

/** Owner only (rules: ownerEdit): rename the group and/or change its photo (null = remove). */
export async function updateFamilyInfo(familyId: string, patch: { familyName?: string; photoUrl?: string | null }) {
  const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.familyName !== undefined) data.familyName = patch.familyName.trim().slice(0, 100);
  if (patch.photoUrl !== undefined) data.photoUrl = patch.photoUrl === null ? deleteField() : patch.photoUrl;
  await updateDoc(doc(firebaseDb(), "families", familyId), data);
}

/** Live status of one invitation (pending / accepted / declined), or null when it is gone. */
export async function fetchInvitationStatus(invitationId: string): Promise<FamilyInvitation["status"] | null> {
  const snap = await getDoc(doc(firebaseDb(), "familyInvitations", invitationId));
  return snap.exists() ? ((snap.data()["status"] as FamilyInvitation["status"]) ?? null) : null;
}

/* ------------------------------ family join links ------------------------------ */
// familyInviteLinks/{code}: { familyId, familyName, createdBy, createdByName, active, createdAt }.
// One active link per family (families/{id}.inviteCode). Resetting turns the old link off.

export type FamilyInviteLink = {
  code: string;
  familyId: string;
  familyName: string;
  createdBy: string;
  createdByName?: string;
  active: boolean;
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
function newInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export const inviteLinkUrl = (code: string) =>
  `${typeof window !== "undefined" ? window.location.origin : "https://dream-pocket.vercel.app"}/join/${code}`;

export async function fetchInviteLink(code: string): Promise<FamilyInviteLink | null> {
  const snap = await getDoc(doc(firebaseDb(), "familyInviteLinks", code));
  return snap.exists() ? ({ code: snap.id, ...(snap.data() as Omit<FamilyInviteLink, "code">) } as FamilyInviteLink) : null;
}

async function createInviteLink(familyId: string, familyName: string, uid: string) {
  const code = newInviteCode();
  const me = await fetchUserDoc(uid);
  await setDoc(doc(firebaseDb(), "familyInviteLinks", code), {
    familyId,
    familyName,
    createdBy: uid,
    createdByName: (me?.["username"] as string) || "",
    active: true,
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(firebaseDb(), "families", familyId), { inviteCode: code, updatedAt: serverTimestamp() });
  return code;
}

/** The family's current join link code (made on first use). */
export async function getOrCreateInviteLink(familyId: string, uid: string): Promise<string> {
  const fam = await fetchFamilyById(familyId);
  if (!fam) throw new Error(t("Family not found"));
  const current = (fam as Family & { inviteCode?: string }).inviteCode;
  if (current) {
    const link = await fetchInviteLink(current);
    if (link?.active) return current;
  }
  return createInviteLink(familyId, fam.familyName, uid);
}

/** Turns the old link off and makes a new one (like WhatsApp "Reset link"). */
export async function resetInviteLink(familyId: string, uid: string): Promise<string> {
  const fam = await fetchFamilyById(familyId);
  if (!fam) throw new Error(t("Family not found"));
  const current = (fam as Family & { inviteCode?: string }).inviteCode;
  if (current) await updateDoc(doc(firebaseDb(), "familyInviteLinks", current), { active: false }).catch(() => {});
  return createInviteLink(familyId, fam.familyName, uid);
}

/** Joins the family behind a link. Returns the family id (also when already a member). */
export async function joinFamilyByLink(code: string, uid: string): Promise<string> {
  const link = await fetchInviteLink(code);
  if (!link || !link.active) throw new Error(t("This invite link is no longer valid. Ask for a new one."));
  const fam = await fetchFamilyById(link.familyId);
  if (!fam) throw new Error(t("This family no longer exists."));
  if (fam.memberIds.includes(uid)) return fam.id;

  // One write: joining and the member row (with the link's code) go together, so the rules can
  // check the joiner really holds the family's current link.
  await joinWrites(fam.id, uid, { joinedVia: "link", inviteCode: code });
  // Any invitation still waiting for this family is now answered.
  const pending = await getDocs(
    query(collection(firebaseDb(), "familyInvitations"), where("invitedUserId", "==", uid), where("status", "==", "pending")),
  );
  await Promise.all(
    pending.docs.filter((d) => d.data()["familyId"] === fam.id).map((d) => updateDoc(d.ref, { status: "accepted" })),
  );
  // The owner's note + push (saved by the server)
  void sendFamilyPush({ type: "joined", familyId: fam.id });
  return fam.id;
}

/**
 * Joining a family: adds you to memberIds and writes your member row (joined time = server time)
 * in one batch. The rules accept a join only together with that row.
 * Fallback: until the stricter rules (rules v2, 2026-12-06) are published, the old rules refuse
 * the batch, so the same two writes are made one after the other, like before.
 */
async function joinWrites(
  familyId: string,
  uid: string,
  via: { joinedVia?: "link"; inviteCode?: string } = {},
  invitationId?: string,
) {
  const db = firebaseDb();
  const famRef = doc(db, "families", familyId);
  const memberRef = doc(db, `families/${familyId}/members`, uid);
  const famPatch = { memberIds: arrayUnion(uid), pendingMemberIds: arrayRemove(uid), updatedAt: serverTimestamp() };
  const row = { userId: uid, role: "member", status: "active", joinedAt: serverTimestamp(), ...via };
  const batch = writeBatch(db);
  batch.update(famRef, famPatch);
  batch.set(memberRef, row);
  if (invitationId) batch.update(doc(db, "familyInvitations", invitationId), { status: "accepted" });
  try {
    await batch.commit();
  } catch (e) {
    if ((e as { code?: string })?.code !== "permission-denied") throw e;
    await updateDoc(famRef, famPatch);
    const { inviteCode: _code, ...oldRow } = row;
    await setDoc(memberRef, oldRow);
    if (invitationId) await updateDoc(doc(db, "familyInvitations", invitationId), { status: "accepted" });
  }
}

export async function acceptInvitation(familyId: string, userId: string, invitationId?: string) {
  const fam = await getDoc(doc(firebaseDb(), "families", familyId));
  if (!fam.exists()) return;
  await joinWrites(familyId, userId, {}, invitationId);
  // The inviter's note + push (saved by the server)
  if (invitationId) void sendFamilyPush({ type: "accepted", invitationId });
}

export async function rejectInvitation(familyId: string, userId: string, invitationId?: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) return;

  await updateDoc(familyRef, {
    pendingMemberIds: arrayRemove(userId),
    updatedAt: serverTimestamp(),
  });

  if (invitationId) {
    await updateDoc(doc(firebaseDb(), "familyInvitations", invitationId), { status: "declined" });
    // The inviter's note (saved by the server)
    void sendFamilyPush({ type: "declined", invitationId });
  }
}

export async function fetchPendingInvitations(userId: string): Promise<FamilyInvitation[]> {
  const q = query(
    collection(firebaseDb(), "familyInvitations"),
    where("invitedUserId", "==", userId),
    where("status", "==", "pending")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyInvitation, "id">) }));
}

export async function fetchFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  const snap = await getDocs(collection(firebaseDb(), `families/${familyId}/members`));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyMember, "id">) }));
}

/* ----------------------------- family budgets ----------------------------- */

export async function fetchFamilyBudgets(familyId: string): Promise<FamilyBudget[]> {
  const q = query(collection(firebaseDb(), `familyBudgets`), where("familyId", "==", familyId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyBudget, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

export async function saveFamilyMemberBudget(familyId: string, userId: string, month: string, amount: number) {
  const id = `${familyId}_${userId}_${month}`;
  const ref = doc(firebaseDb(), `familyBudgets`, id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      familyId,
      userId,
      month,
      budget: amount,
      createdAt: existing.exists() ? existing.data()["createdAt"] : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return id;
}

/* ----------------------------- family expenses ---------------------------- */

/**
 * Late joiners (src/lib/family-history.ts): the join time from which this viewer may see family
 * expenses, or null when they see everything. The rules allow a limited member only queries that
 * ask for `createdAt >= joinedAt`, with this exact value.
 */
function historySince(
  viewerUid: string,
  family: { ownerId?: string } | null,
  members: FamilyMember[],
): Timestamp | null {
  if (historyCutoff(viewerUid, family, members) === null) return null;
  return (members.find((m) => m.userId === viewerUid)?.joinedAt as Timestamp | undefined) ?? null;
}

function familyExpensesQuery(db: Firestore, familyId: string, since: Timestamp | null) {
  const c = collection(db, `families/${familyId}/expenses`);
  return since ? query(c, where("createdAt", ">=", since)) : c;
}

const newestFirst = (a: FamilyExpense, b: FamilyExpense) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/** The family's expenses this viewer may see (late joiners: only those added since they joined). */
export async function fetchFamilyExpenses(familyId: string, viewerUid: string): Promise<FamilyExpense[]> {
  const db = firebaseDb();
  const [fam, me] = await Promise.all([
    getDoc(doc(db, "families", familyId)),
    getDoc(doc(db, `families/${familyId}/members`, viewerUid)),
  ]);
  const members = me.exists() ? [{ id: me.id, ...(me.data() as Omit<FamilyMember, "id">) }] : [];
  const since = historySince(viewerUid, fam.exists() ? (fam.data() as Family) : null, members);
  const q = since
    ? familyExpensesQuery(db, familyId, since)
    : query(collection(db, `families/${familyId}/expenses`), orderBy("date", "desc"), limit(1000));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyExpense, "id">) })).sort(newestFirst);
}

export async function createFamilyExpense(familyId: string, addedBy: string, input: ExpenseInput) {
  const ref = await addDoc(collection(firebaseDb(), `families/${familyId}/expenses`), {
    familyId,
    addedBy,
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Live family page data: the family doc, members, expenses and travel weeks. Everyone sees
 * new expenses, totals and payments at once. Returns one function that stops all listeners.
 */
export function subscribeFamilyLive(
  familyId: string,
  viewerUid: string,
  on: {
    family: (f: Family) => void;
    members: (m: FamilyMember[]) => void;
    expenses: (e: FamilyExpense[]) => void;
    travelWeeks: (w: Record<string, TravelWeekDoc>) => void;
    /** The group was deleted (or you can no longer open it). */
    gone?: () => void;
  },
): () => void {
  const db = firebaseDb();
  // Expenses: listened to once the family and members are known, because a late joiner may only
  // ask for the ones added since they joined. Re-listens when that changes (owner shares history).
  let fam: Family | null = null;
  let members: FamilyMember[] | null = null;
  let expKey = "";
  let stopExpenses: (() => void) | null = null;
  const listenExpenses = () => {
    if (!fam || !members) return;
    const since = historySince(viewerUid, fam, members);
    const key = since ? `${since.seconds}.${since.nanoseconds}` : "all";
    if (key === expKey) return;
    expKey = key;
    stopExpenses?.();
    stopExpenses = onSnapshot(
      familyExpensesQuery(db, familyId, since),
      (snap) => {
        on.expenses(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: "estimate" }) as Omit<FamilyExpense, "id">) }))
            .sort(newestFirst),
        );
      },
      // Access ends when the group is deleted or you leave it; the family listener handles that.
      () => on.expenses([]),
    );
  };
  const stops = [
    onSnapshot(
      doc(db, "families", familyId),
      (snap) => {
        if (!snap.exists()) {
          if (fam) on.gone?.();
          return;
        }
        fam = { id: snap.id, ...(snap.data() as Omit<Family, "id">) };
        on.family(fam);
        listenExpenses();
      },
      () => {
        if (fam) on.gone?.();
      },
    ),
    onSnapshot(
      collection(db, `families/${familyId}/members`),
      (snap) => {
        members = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyMember, "id">) }));
        on.members(members);
        listenExpenses();
      },
      () => {
        /* no access any more (group deleted): the family listener sends you back */
      },
    ),
    () => stopExpenses?.(),
    // Travel weeks are only read when the mode is used; a missing/blocked collection is fine.
    onSnapshot(
      collection(db, `families/${familyId}/travelWeeks`),
      (snap) => on.travelWeeks(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as TravelWeekDoc]))),
      () => on.travelWeeks({}),
    ),
  ];
  return () => stops.forEach((s) => s());
}

/**
 * Owner only (checked by the caller): share the expenses added before this member joined with
 * this one member (WhatsApp-style "send history"), or hide them again. Others are not affected.
 * The member gets a note (+ push) when it is shared.
 */
export async function setMemberHistory(
  familyId: string,
  memberId: string,
  share: boolean,
) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/members`, memberId), {
    historyFrom: share ? "all" : deleteField(),
  });
  // The member's note + push (saved by the server)
  if (share) void sendFamilyPush({ type: "history", familyId, memberId });
}

/** Owner only (checked by the caller): turn Travel Tracker Mode on/off and choose who pays. */
export async function saveTravelSettings(familyId: string, uid: string, next: { enabled: boolean; payerIds: string[]; upiId?: string }, prev?: TravelSettings) {
  const travel: TravelSettings = {
    enabled: next.enabled,
    payerIds: next.payerIds,
    upiId: (next.upiId ?? prev?.upiId ?? "").trim(),
    enabledAt: next.enabled ? (prev?.enabled && prev.enabledAt ? prev.enabledAt : new Date().toISOString()) : (prev?.enabledAt ?? ""),
    enabledBy: next.enabled ? uid : (prev?.enabledBy ?? uid),
  };
  await updateDoc(doc(firebaseDb(), "families", familyId), { travel, updatedAt: serverTimestamp() });
}

/**
 * "Payment Done" for one week: in a transaction, marks every expense of the week that is not
 * paid yet as paid and records who paid and when. A second confirmation pays nothing
 * (throws "already-paid"). Never changes the expense records themselves.
 */
export async function markTravelWeekPaid(
  familyId: string,
  weekId: string,
  items: Pick<TravelExpense, "id" | "amount" | "addedBy">[],
  by: string,
  /** The payment screenshot (uploaded first). */
  proof?: string,
): Promise<TravelPayment> {
  const ref = doc(firebaseDb(), `families/${familyId}/travelWeeks`, weekId);
  return runTransaction(firebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    const next = applyPayment(snap.exists() ? (snap.data() as TravelWeekDoc) : null, items, by, new Date().toISOString(), proof);
    if (!next) throw new Error("already-paid");
    tx.set(ref, { weekId, paidIds: next.paidIds, payments: next.payments, updatedAt: serverTimestamp() }, { merge: true });
    return next.payment;
  });
}

/** Edit a group expense (rules: only the person who added it). Marks it edited for the group. */
export async function updateFamilyExpense(familyId: string, expenseId: string, input: ExpenseInput) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId), {
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    updatedAt: serverTimestamp(),
    editedAt: serverTimestamp(),
  });
}

/** Count an expense (added before Travel Tracker was on) in the travel total. Rules: own expense only. */
export async function markFamilyExpenseTravel(familyId: string, expenseId: string) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId), { travel: true, updatedAt: serverTimestamp() });
}

export async function removeFamilyExpense(familyId: string, expenseId: string) {
  await deleteDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId));
}
