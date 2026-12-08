/**
 * QA only: Settings > Delete Account (2026-12-08). Runs the REAL api/family-push.ts handler against
 * the local emulators: Google endpoints are pointed at the emulators and the ID-token signature
 * check is replaced by reading the emulator token (the emulator does not sign tokens).
 * Checks: own data + profile + sub-collections + sign-in gone; a group you own is deleted for all
 * (members get a note); a group you joined keeps going without you (your expenses stay there,
 * your budget row + member row + travel payer spot go); pending invites cleared; other people's
 * data untouched; delete-family still works after the refactor.
 * Needs: Firestore emulator :8181 + Auth emulator :9099 (project demo-dreampocket).
 * Run: node --experimental-transform-types e2e/emu/delete-account.mts
 */
import fs from "node:fs";
import { getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { AUTH, FS, PROJECT, checker, person, resetEmulators } from "./helpers.mts";
import { loadFamilyPush } from "./api-under-test.mts";

const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const { check, report } = checker();

const { POST, realFetch, cleanup } = await loadFamilyPush();

/* ---------------- admin helpers (Bearer owner skips the rules) ---------------- */
const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const toFs = (v: any): any =>
  v === null ? { nullValue: null }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toFs) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
const put = async (p: string, data: Record<string, any>) => {
  const r = await realFetch(`${DOCS}/${p}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: "Bearer owner" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)])) }),
  });
  must(r.ok, `seed ${p} ${r.status}`);
};
const fromFs = (v: any): any =>
  "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "arrayValue" in v ? (v.arrayValue.values ?? []).map(fromFs)
  : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, fromFs(x)])) : (Object.values(v)[0] as any);
const get = async (p: string) => {
  const r = await realFetch(`${DOCS}/${p}`, { headers: { authorization: "Bearer owner" } });
  if (r.status === 404) return null;
  const d = (await r.json()) as any;
  return Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, fromFs(v)]));
};
const count = async (p: string) => (((await (await realFetch(`${DOCS}/${p}`, { headers: { authorization: "Bearer owner" } })).json()) as any).documents ?? []).length;
const authUser = async (uid: string) => {
  const r = (await (await realFetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: [uid] }),
  })).json()) as any;
  return (r.users ?? []).length > 0;
};
const call = async (who: string, body: any) => {
  const token = await getAuth(getApp(who)).currentUser!.getIdToken();
  const res = await POST(new Request("http://x/api/family-push", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as any };
};

/* ---------------- seed ---------------- */
await resetEmulators();
const A = await person("Asha"); // deletes her account
const B = await person("Bala");
const C = await person("Chitra");
const month = new Date().toISOString().slice(0, 7);
const ts = new Date().toISOString();

for (const [id, u] of [["e1", A.uid], ["e2", A.uid], ["eb", B.uid]] as const) await put(`expenses/${id}`, { userId: u, title: id, amount: 100, date: ts.slice(0, 10) });
await put(`budgets/${A.uid}_${month}`, { userId: A.uid, month, amount: 5000 });
await put(`budgets/${B.uid}_${month}`, { userId: B.uid, month, amount: 7000 });
await put(`monthlyIncome/${A.uid}_${month}`, { userId: A.uid, month, amount: 30000 });
await put(`users/${A.uid}/aiChats/c1`, { role: "user", text: "hi" });
await put(`users/${A.uid}/notifications/n1`, { title: "x" });
await put(`users/${A.uid}/notificationsBin/b1`, { title: "y" });
await put(`users/${A.uid}/fcmTokens/t1`, { token: "abc" });
// G1: Asha owns it, Bala is a member
await put(`families/G1`, { familyName: "Asha Home", ownerId: A.uid, memberIds: [A.uid, B.uid], pendingMemberIds: [], inviteCode: "CODEG1abcdefgh" });
await put(`families/G1/members/${A.uid}`, { userId: A.uid, role: "owner", status: "active" });
await put(`families/G1/members/${B.uid}`, { userId: B.uid, role: "member", status: "active" });
await put(`families/G1/expenses/x1`, { familyId: "G1", addedBy: B.uid, amount: 50, title: "milk" });
await put(`families/G1/travelWeeks/w1`, { paidIds: [] });
await put(`familyBudgets/G1_${B.uid}_${month}`, { familyId: "G1", userId: B.uid, month, budget: 900 });
await put(`familyInviteLinks/CODEG1abcdefgh`, { familyId: "G1", familyName: "Asha Home", createdBy: A.uid, active: true });
await put(`familyInvitations/i1`, { familyId: "G1", familyName: "Asha Home", invitedUserId: C.uid, invitedBy: A.uid, status: "pending" });
// G2: Bala owns it, Asha joined and is a travel payer
await put(`families/G2`, { familyName: "Bala Trip", ownerId: B.uid, memberIds: [B.uid, A.uid], pendingMemberIds: [], travel: { enabled: true, payerIds: [A.uid, B.uid], upiId: "" } });
await put(`families/G2/members/${B.uid}`, { userId: B.uid, role: "owner", status: "active" });
await put(`families/G2/members/${A.uid}`, { userId: A.uid, role: "member", status: "active" });
await put(`families/G2/expenses/y1`, { familyId: "G2", addedBy: A.uid, amount: 70, title: "fuel" });
await put(`familyBudgets/G2_${A.uid}_${month}`, { familyId: "G2", userId: A.uid, month, budget: 400 });
await put(`familyBudgets/G2_${B.uid}_${month}`, { familyId: "G2", userId: B.uid, month, budget: 800 });
// G3: Chitra owns it and has invited Asha (pending)
await put(`families/G3`, { familyName: "Chitra Club", ownerId: C.uid, memberIds: [C.uid], pendingMemberIds: [A.uid] });
await put(`familyInvitations/i2`, { familyId: "G3", familyName: "Chitra Club", invitedUserId: A.uid, invitedBy: C.uid, status: "pending" });

/* ---------------- run ---------------- */
await check("delete-account without the confirm word is refused", async () => {
  const r = await call("Asha", { type: "delete-account" });
  must(r.status === 400, `status ${r.status}`);
  must(await get(`users/${A.uid}`), "profile already gone");
});

let res: any;
await check("delete-account runs and removes the sign-in", async () => {
  res = await call("Asha", { type: "delete-account", confirm: "DELETE" });
  must(res.status === 200, `status ${res.status} ${JSON.stringify(res.body)}`);
  must(res.body.authDeleted === true, `authDeleted ${JSON.stringify(res.body)}`);
  must(!(await authUser(A.uid)), "auth user still there");
});
await check("own data, profile and sub-collections are gone", async () => {
  for (const p of ["expenses/e1", "expenses/e2", `budgets/${A.uid}_${month}`, `monthlyIncome/${A.uid}_${month}`, `users/${A.uid}`])
    must(!(await get(p)), `${p} still there`);
  for (const sub of ["aiChats", "notifications", "notificationsBin", "fcmTokens"]) must((await count(`users/${A.uid}/${sub}`)) === 0, `${sub} left`);
});
await check("group she owned is deleted for everyone, Bala gets a note", async () => {
  must(!(await get("families/G1")), "G1 still there");
  for (const sub of ["members", "expenses", "travelWeeks"]) must((await count(`families/G1/${sub}`)) === 0, `G1 ${sub} left`);
  must(!(await get(`familyBudgets/G1_${B.uid}_${month}`)), "G1 budget left");
  must(!(await get("familyInviteLinks/CODEG1abcdefgh")), "G1 link left");
  must(!(await get("familyInvitations/i1")), "G1 invitation left");
  const note = await get(`users/${B.uid}/notifications/deleted-G1-${B.uid}`);
  must(note && String(note.title).includes("Group deleted"), `note ${JSON.stringify(note)}`);
});
await check("group she joined goes on without her (her expense stays)", async () => {
  const g2 = await get("families/G2");
  must(g2, "G2 gone");
  must(JSON.stringify(g2!.memberIds) === JSON.stringify([B.uid]), `memberIds ${JSON.stringify(g2!.memberIds)}`);
  must(JSON.stringify(g2!.travel.payerIds) === JSON.stringify([B.uid]), `payers ${JSON.stringify(g2!.travel)}`);
  must(!(await get(`families/G2/members/${A.uid}`)), "her member row left");
  must(await get(`families/G2/members/${B.uid}`), "owner row gone");
  must(await get("families/G2/expenses/y1"), "her group expense was removed");
  must(!(await get(`familyBudgets/G2_${A.uid}_${month}`)), "her group budget left");
  must(await get(`familyBudgets/G2_${B.uid}_${month}`), "Bala's group budget gone");
});
await check("pending invite to her is cleared", async () => {
  must(!(await get("familyInvitations/i2")), "invitation left");
  const g3 = await get("families/G3");
  must(g3 && (g3.pendingMemberIds ?? []).length === 0 && g3.memberIds.length === 1, `G3 ${JSON.stringify(g3)}`);
});
await check("other people's data is untouched", async () => {
  must(await get("expenses/eb"), "Bala's expense gone");
  must(await get(`budgets/${B.uid}_${month}`), "Bala's budget gone");
  must(await get(`users/${B.uid}`), "Bala's profile gone");
  must(await get(`users/${C.uid}`), "Chitra's profile gone");
  must(await authUser(B.uid), "Bala's sign-in gone");
});
await check("delete-family still works (refactor) and only for the owner", async () => {
  const no = await call("Chitra", { type: "delete-family", familyId: "G2" });
  must(no.status === 403, `non-owner status ${no.status}`);
  const ok = await call("Bala", { type: "delete-family", familyId: "G2" });
  must(ok.status === 200, `owner status ${ok.status}`);
  must(!(await get("families/G2")), "G2 still there");
  must((await count("families/G2/expenses")) === 0, "G2 expenses left");
  must(!(await get(`familyBudgets/G2_${B.uid}_${month}`)), "G2 budget left");
});

cleanup();
report();
process.exit(0);
