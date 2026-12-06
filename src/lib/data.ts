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
} from "firebase/firestore";

import { firebaseAuth, firebaseDb } from "./firebase";
import { t } from "./i18n";
import type { Budget, Income, Expense, Family, FamilyMember, FamilyBudget, FamilyExpense, FamilyInvitation } from "./expense-utils";
import { applyPayment, type TravelSettings, type TravelWeekDoc, type TravelPayment, type TravelExpense } from "./travel";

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

  try {
    const inviter = await fetchUserDoc(invitedBy);
    const inviterName = (inviter?.["username"] as string) || "Someone";
    const { addNotificationHistory } = await import("./notificationHistory");
    // Shows in the invitee's Notifications with Accept / Decline (see the notifications page).
    await addNotificationHistory(invitedUserId, {
      title: "Family invitation",
      body: `${inviterName} invited you to join the ${familyName} family.`,
      type: "family",
      read: false,
      route: "/family-budget?invites=1",
      data: { category: "family", kind: "family-invite", invitationId: invRef.id, familyId, familyName, inviterName },
      createdAt: new Date().toISOString(),
    });
  } catch (e) {
    console.warn("invite notification not saved", e);
  }
  void sendFamilyPush({ type: "invite", invitationId: invRef.id });
}

/** Asks the server to push a family event to the other person's phone. Best effort. */
export async function sendFamilyPush(
  body:
    | { type: "invite"; invitationId: string }
    | { type: "joined"; familyId: string }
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

  await updateDoc(doc(firebaseDb(), "families", fam.id), {
    memberIds: arrayUnion(uid),
    pendingMemberIds: arrayRemove(uid),
    updatedAt: serverTimestamp(),
  });
  await setDoc(doc(firebaseDb(), `families/${fam.id}/members`, uid), {
    userId: uid,
    role: "member",
    status: "active",
    joinedAt: serverTimestamp(),
    joinedVia: "link",
  });
  // Any invitation still waiting for this family is now answered.
  const pending = await getDocs(
    query(collection(firebaseDb(), "familyInvitations"), where("invitedUserId", "==", uid), where("status", "==", "pending")),
  );
  await Promise.all(
    pending.docs.filter((d) => d.data()["familyId"] === fam.id).map((d) => updateDoc(d.ref, { status: "accepted" })),
  );

  try {
    const me = await fetchUserDoc(uid);
    const name = (me?.["username"] as string) || "Someone";
    const { addNotificationHistory } = await import("./notificationHistory");
    await addNotificationHistory(fam.ownerId, {
      title: "New family member",
      body: `${name} joined ${fam.familyName} with your invite link.`,
      type: "family",
      read: false,
      route: `/family-budget/${fam.id}`,
      data: { category: "family", kind: "family-joined", familyId: fam.id },
      createdAt: new Date().toISOString(),
    });
  } catch {
    /* joining worked; the owner's note is a bonus */
  }
  void sendFamilyPush({ type: "joined", familyId: fam.id });
  return fam.id;
}

export async function acceptInvitation(familyId: string, userId: string, invitationId?: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) return;

  const pendingMemberIds = (fam.data()?.["pendingMemberIds"] as string[]) || [];
  const memberIds = (fam.data()?.["memberIds"] as string[]) || [];

  await updateDoc(familyRef, {
    pendingMemberIds: pendingMemberIds.filter((id) => id !== userId),
    memberIds: [...new Set([...memberIds, userId])],
    updatedAt: serverTimestamp(),
  });

  const memberRef = doc(firebaseDb(), `families/${familyId}/members`, userId);
  await setDoc(memberRef, {
    userId: userId,
    role: "member",
    status: "active",
    joinedAt: serverTimestamp(),
  });

  if (invitationId) {
    const invRef = doc(firebaseDb(), "familyInvitations", invitationId);
    const invDoc = await getDoc(invRef);
    await updateDoc(invRef, { status: "accepted" });

    if (invDoc.exists()) {
      const invitedBy = invDoc.data()?.["invitedBy"];
      if (invitedBy) {
        try {
          const { addNotificationHistory } = await import("./notificationHistory");
          const userDoc = await fetchUserDoc(userId);
          const userName = userDoc?.username || "A user";
          const familyName = fam.data()?.["familyName"] || "the family";
          await addNotificationHistory(invitedBy, {
            title: "Invitation accepted",
            body: `${userName} has accepted your invitation to join ${familyName}.`,
            type: "family",
            read: false,
            route: `/family-budget/${familyId}`,
            data: { category: "family", kind: "family-joined", familyId },
            createdAt: new Date().toISOString()
          });
        } catch(e) {}
      }
    }
  }
}

