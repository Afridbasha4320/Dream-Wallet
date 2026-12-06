import {
  addDoc,
  collection,
  deleteDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";

import { firebaseAuth, firebaseDb } from "./firebase";
import { todayISO } from "./expense-utils";
import { getLanguage, t } from "./i18n";

export type DreamChart = {
  kind: "pie" | "bar";
  title: string;
  data: { name: string; value: number }[];
};

export type DreamMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  chart?: DreamChart | null;
  createdAt: number;
};

const localKey = (uid: string) => `dream-ai-chat:${uid}`;

function readLocal(uid: string): DreamMessage[] {
  try {
    return JSON.parse(localStorage.getItem(localKey(uid)) || "[]") as DreamMessage[];
  } catch {
    return [];
  }
}
function writeLocal(uid: string, list: DreamMessage[]) {
  try {
    localStorage.setItem(localKey(uid), JSON.stringify(list.slice(-60)));
  } catch {
    /* storage full or blocked: history just won't persist locally */
  }
}

/** Chat history lives in users/{uid}/aiChats; a local copy covers offline / rules not deployed yet. */
export async function loadDreamChat(uid: string): Promise<DreamMessage[]> {
  try {
    const snap = await getDocs(
      query(collection(firebaseDb(), "users", uid, "aiChats"), orderBy("createdAt", "desc"), limit(60)),
    );
    const list = snap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: d.id,
          role: v.role === "user" ? "user" : "assistant",
          text: String(v.text ?? ""),
          chart: (v.chart as DreamChart | null) ?? null,
          createdAt: v.createdAt?.toMillis?.() ?? (Number(v.clientAt) || 0),
        } satisfies DreamMessage;
      })
      .reverse();
    if (list.length) return list;
  } catch {
    /* fall through to the local copy */
  }
  return readLocal(uid);
}

export async function saveDreamMessage(uid: string, msg: DreamMessage, all: DreamMessage[]) {
  writeLocal(uid, all);
  try {
    await addDoc(collection(firebaseDb(), "users", uid, "aiChats"), {
      role: msg.role,
      text: msg.text,
      chart: msg.chart ?? null,
      clientAt: msg.createdAt,
      createdAt: serverTimestamp(),
    });
  } catch {
    /* local copy already saved */
  }
}

export async function clearDreamChat(uid: string) {
  writeLocal(uid, []);
  try {
    const snap = await getDocs(collection(firebaseDb(), "users", uid, "aiChats"));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    /* ignore */
  }
}

export async function askDreamAI(
  question: string,
  history: DreamMessage[],
): Promise<{ answer: string; chart: DreamChart | null }> {
  const user = firebaseAuth().currentUser;
  if (!user) throw new Error(t("Please sign in again."));
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch("/api/dream-ai", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        question,
        today: todayISO(),
        lang: getLanguage(),
        history: history.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      }),
    });
  } catch {
    throw new Error(t("You seem to be offline. Check your internet and try again."));
  }
  const type = res.headers.get("content-type") || "";
  if (!type.includes("application/json")) {
    throw new Error(t("Dream AI is not available here yet. Please try on the live app."));
  }
  const body = (await res.json()) as { answer?: string; chart?: DreamChart | null; error?: string };
  if (!res.ok || !body.answer) throw new Error(body.error || t("Dream AI could not answer. Try again."));
  return { answer: body.answer, chart: body.chart ?? null };
}
