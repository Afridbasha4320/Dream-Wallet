/**
 * Voice expense entry, browser side: records a short clip with the phone's own
 * recorder (MediaRecorder: Chrome/Android, Safari/iPhone, Firefox, Edge) and asks
 * /api/voice-expense to write it down and pull out the expenses. The clip lives
 * only in memory and is dropped after the request; nothing is uploaded elsewhere.
 */
import { firebaseAuth } from "./firebase";
import { todayISO } from "./expense-utils";
import { t } from "./i18n";

export type VoiceExpense = {
  title: string;
  amount: number | null;
  category: string;
  customCategory: string;
  date: string | null;
  dateSaid: boolean;
  paymentType: string | null;
  upiApp: string | null;
  notes: string;
  kind: "expense" | "profit";
};

export type VoiceResult = {
  transcript: string;
  language: string;
  languageName: string;
  question: string;
  expenses: VoiceExpense[];
};

export const MAX_RECORDING_MS = 60_000;

/** What this browser can do. `mic` false = offer typing instead (old browsers, http pages, some in-app webviews). */
export function voiceSupport() {
  const w = typeof window === "undefined" ? undefined : window;
  const mic =
    !!w &&
    w.isSecureContext !== false &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof w.MediaRecorder !== "undefined";
  return { mic };
}

function pickMime(): string {
  const options = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
  for (const m of options) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* older Safari throws on unknown types */
    }
  }
  return "";
}

export type RecorderError = "denied" | "no-mic" | "busy" | "unsupported";

/** Microphone + recorder + live level meter. One instance per recording. */
export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levels = new Uint8Array(64);
  mime = "";
  startedAt = 0;

  async start(): Promise<void> {
    if (!voiceSupport().mic) throw "unsupported" satisfies RecorderError;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === "NotAllowedError" || name === "SecurityError") throw "denied" satisfies RecorderError;
      if (name === "NotFoundError" || name === "OverconstrainedError") throw "no-mic" satisfies RecorderError;
      if (name === "NotReadableError" || name === "AbortError") throw "busy" satisfies RecorderError;
      throw "unsupported" satisfies RecorderError;
    }
    const mime = pickMime();
    try {
      this.recorder = new MediaRecorder(this.stream, {
        ...(mime ? { mimeType: mime } : {}),
        audioBitsPerSecond: 32_000,
      });
    } catch {
      this.release();
      throw "unsupported" satisfies RecorderError;
    }
    this.mime = (this.recorder.mimeType || mime || "audio/webm").split(";")[0]!;
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(500);
    this.startedAt = Date.now();

    // Level meter for the animation (fails quietly: the recording still works without it).
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.75;
      src.connect(this.analyser);
      void this.ctx.resume?.();
    } catch {
      this.analyser = null;
    }
  }

  /** 0..1 loudness right now. */
  level(): number {
    if (!this.analyser) return 0;
    this.analyser.getByteFrequencyData(this.levels);
    let sum = 0;
    for (let i = 2; i < 40; i++) sum += this.levels[i]!;
    return Math.min(1, sum / (38 * 160));
  }

  /** Frequency bars 0..1 for the waveform. */
  bars(count: number): number[] {
    if (!this.analyser) return Array.from({ length: count }, () => 0);
    this.analyser.getByteFrequencyData(this.levels);
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(Math.min(1, (this.levels[2 + Math.floor((i * 36) / count)] ?? 0) / 200));
    return out;
  }

  /** Everything recorded so far (for the live transcript). */
  snapshot(): Blob | null {
    return this.chunks.length ? new Blob(this.chunks, { type: this.mime }) : null;
  }

  stop(): Promise<Blob | null> {
    return new Promise((resolve) => {
      const rec = this.recorder;
      if (!rec || rec.state === "inactive") {
        resolve(this.snapshot());
        this.release();
        return;
      }
      rec.onstop = () => {
        resolve(this.snapshot());
        this.release();
      };
      try {
        rec.stop();
      } catch {
        resolve(this.snapshot());
        this.release();
      }
    });
  }

  cancel() {
    try {
      if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      /* already stopped */
    }
    this.chunks = [];
    this.release();
  }

  private release() {
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export class VoiceApiError extends Error {
  constructor(
    message: string,
    /** Server's short reason ("gemini-3.1-flash-lite 429, ..."), shown small so a screenshot tells us why. */
    readonly why = "",
    readonly code = "",
    readonly status = 0,
  ) {
    super(message);
  }
}

function apiMessage(status: number, code: unknown): string {
  if (status === 401) return t("Please sign in again.");
  if (code === "not-configured") return t("Voice entry is not switched on yet. Please type your expense.");
  if (status === 413) return t("The recording is too long. Keep it under a minute.");
  if (status === 415 || code === "bad-audio") return t("Could not read that recording. Please try again.");
  if (code === "timeout") return t("That took too long. Please try again.");
  if (code === "busy") return t("The AI is busy right now. Wait a few seconds and tap Try again.");
  if (code === "limit") return t("Voice entry reached its AI limit for now. Please type your expense, or try again later.");
  return t("Could not understand that right now. Please try again.");
}

async function post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const user = firebaseAuth().currentUser;
  if (!user) throw new VoiceApiError(t("Please sign in again."));
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new VoiceApiError(t("You're offline. Voice entry needs internet; you can still fill the form by hand."));
  }
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch("/api/voice-expense", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new VoiceApiError(t("You seem to be offline. Check your internet and try again."));
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new VoiceApiError(
      apiMessage(res.status, data.code),
      typeof data.why === "string" ? data.why.slice(0, 160) : `HTTP ${res.status}`,
      typeof data.code === "string" ? data.code : "",
      res.status,
    );
  }
  return data;
}