export async function rejectInvitation(familyId: string, userId: string, invitationId?: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) return;

  const pendingMemberIds = (fam.data()?.["pendingMemberIds"] as string[]) || [];

  await updateDoc(familyRef, {
    pendingMemberIds: pendingMemberIds.filter((id) => id !== userId),
    updatedAt: serverTimestamp(),
  });

  if (invitationId) {
    const invRef = doc(firebaseDb(), "familyInvitations", invitationId);
    const invDoc = await getDoc(invRef);
    await updateDoc(invRef, { status: "declined" });

    if (invDoc.exists()) {
      const invitedBy = invDoc.data()?.["invitedBy"];
      if (invitedBy) {
        try {
          const { addNotificationHistory } = await import("./notificationHistory");
          const userDoc = await fetchUserDoc(userId);
          const userName = userDoc?.username || "A user";
          const familyName = fam.data()?.["familyName"] || "the family";
          await addNotificationHistory(invitedBy, {
            title: "Invitation Declined",
            body: `${userName} has declined your invitation to join ${familyName}.`,
            type: "family",
            read: false,
            createdAt: new Date().toISOString()
          });
        } catch(e) {}
      }
    }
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

export async function fetchFamilyExpenses(familyId: string): Promise<FamilyExpense[]> {
  const q = query(
    collection(firebaseDb(), `families/${familyId}/expenses`),
    orderBy("date", "desc"),
    limit(1000)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyExpense, "id">) }));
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
  on: {
    family: (f: Family) => void;
    members: (m: FamilyMember[]) => void;
    expenses: (e: FamilyExpense[]) => void;
    travelWeeks: (w: Record<string, TravelWeekDoc>) => void;
  },
): () => void {
  const db = firebaseDb();
  const stops = [
    onSnapshot(doc(db, "families", familyId), (snap) => {
      if (snap.exists()) on.family({ id: snap.id, ...(snap.data() as Omit<Family, "id">) });
    }),
    onSnapshot(collection(db, `families/${familyId}/members`), (snap) => {
      on.members(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyMember, "id">) })));
    }),
    onSnapshot(collection(db, `families/${familyId}/expenses`), (snap) => {
      on.expenses(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: "estimate" }) as Omit<FamilyExpense, "id">) }))
          .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
      );
    }),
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
 * The member gets an in-app note when it is shared.
 */
export async function setMemberHistory(
  familyId: string,
  memberId: string,
  share: boolean,
  note?: { familyName: string; byName: string },
) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/members`, memberId), {
    historyFrom: share ? "all" : deleteField(),
  });
  if (share && note) {
    const { addNotificationHistory } = await import("./notificationHistory");
    await addNotificationHistory(memberId, {
      title: "📜 Earlier history shared",
      body: `${note.byName} shared the earlier expenses of ${note.familyName} with you.`,
      type: "family",
      read: false,
      route: `/family-budget/${familyId}`,
      data: { category: "family" },
      createdAt: new Date().toISOString(),
    } as any).catch(() => {});
  }
}

/** Owner only (checked by the caller): turn Travel Tracker Mode on/off and choose who pays. */
export async function saveTravelSettings(familyId: string, uid: string, next: { enabled: boolean; payerIds: string[] }, prev?: TravelSettings) {
  const travel: TravelSettings = {
    enabled: next.enabled,
    payerIds: next.payerIds,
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
): Promise<TravelPayment> {
  const ref = doc(firebaseDb(), `families/${familyId}/travelWeeks`, weekId);
  return runTransaction(firebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    const next = applyPayment(snap.exists() ? (snap.data() as TravelWeekDoc) : null, items, by, new Date().toISOString());
    if (!next) throw new Error("already-paid");
    tx.set(ref, { weekId, paidIds: next.paidIds, payments: next.payments, updatedAt: serverTimestamp() }, { merge: true });
    return next.payment;
  });
}

export async function removeFamilyExpense(familyId: string, expenseId: string) {
  await deleteDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId));
}
