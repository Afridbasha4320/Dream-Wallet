/**
 * Safety net for half-typed forms: Android can close a backgrounded app, and an app update
 * reloads the page. The form keeps a copy of what was typed in localStorage (per user + form)
 * and fills it back in when it opens again. Cleared on save and on the form's own Back button.
 */

const PREFIX = "dp-draft:";
/** Older drafts are dropped: after half a day nobody expects yesterday's half-typed entry. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

type Stored<T> = { at: number; values: T };

const storageKey = (uid: string, key: string) => `${PREFIX}${uid}:${key}`;

export function loadDraft<T>(uid: string | undefined, key: string | undefined): T | null {
  if (!uid || !key) return null;
  try {
    const raw = localStorage.getItem(storageKey(uid, key));
    if (!raw) return null;
    const d = JSON.parse(raw) as Stored<T>;
    if (!d || typeof d.at !== "number" || Date.now() - d.at > MAX_AGE_MS) {
      localStorage.removeItem(storageKey(uid, key));
      return null;
    }
    return d.values;
  } catch {
    return null;
  }
}

export function saveDraft<T>(uid: string | undefined, key: string | undefined, values: T) {
  if (!uid || !key) return;
  try {
    localStorage.setItem(storageKey(uid, key), JSON.stringify({ at: Date.now(), values } satisfies Stored<T>));
  } catch {
    /* storage full or blocked: no safety net, the form still works */
  }
}

export function clearDraft(uid: string | undefined, key: string | undefined) {
  if (!uid || !key) return;
  try {
    localStorage.removeItem(storageKey(uid, key));
  } catch {
    /* ignore */
  }
}

/** Age of a saved draft in ms, or null (used by Home to offer "continue your expense"). */
export function draftAge(uid: string | undefined, key: string): number | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(storageKey(uid, key));
    if (!raw) return null;
    const d = JSON.parse(raw) as Stored<unknown>;
    const age = Date.now() - d.at;
    return age >= 0 && age <= MAX_AGE_MS ? age : null;
  } catch {
    return null;
  }
}
