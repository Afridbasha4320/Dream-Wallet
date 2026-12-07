import { useCallback, useEffect, useRef, useState } from "react";
import { guessAmount } from "@/lib/voiceLocal";
import { AlertCircle, Keyboard, Languages, Loader2, Mic, RotateCcw, Sparkles, Square, X } from "lucide-react";

import {
  MAX_RECORDING_MS,
  VoiceApiError,
  VoiceRecorder,
  transcribePartial,
  understandExpense,
  voiceSupport,
  type RecorderError,
  type VoiceExpense,
} from "@/lib/voice";
import { LiveSpeech, speechLang, speechSupported } from "@/lib/speech";
import { todayISO } from "@/lib/expense-utils";
import { LANGUAGES, getLanguage, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type ExpenseFormValues } from "@/components/ExpenseForm";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Speak expenses → see the words → the page's own form is filled (founder rule 2026-12-07: no second form).
 * Several expenses go to the form as a queue: the user checks and saves them there one after another,
 * through the page's own save path, so budgets, reports, history and family totals update as always.
 */

type Phase = "recording" | "processing" | "error" | "typing";

const EXTRA_LANGS = [
  { code: "or", name: "Odia", native: "ଓଡ଼ିଆ" },
  { code: "as", name: "Assamese", native: "অসমীয়া" },
];
const HINT_KEY = "dp-voice-language";

function readHint() {
  try {
    return localStorage.getItem(HINT_KEY) || "auto";
  } catch {
    return "auto";
  }
}
function hintName(code: string) {
  if (code === "auto") return "";
  return LANGUAGES.find((l) => l.code === code)?.name ?? EXTRA_LANGS.find((l) => l.code === code)?.name ?? "";
}

