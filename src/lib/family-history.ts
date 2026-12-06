/**
 * Family history for late joiners (like WhatsApp's "send message history" choice).
 *
 * A member who joins a family group does not see expenses that were added before they joined,
 * unless the owner shares the earlier history with that one person (members/{uid}.historyFrom =
 * "all"). Other members are not affected. The owner always sees everything.
 *
 * Only members who joined on/after HISTORY_RULE_START are limited, so people who were already in
 * a group keep seeing what they could see before this rule existed.
 * Pure (no Firebase); every screen that shows family expenses filters through visibleExpenses.
 */

export const HISTORY_RULE_START = Date.parse("2026-12-06T00:00:00Z") / 1000;

export type HistoryMember = {
  userId: string;
  role?: string;
  joinedAt?: { seconds: number } | null;
  /** "all" = the owner shared the history from before they joined. */
  historyFrom?: string | null;
};

/** Seconds: expenses added before this are hidden from the viewer. null = sees everything. */
export function historyCutoff(
  viewerUid: string | null | undefined,
  family: { ownerId?: string } | null | undefined,
  members: HistoryMember[],
): number | null {
  if (!viewerUid || !family) return null;
  if (family.ownerId === viewerUid) return null;
  const me = members.find((m) => m.userId === viewerUid);
  if (!me || me.role === "owner" || me.historyFrom === "all") return null;
  const joined = me.joinedAt?.seconds;
  if (!joined || joined < HISTORY_RULE_START) return null;
  return joined;
}

/** True when this member's earlier history is limited (and so the owner can share it). */
export const historyLimited = (m: HistoryMember | undefined, ownerId?: string) =>
  !!m && m.userId !== ownerId && m.role !== "owner" && (m.joinedAt?.seconds ?? 0) >= HISTORY_RULE_START;

/** Expenses the viewer may see. One still being saved (no time yet) is new, so it shows. */
export function visibleExpenses<T extends { createdAt?: { seconds: number } | null }>(xs: T[], cutoff: number | null): T[] {
  if (cutoff === null) return xs;
  return xs.filter((e) => (e.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER) >= cutoff);
}