/** Live words while the user is still talking. Errors are ignored by the caller. */
export async function transcribePartial(blob: Blob, languageHint: string, signal: AbortSignal): Promise<string> {
  const data = await post({ mode: "partial", audio: { data: await blobToBase64(blob), mime: blob.type }, languageHint }, signal);
  return typeof data.transcript === "string" ? data.transcript : "";
}

export async function understandExpense(input: {
  blob?: Blob | null;
  text?: string;
  /** true = `text` came from the live speech recognizer, not the keyboard. */
  spoken?: boolean;
  languageHint: string;
  defaultDate: string;
  categories: string[];
  budget: boolean;
  previous?: VoiceExpense[];
  signal?: AbortSignal;
}): Promise<VoiceResult> {
  const body = {
      mode: "final",
      ...(input.blob
        ? { audio: { data: await blobToBase64(input.blob), mime: input.blob.type } }
        : { text: input.text, ...(input.spoken ? { source: "speech" } : {}) }),
      languageHint: input.languageHint,
      today: todayISO(),
      defaultDate: input.defaultDate,
      categories: input.categories,
      budget: input.budget,
      ...(input.previous?.length
        ? {
            previous: input.previous.map((e) => ({
              name: e.title,
              amount: e.amount ?? 0,
              category: e.category === "Other" && e.customCategory ? e.customCategory : e.category,
              date: e.date ?? "",
              paymentType: e.paymentType ?? "",
              upiApp: e.upiApp ?? "",
              notes: e.notes,
              kind: e.kind,
            })),
          }
        : {}),
  };
  let data: Record<string, unknown>;
  try {
    data = await post(body, input.signal);
  } catch (err) {
    // Google busy for every model: one quiet second try after a short pause before showing an error.
    if (!(err instanceof VoiceApiError) || err.code !== "busy" || input.signal?.aborted) throw err;
    await new Promise((r) => setTimeout(r, 2500));
    if (input.signal?.aborted) throw err;
    data = await post(body, input.signal);
  }
  return {
    transcript: String(data.transcript ?? ""),
    language: String(data.language ?? ""),
    languageName: String(data.languageName ?? ""),
    question: String(data.question ?? ""),
    expenses: Array.isArray(data.expenses) ? (data.expenses as VoiceExpense[]) : [],
  };
}