export function VoiceExpenseSheet({
  open,
  onOpenChange,
  budget,
  noFutureDates,
  categories,
  base,
  onFill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budget: boolean;
  noFutureDates: boolean;
  /** Category names shown in the form (built-in + the user's own). */
  categories: string[];
  /** The form's current values: used for anything the user did not say (date, payment). */
  base: ExpenseFormValues;
  /** Hands every spoken expense (in order) to the page's own form; `said` = the user's words, `question` = what the AI could not tell. */
  onFill: (list: ExpenseFormValues[], info: { said: string; question: string }) => void;
}) {
  const [phase, setPhase] = useState<Phase>("recording");
  const [hint, setHint] = useState(readHint);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState("");
  const [error, setError] = useState("");
  /** Short technical reason under the error (from the server), so a screenshot tells us what failed. */
  const [errorWhy, setErrorWhy] = useState("");
  const [typed, setTyped] = useState("");

  const recRef = useRef<VoiceRecorder | null>(null);
  /** Live words from the phone's recognizer (preferred); `recRef` = recorded-audio fallback. Never both. */
  const speechRef = useRef<LiveSpeech | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const barsRef = useRef<HTMLDivElement | null>(null);
  const finishingRef = useRef(false);
  const restartForHint = useRef(false);
  /** Words already heard/typed when the AI step failed: "Try again" resends them instead of asking to speak again. */
  const retryRef = useRef<{ text: string; spoken?: boolean } | null>(null);

  const hasMic = voiceSupport().mic || speechSupported();

  /* ---------------------------------------------------- result → form values */

  /** One spoken expense as the form's values; anything not said comes from the form as it is now. */
  const toValues = useCallback(
    (e: VoiceExpense): ExpenseFormValues => {
      const payment = e.paymentType ?? base.paymentType;
      const known = categories.includes(e.category);
      return {
        ...base,
        title: e.title.trim(),
        // Amount not said / unclear: leave the field empty so the form asks for it (never 0).
        amount: (e.amount !== null && e.amount > 0 ? e.amount : "") as number,
        category: known ? e.category : "Other",
        customCategory: known ? (e.category === "Other" ? e.customCategory.trim() : "") : (e.customCategory || e.category).trim(),
        date: e.date ?? "",
        paymentType: payment,
        upiApp: payment === "UPI" ? e.upiApp || (base.paymentType === "UPI" ? base.upiApp : "") || "PhonePe" : base.upiApp,
        customUpiApp: payment === "UPI" && e.upiApp === "Others" ? base.customUpiApp : "",
        description: e.notes.trim(),
        isBudgetExpense: budget,
        entryType: budget ? e.kind : base.entryType,
      };
    },
    [base, budget, categories],
  );

  /* ---------------------------------------------------------------- recording */

  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    recRef.current?.cancel();
    recRef.current = null;
    speechRef.current?.cancel();
    speechRef.current = null;
  }, []);

  const fail = useCallback((msg: string, why = "") => {
    setError(msg);
    setErrorWhy(why);
    setPhase("error");
  }, []);

  const process = useCallback(
    async (input: { blob?: Blob | null; text?: string; spoken?: boolean }) => {
      setPhase("processing");
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await understandExpense({
          ...input,
          languageHint: hintName(hint),
          defaultDate: base.date || todayISO(),
          categories,
          budget,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        // The AI sometimes misses Telugu number words ("మూడు వేలు", "రెండొందల యాభై"): when it left the
        // amount empty but the words hold exactly one clear amount, use that (the user still checks it).
        const heard = res.transcript || input.text || "";
        const local = guessAmount(heard);
        if (local !== null && res.expenses.length === 1 && res.expenses[0]!.amount === null) {
          res.expenses[0] = { ...res.expenses[0]!, amount: local };
        }
        if (local !== null && res.expenses.length === 0) {
          fillDirectRef.current(
            [{
              title: "",
              amount: local,
              category: base.category,
              customCategory: base.category === "Other" ? base.customCategory ?? "" : "",
              date: base.date || todayISO(),
              dateSaid: false,
              paymentType: null,
              upiApp: null,
              notes: heard.trim().slice(0, 200),
              kind: "expense",
            }],
            heard,
            res.question,
          );
          return;
        }
        // Every expense goes straight into the page's own form (several = one after another), where the
        // user checks it and taps the form's button (founder, 2026-12-07): no list or second form here.
        if (res.expenses.length) {
          fillDirectRef.current(res.expenses, heard, res.question);
          return;
        }
        if (heard) setTyped(heard);
        fail(res.question || t("No expense found in that. Say the amount and what it was for, e.g. “150 for bus”."));
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        // The words were heard but the AI step failed (busy, limit, network): fill the form anyway with the
        // amount read on the phone and the words as the note, so voice still works however it was said.
        const signedOut = err instanceof VoiceApiError && err.status === 401;
        if (input.text?.trim() && !signedOut) {
          console.warn("voice AI failed, filled from the words on the phone:", err instanceof VoiceApiError ? err.why : err);
          fillDirectRef.current(
            [{
              title: "",
              amount: guessAmount(input.text),
              category: base.category,
              customCategory: base.category === "Other" ? base.customCategory ?? "" : "",
              date: base.date || todayISO(),
              dateSaid: false,
              paymentType: null,
              upiApp: null,
              notes: input.text.trim().slice(0, 200),
              kind: "expense",
            }],
            input.text,
            t("Our AI could not answer just now, so the amount was read from your words. Add a name and check the rest."),
          );
          return;
        }
        if (input.text) {
          retryRef.current = { text: input.text, spoken: input.spoken };
          setTyped(input.text); // "Type instead" opens with the words, ready to fix
        }
        fail(
          err instanceof VoiceApiError ? err.message : t("Could not understand that right now. Please try again."),
          err instanceof VoiceApiError ? err.why : String((err as Error)?.message ?? "").slice(0, 120),
        );
      }
    },
    [base.date, base.category, base.customCategory, budget, categories, fail, hint],
  );

  const finish = useCallback(async () => {
    const speech = speechRef.current;
    if (speech && !finishingRef.current) {
      finishingRef.current = true;
      const { text } = await speech.stop();
      if (speechRef.current === speech) speechRef.current = null;
      finishingRef.current = false;
      setLive(text);
      if (text.replace(/\s/g, "").length < 2) {
        fail(t("We didn't hear anything. Tap Try again and speak clearly."));
        return;
      }
      void process({ text, spoken: true });
      return;
    }
    const rec = recRef.current;
    if (!rec || finishingRef.current) return;
    finishingRef.current = true;
    abortRef.current?.abort(); // drop any live-text request still running
    const took = Date.now() - rec.startedAt;
    const blob = await rec.stop();
    recRef.current = null;
    finishingRef.current = false;
    if (!blob || took < 800 || blob.size < 1200) {
      fail(t("We didn't hear anything. Tap Try again and speak clearly."));
      return;
    }
    void process({ blob });
  }, [fail, process]);

  /** Recorded-audio path: browsers without live recognition, or when the recognizer refuses. */
  const startAudio = useCallback(async () => {
    if (!voiceSupport().mic) {
      fail(t("Voice recording isn't available in this browser. You can type instead."));
      return;
    }
    setPhase("recording");
    const rec = new VoiceRecorder();
    recRef.current = rec;
    try {
      await rec.start();
    } catch (code) {
      recRef.current = null;
      const c = code as RecorderError;
      fail(
        c === "denied"
          ? t("Microphone access is blocked. Allow the microphone for this site in your browser settings, or type instead.")
          : c === "no-mic"
            ? t("No microphone was found on this device. You can type instead.")
            : c === "busy"
              ? t("The microphone is being used by another app (maybe a call). Close it and try again.")
              : t("Voice recording isn't available in this browser. You can type instead."),
      );
      return;
    }
    if (recRef.current !== rec) rec.cancel(); // closed while the permission prompt was open
  }, [fail]);

  const start = useCallback(async () => {
    cleanup();
    retryRef.current = null;
    setLive("");
    setElapsed(0);
    setError("");
    if (!hasMic) {
      setPhase("typing");
      return;
    }
    setPhase("recording");
    if (!speechSupported()) {
      void startAudio();
      return;
    }
    const speech: LiveSpeech = new LiveSpeech(
      speechLang(hint, getLanguage()),
      (text) => {
        if (speechRef.current === speech) setLive(text);
      },
      (_why, heard) => {
        if (speechRef.current !== speech) return;
        speechRef.current = null;
        // Words already came in: use them. Nothing yet: record audio instead, the user just keeps talking.
        if (heard.replace(/\s/g, "").length >= 2) void process({ text: heard, spoken: true });
        else void startAudio();
      },
    );
    speechRef.current = speech;
    speech.start();
  }, [cleanup, hasMic, hint, process, startAudio]);

  // Open → start listening straight away (the tap on the mic was the user's action).
  useEffect(() => {
    if (!open) {
      cleanup();
      return;
    }
    setTyped("");
    void start();
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Language changed while listening: listen again in that language (start() reads the new hint).
  useEffect(() => {
    if (!restartForHint.current) return;
    restartForHint.current = false;
    if (phase === "recording" && speechRef.current) void start();
  }, [hint, phase, start]);

  // Meter + timer + live transcript while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    let raf = 0;
    const tick = () => {
      const rec = recRef.current;
      const speech = speechRef.current;
      if (speech?.startedAt) {
        // The recognizer gives no loudness, so the orb and bars move while words/sound are coming in.
        const since = speech.lastActivity ? Date.now() - speech.lastActivity : 9999;
        const active = since < 900;
        const now = performance.now();
        const lvl = active ? 0.35 + 0.3 * Math.abs(Math.sin(now / 160)) : 0.04;
        orbRef.current?.style.setProperty("--lvl", lvl.toFixed(3));
        const nodes = barsRef.current?.children;
        if (nodes)
          for (let i = 0; i < nodes.length; i++) {
            const v = active ? 0.25 + 0.6 * Math.abs(Math.sin(now / 140 + i * 0.7)) * Math.abs(Math.cos(now / 410 + i * 0.31)) : 0;
            (nodes[i] as HTMLElement).style.transform = `scaleY(${0.12 + v * 0.88})`;
          }
      } else if (rec && rec.startedAt) {
        const lvl = rec.level();
        orbRef.current?.style.setProperty("--lvl", lvl.toFixed(3));
        const bars = rec.bars(28);
        const nodes = barsRef.current?.children;
        if (nodes) for (let i = 0; i < nodes.length; i++) (nodes[i] as HTMLElement).style.transform = `scaleY(${0.12 + (bars[i] ?? 0) * 0.88})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    let inflight = false;
    let lastSize = 0;
    const timer = window.setInterval(() => {
      const speech = speechRef.current;
      if (speech?.startedAt) {
        if (Date.now() - speech.startedAt >= MAX_RECORDING_MS) void finish();
        return; // live words come from the recognizer itself
      }
      const rec = recRef.current;
      if (!rec?.startedAt) return;
      const ms = Date.now() - rec.startedAt;
      setElapsed(ms);
      if (ms >= MAX_RECORDING_MS) {
        void finish();
        return;
      }
      const snap = rec.snapshot();
      if (inflight || !snap || ms < 1500 || snap.size < lastSize + 3000) return;
      inflight = true;
      lastSize = snap.size;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      transcribePartial(snap, hintName(hint), ctrl.signal)
        .then((text) => {
          if (!ctrl.signal.aborted && text) setLive(text);
        })
        .catch(() => {
          /* live text is a bonus; the final step still reads the whole clip */
        })
        .finally(() => {
          inflight = false;
        });
    }, 2500);
    const clock = window.setInterval(() => {
      const startedAt = speechRef.current?.startedAt || recRef.current?.startedAt;
      if (startedAt) setElapsed(Date.now() - startedAt);
    }, 250);

    // App sent to the background / a call took the mic: keep what was said.
    const onHide = () => {
      if (document.hidden) void finish();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [phase, finish, hint]);

  function close() {
    cleanup();
    onOpenChange(false);
  }

  function chooseHint(code: string) {
    setHint(code);
    // The recognizer listens in one language: start again in the new one.
    if (phase === "recording" && speechRef.current) restartForHint.current = true;
    try {
      localStorage.setItem(HINT_KEY, code);
    } catch {
      /* private mode: choice lasts for this visit */
    }
  }

  // Latest render's values (base, budget, callbacks) for the async AI step.
  const fillDirectRef = useRef<(list: VoiceExpense[], said: string, question: string) => void>(() => {});
  fillDirectRef.current = (list, said, question) => {
    onFill(list.map(toValues), { said, question });
    close();
  };

  /* ---------------------------------------------------------------- render */

  const secs = Math.floor(elapsed / 1000);
  const timeText = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const langOptions = [...LANGUAGES, ...EXTRA_LANGS];

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent
        className="voice-sheet !bottom-0 !top-auto !left-0 flex max-h-[92dvh] w-full max-w-none !translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-[1.75rem] border-0 bg-background p-0 sm:rounded-t-[1.75rem] md:!bottom-auto md:!left-1/2 md:!top-1/2 md:max-w-[520px] md:!-translate-x-1/2 md:!-translate-y-1/2 md:rounded-[1.75rem] [&>button:last-child]:hidden"
        onInteractOutside={(e) => {
          if (phase === "recording") e.preventDefault();
        }}
      >
        <DialogTitle className="sr-only">{t("Speak your expense")}</DialogTitle>
        <DialogDescription className="sr-only">
          {t("Say what you spent in any language. You can check every detail before it is saved.")}
        </DialogDescription>

        {/* Header: grabber, title, language, close */}
        <div className="shrink-0 px-5 pt-2.5 md:pt-5">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-foreground/15 md:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[17px] font-semibold tracking-tight text-foreground">
                {t("Speak your expense")}
              </p>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                {t("Any language, even mixed. Say the amount and what it was for.")}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t("Close")}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground/70 transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90 disabled:opacity-50"
            >
              <X className="size-4" />
            </button>
          </div>
          <label className="mt-3 inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-secondary/70 pl-3 pr-1 text-[13px] text-muted-foreground dark:bg-white/5">
            <Languages className="size-4 shrink-0 opacity-70" aria-hidden />
            <span className="shrink-0">{t("Language")}</span>
            <select
              value={hint}
              onChange={(e) => chooseHint(e.target.value)}
              aria-label={t("Language you will speak")}
              className="voice-select min-w-0 cursor-pointer truncate rounded-full bg-background py-1 pl-3 pr-8 text-[13px] font-medium text-foreground outline-none"
            >
              <option value="auto">{t("Auto-detect")}</option>
              {langOptions.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native === l.name ? l.name : `${l.native} · ${l.name}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-4">
          {/* ------------------------------------------------ recording / processing */}
          {(phase === "recording" || phase === "processing") && (
            <div className="flex flex-col items-center">
              <div
                ref={orbRef}
                className={cn("voice-orb relative my-4 grid size-[132px] place-items-center", phase === "processing" && "is-processing")}
                style={{ ["--lvl" as string]: 0 }}
              >
                <span className="voice-orb-glow" aria-hidden />
                <span className="voice-orb-ring" aria-hidden />
                <span className="voice-orb-ring voice-orb-ring-2" aria-hidden />
                <button
                  type="button"
                  onClick={() => (phase === "recording" ? void finish() : undefined)}
                  disabled={phase === "processing"}
                  aria-label={phase === "recording" ? t("Stop recording") : t("Understanding...")}
                  className="relative z-10 grid size-[88px] cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_30px_-8px_var(--brand-glow)] transition-[scale] duration-200 active:scale-95 disabled:cursor-default"
                >
                  {phase === "processing" ? <Loader2 className="size-8 animate-spin" /> : <Mic className="size-8" />}
                </button>
              </div>

              <div className="flex items-center gap-2 text-[14px] font-medium text-foreground" role="status" aria-live="polite">
                {phase === "recording" ? (
                  <>
                    <span className="voice-rec-dot size-2 rounded-full bg-destructive" aria-hidden />
                    <span>{t("Listening...")}</span>
                    <span className="num text-muted-foreground">{timeText} / 1:00</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4 text-primary" aria-hidden />
                    <span>{t("Understanding...")}</span>
                  </>
                )}
              </div>

              <div ref={barsRef} className={cn("voice-bars mt-4 flex h-10 items-center gap-[3px]", phase === "processing" && "opacity-30")} aria-hidden>
                {Array.from({ length: 28 }, (_, i) => (
                  <span key={i} className="block h-full w-[3px] origin-center rounded-full bg-primary/70" style={{ transform: "scaleY(0.12)" }} />
                ))}
              </div>

              <div className="mt-5 min-h-[84px] w-full rounded-[1.25rem] bg-secondary/60 px-4 py-3.5 dark:bg-white/5" aria-live="polite">
                <p className="text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground">{t("Live transcript")}</p>
                {live ? (
                  <p dir="auto" className="mt-1.5 break-words text-[16px] leading-snug text-foreground">
                    {live}
                    {phase === "recording" && <span className="voice-caret" aria-hidden />}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[14.5px] leading-snug text-muted-foreground/80">
                    {t("Try: “I spent 150 on travel today” or “ఈరోజు ట్రావెల్ కోసం 150 రూపాయలు”")}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- typing */}
          {phase === "typing" && (
            <div>
              {!hasMic && (
                <p className="mb-3 flex items-start gap-2 rounded-2xl bg-secondary/70 px-3.5 py-3 text-[13.5px] text-muted-foreground dark:bg-white/5">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {t("Voice recording isn't available in this browser. Type it in your own words instead; we'll fill the details.")}
                </p>
              )}
              <label className="text-[13px] font-medium text-muted-foreground" htmlFor="voice-typed">
                {t("Describe the expense in any language")}
              </label>
              <textarea
                id="voice-typed"
                dir="auto"
                rows={3}
                maxLength={600}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={t("e.g. Yesterday 200 for groceries, paid by cash")}
                className="mt-2 block w-full resize-none rounded-[1.25rem] bg-secondary/60 px-4 py-3 text-[16px] text-foreground outline-none ring-primary/40 placeholder:text-muted-foreground/60 focus:ring-2 dark:bg-white/5"
              />
            </div>
          )}

          {/* -------------------------------------------------------------- error */}
          {phase === "error" && (
            <div className="flex flex-col items-center py-6 text-center" role="alert">
              <div className="grid size-14 place-items-center rounded-full bg-destructive/10 text-destructive">
                <AlertCircle className="size-7" />
              </div>
              <p className="mt-4 max-w-sm text-[15px] leading-snug text-foreground">{error}</p>
              {retryRef.current && (
                <p dir="auto" className="mt-3 max-w-sm break-words rounded-2xl bg-secondary/60 px-3.5 py-2.5 text-[14px] leading-snug text-muted-foreground dark:bg-white/5">
                  “{retryRef.current.text}”
                </p>
              )}
              {errorWhy && (
                <p dir="ltr" className="mt-2 max-w-sm break-words font-mono text-[10.5px] leading-snug text-muted-foreground/70">
                  {errorWhy}
                </p>
              )}
            </div>
          )}

        </div>

        {/* -------------------------------------------------------------- footer */}
        <div className="shrink-0 border-t border-foreground/[0.06] px-5 pt-3 pb-[max(env(safe-area-inset-bottom),14px)]">
          {phase === "recording" && (
            <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-2">
              <FooterButton onClick={close}>
                <X className="size-4" /> {t("Cancel")}
              </FooterButton>
              <FooterButton primary onClick={() => void finish()}>
                <Square className="size-3.5 fill-current" /> {t("Stop")}
              </FooterButton>
              <FooterButton onClick={() => void start()}>
                <RotateCcw className="size-4" /> {t("Retry")}
              </FooterButton>
            </div>
          )}
          {phase === "processing" && (
            <FooterButton onClick={close} className="w-full">
              <X className="size-4" /> {t("Cancel")}
            </FooterButton>
          )}
          {phase === "typing" && (
            <div className="grid grid-cols-2 gap-2">
              {hasMic ? (
                <FooterButton onClick={() => void start()}>
                  <Mic className="size-4" /> {t("Use voice")}
                </FooterButton>
              ) : (
                <FooterButton onClick={close}>{t("Cancel")}</FooterButton>
              )}
              <FooterButton primary disabled={typed.trim().length < 3} onClick={() => void process({ text: typed.trim() })}>
                <Sparkles className="size-4" /> {t("Fill details")}
              </FooterButton>
            </div>
          )}
          {phase === "error" && (
            <div className="grid grid-cols-2 gap-2">
              <FooterButton onClick={() => setPhase("typing")}>
                <Keyboard className="size-4" /> {t("Type instead")}
              </FooterButton>
              <FooterButton
                primary
                onClick={() => {
                  const again = retryRef.current;
                  if (again) void process(again);
                  else void start();
                }}
                disabled={!hasMic && !retryRef.current}
              >
                <RotateCcw className="size-4" /> {t("Try again")}
              </FooterButton>
            </div>
          )}
          <p className="mt-2 text-center text-[11.5px] text-muted-foreground/80">
            {t("Dream Pocket doesn't keep your recording. It is only used to fill this form.")}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FooterButton({
  primary,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex h-12 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-semibold transition-[background-color,scale,opacity] duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50",
        primary ? "btn-primary border-0" : "bg-secondary text-foreground hover:bg-secondary/80",
        className,
      )}
    />
  );
}
