/**
 * Live speech-to-text with the phone's own recognizer (Web Speech API:
 * Chrome/Android, Edge, Safari/iPhone 14.5+). The words show up while the user
 * is still talking; when they stop, the finished TEXT goes to /api/voice-expense.
 *
 * Browsers without it (Firefox, some in-app webviews) or a recognizer that
 * refuses (no Siri on iPhone, language not offered, no speech server) fall back
 * to the recorded-audio path in `voice.ts`. The two are never run together:
 * on Android the recognizer and getUserMedia fight over the microphone.
 */

type Alt = { transcript: string; confidence?: number };
type ResultLike = { isFinal: boolean; length: number; [i: number]: Alt };
type ResultListLike = { length: number; [i: number]: ResultLike };

type RecognitionEvent = { resultIndex: number; results: ResultListLike };
type RecognitionErrorEvent = { error: string; message?: string };

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onsoundstart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Set once the recognizer has refused on this device, so later taps go straight to the audio path. */
let broken = false;
const BROKEN_KEY = "dp-speech-broken";
try {
  broken = typeof sessionStorage !== "undefined" && sessionStorage.getItem(BROKEN_KEY) === "1";
} catch {
  /* private mode */
}
function markBroken() {
  broken = true;
  try {
    sessionStorage.setItem(BROKEN_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function speechSupported(): boolean {
  if (broken || !ctor()) return false;
  if (typeof window !== "undefined" && window.isSecureContext === false) return false;
  return true;
}

/** Recognizer language for a voice-language choice: the picked language, else the app's language, as an India locale. */
export function speechLang(choice: string, appLang: string): string {
  const code = choice && choice !== "auto" ? choice : appLang || "en";
  const map: Record<string, string> = {
    en: "en-IN", te: "te-IN", hi: "hi-IN", ta: "ta-IN", kn: "kn-IN", ml: "ml-IN", mr: "mr-IN", bn: "bn-IN",
    gu: "gu-IN", pa: "pa-Guru-IN", ur: "ur-IN", or: "or-IN", as: "as-IN",
    es: "es-ES", fr: "fr-FR", de: "de-DE", pt: "pt-BR", ar: "ar-SA", zh: "zh-CN", ja: "ja-JP", ru: "ru-RU", id: "id-ID",
  };
  return map[code] ?? "en-IN";
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Text of one recognizer session. Some Android Chrome builds repeat the whole
 * sentence in every final result ("I spent", "I spent 150", "I spent 150 on bus"),
 * so a final that starts with the previous final replaces it instead of adding to it.
 */
export function joinResults(results: ResultListLike): { final: string; interim: string } {
  const finals: string[] = [];
  let interim = "";
  for (let i = 0; i < results.length; i++) {
    const r = results[i]!;
    const text = norm(r[0]?.transcript ?? "");
    if (!text) continue;
    if (r.isFinal) {
      const prev = finals[finals.length - 1];
      if (prev !== undefined && text.toLowerCase().startsWith(prev.toLowerCase())) finals[finals.length - 1] = text;
      else if (prev !== undefined && prev.toLowerCase().startsWith(text.toLowerCase())) continue;
      else finals.push(text);
    } else {
      interim = norm(`${interim} ${text}`);
    }
  }
  const final = finals.join(" ");
  // Same Android quirk on the interim side: the interim may already contain the finals.
  if (interim && final && interim.toLowerCase().startsWith(final.toLowerCase())) interim = norm(interim.slice(final.length));
  return { final, interim };
}

/** Joins session texts, dropping a session that only repeats the end of the previous one. */
export function appendText(before: string, next: string): string {
  const a = norm(before);
  const b = norm(next);
  if (!a) return b;
  if (!b) return a;
  if (a.toLowerCase().endsWith(b.toLowerCase())) return a;
  if (b.toLowerCase().startsWith(a.toLowerCase())) return b;
  return `${a} ${b}`;
}

/** Errors after which the recorded-audio path should take over. */
const FALLBACK_ERRORS = new Set(["service-not-allowed", "language-not-supported", "network", "audio-capture", "bad-grammar"]);

export type SpeechStop = { text: string };
export type SpeechFail = "fallback";

/**
 * One listening session. `onText` gets the full text so far (said + still being
 * heard) on every change. Android ends a session after a pause even in continuous
 * mode, so it is restarted until `stop()`; the text so far is kept.
 */
export class LiveSpeech {
  private rec: Recognition | null = null;
  private said = "";
  private session = { final: "", interim: "" };
  private running = false;
  private stopping: ((v: SpeechStop) => void) | null = null;
  private restarts = 0;
  private heardSomething = false;
  private openedAt = 0;
  private quickEnds = 0;
  startedAt = 0;
  /** Last time words or sound came in (drives the "speaking" animation). */
  lastActivity = 0;

  constructor(
    private lang: string,
    private onText: (text: string) => void,
    /** The recognizer gave up: use the audio path. `text` = what was heard before it. */
    private onFail: (why: SpeechFail, text: string) => void,
  ) {}

  text(): string {
    return appendText(this.said, appendText(this.session.final, this.session.interim));
  }

  start() {
    const C = ctor();
    if (!C) {
      this.onFail("fallback", "");
      return;
    }
    this.running = true;
    this.startedAt = Date.now();
    this.lastActivity = 0;
    this.open(C);
  }

  private open(C: RecognitionCtor) {
    let rec: Recognition;
    try {
      rec = new C();
      rec.lang = this.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
    } catch {
      this.fail("fallback");
      return;
    }
    this.rec = rec;
    this.openedAt = Date.now();
    this.session = { final: "", interim: "" };

    rec.onresult = (e) => {
      if (this.rec !== rec) return;
      this.session = joinResults(e.results);
      this.heardSomething ||= !!(this.session.final || this.session.interim);
      this.lastActivity = Date.now();
      this.onText(this.text());
    };
    rec.onsoundstart = rec.onspeechstart = () => {
      this.lastActivity = Date.now();
    };
    rec.onerror = (e) => {
      if (this.rec !== rec) return;
      const err = e.error;
      if (err === "no-speech" || err === "aborted") return; // onend restarts / stop() finishes
      // "not-allowed": mic blocked, or (iPhone) dictation switched off. The audio path then asks for the
      // mic itself and shows the right message if it really is blocked.
      if (FALLBACK_ERRORS.has(err)) markBroken();
      this.fail("fallback");
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      // Keep what this session heard (interim included: a stop can end before it turns final).
      this.said = appendText(this.said, appendText(this.session.final, this.session.interim));
      this.session = { final: "", interim: "" };
      if (this.stopping) {
        this.finishStop();
        return;
      }
      if (!this.running) return;
      // A recognizer that closes at once again and again without hearing anything is not working here.
      this.quickEnds = Date.now() - this.openedAt < 800 && !this.heardSomething ? this.quickEnds + 1 : 0;
      if (++this.restarts > 40 || this.quickEnds >= 3) {
        this.fail("fallback");
        return;
      }
      this.openedAt = Date.now();
      try {
        rec.start();
      } catch {
        this.open(ctor()!);
      }
    };

    try {
      rec.start();
    } catch {
      this.fail("fallback");
    }
  }

  private fail(why: SpeechFail) {
    if (this.stopping) {
      this.finishStop(); // the user already tapped Stop: hand over what was heard
      return;
    }
    const text = this.text();
    this.teardown();
    this.onFail(why, text);
  }

  private finishStop() {
    const done = this.stopping;
    this.stopping = null;
    const text = this.text();
    this.teardown();
    done?.({ text });
  }

  /** Stops listening and resolves with everything heard (waits briefly for the last words to settle). */
  stop(): Promise<SpeechStop> {
    return new Promise((resolve) => {
      if (!this.rec) {
        resolve({ text: this.text() });
        return;
      }
      this.stopping = resolve;
      this.running = false;
      try {
        this.rec.stop();
      } catch {
        this.finishStop();
        return;
      }
      // Some engines never fire onend after stop(): don't wait for ever.
      window.setTimeout(() => {
        if (this.stopping === resolve) this.finishStop();
      }, 1800);
    });
  }

  cancel() {
    this.stopping = null;
    this.teardown();
  }

  private teardown() {
    this.running = false;
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onresult = rec.onerror = rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* already closed */
      }
    }
  }
}
