import { useCallback, useEffect, useRef, useState } from "react";
import { guessAmount } from "@/lib/voiceLocal";
import { AlertCircle, Check, Keyboard, Languages, Loader2, Mic, PenLine, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { toast } from "sonner";

import {
  MAX_RECORDING_MS,
  VoiceApiError,
  VoiceRecorder,
  transcribePartial,
  understandExpense,
  voiceSupport,
  type RecorderError,
  type VoiceExpense,
  type VoiceResult,
} from "@/lib/voice";
import { LiveSpeech, speechLang, speechSupported } from "@/lib/speech";
import { todayISO } from "@/lib/expense-utils";
import { LANGUAGES, formatDate, getLanguage, t, tCategory } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  PAYMENT_METHODS,
  UPI_APPS,
  expenseFormSchema,
  type ExpenseFormValues,
} from "@/components/ExpenseForm";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Speak an expense → see the words → confirm (or fix) every field → save.
 * Saving goes through the page's own save function (same as a manual entry), so
 * budgets, reports, history and family totals update exactly as they always do.
 * Without `saveOne` (edit screens) the confirmed values only fill the form.
 */

type Phase = "recording" | "processing" | "review" | "error" | "typing";

type Draft = {
  key: number;
  title: string;
  amount: string;
  category: string;
  customCategory: string;
  date: string;
  dateSaid: boolean;
  paymentType: string;
  upiApp: string;
  notes: string;
  kind: "expense" | "profit";
  errors: Partial<Record<"title" | "amount" | "date" | "category" | "customCategory" | "notes", string>>;
};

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

let draftKey = 0;

export function VoiceExpenseSheet({
  open,
  onOpenChange,
  budget,
  noFutureDates,
  categories,
  base,
  saveOne,
  onSavedAll,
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
  saveOne?: (values: ExpenseFormValues) => Promise<void>;
  onSavedAll?: (saved: ExpenseFormValues[]) => void;
  /** Puts one expense into the page's own form; `said` = the user's words, `question` = what the AI could not tell. */
  onFill: (values: ExpenseFormValues, info?: { said: string; question: string }) => void;
}) {
  const [phase, setPhase] = useState<Phase>("recording");
  const [hint, setHint] = useState(readHint);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState("");
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState("");
  /** Short technical reason under the error (from the server), so a screenshot tells us what failed. */
  const [errorWhy, setErrorWhy] = useState("");
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const [correcting, setCorrecting] = useState(false);

  const recRef = useRef<VoiceRecorder | null>(null);
  /** Live words from the phone's recognizer (preferred); `recRef` = recorded-audio fallback. Never both. */
  const speechRef = useRef<LiveSpeech | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const barsRef = useRef<HTMLDivElement | null>(null);
  const finishingRef = useRef(false);
  const draftsRef = useRef<Draft[]>([]);
  draftsRef.current = drafts;
  const correctingRef = useRef(false);
  correctingRef.current = correcting;
  const restartForHint = useRef(false);
  /** Words already heard/typed when the AI step failed: "Try again" resends them instead of asking to speak again. */
  const retryRef = useRef<{ text: string; spoken?: boolean } | null>(null);

  const fillMode = !saveOne;
  const hasMic = voiceSupport().mic || speechSupported();

  /* --------------------------------------------------------- result → drafts */

  const toDraft = useCallback(
    (e: VoiceExpense): Draft => {
      const payment = e.paymentType ?? base.paymentType;
      return {
        key: ++draftKey,
        title: e.title,
        amount: e.amount === null ? "" : String(e.amount),
        category: categories.includes(e.category) ? e.category : "Other",
        customCategory: categories.includes(e.category) ? e.customCategory : e.customCategory || e.category,
        date: e.date ?? "",
        dateSaid: e.dateSaid,
        paymentType: payment,
        upiApp: payment === "UPI" ? (e.upiApp ?? (base.paymentType === "UPI" ? base.upiApp : "PhonePe")) : base.upiApp,
        notes: e.notes,
        kind: e.kind,
        errors: {
          ...(e.amount === null ? { amount: t("Say or type the amount") } : {}),
          ...(e.date === null ? { date: t("Which day was this? Pick the date") } : {}),
        },
      };
    },
    [base, categories],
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
      const prev = correctingRef.current ? draftsRef.current : [];
      try {
        const res = await understandExpense({
          ...input,
          languageHint: hintName(hint),
          defaultDate: base.date || todayISO(),
          categories,
          budget,
          previous: prev.map((d) => ({
            title: d.title,
            amount: Number(d.amount) > 0 ? Number(d.amount) : null,
            category: d.category,
            customCategory: d.customCategory,
            date: d.date || null,
            dateSaid: d.dateSaid,
            paymentType: d.paymentType,
            upiApp: d.upiApp,
            notes: d.notes,
            kind: d.kind,
          })),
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
            {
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
            },
            heard,
            res.question,
          );
          return;
        }
        // One expense (the usual case): straight into the page's own form, where the user checks it and taps
        // the form's button (founder, 2026-12-07). Several expenses or none keep the list here.
        if (res.expenses.length === 1) {
          fillDirectRef.current(res.expenses[0]!, res.transcript || input.text || "", res.question);
          return;
        }
        setResult(res);
        setDrafts(res.expenses.map(toDraft));
        setCorrecting(false);
        setPhase("review");
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        // The words were heard but the AI step failed (busy, limit, network): fill the form anyway with the
        // amount read on the phone and the words as the note, so voice still works however it was said.
        const signedOut = err instanceof VoiceApiError && err.status === 401;
        if (input.text?.trim() && !signedOut && !correctingRef.current) {
          console.warn("voice AI failed, filled from the words on the phone:", err instanceof VoiceApiError ? err.why : err);
          fillDirectRef.current(
            {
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
            },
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
    [base.date, budget, categories, fail, hint, toDraft],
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
    setResult(null);
    setDrafts([]);
    setTyped("");
    setCorrecting(false);
    setSaving(false);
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

  /* ---------------------------------------------------------------- confirm */

  function update(key: number, patch: Partial<Draft>) {
    setDrafts((list) =>
      list.map((d) => {
        if (d.key !== key) return d;
        const errors = { ...d.errors };
        for (const f of Object.keys(patch)) delete errors[f as keyof Draft["errors"]];
        return { ...d, ...patch, errors };
      }),
    );
  }

  function toValues(d: Draft): ExpenseFormValues {
    return {
      ...base,
      title: d.title.trim(),
      // Amount not said / unclear: leave the field empty so the form asks for it (never 0).
      amount: (Number(d.amount) > 0 ? Number(d.amount) : "") as number,
      category: d.category,
      customCategory: d.category === "Other" ? d.customCategory.trim() : "",
      date: d.date,
      paymentType: d.paymentType,
      upiApp: d.paymentType === "UPI" ? d.upiApp || "PhonePe" : base.upiApp,
      customUpiApp: d.paymentType === "UPI" && d.upiApp === "Others" ? base.customUpiApp : "",
      description: d.notes.trim(),
      isBudgetExpense: budget,
      entryType: budget ? d.kind : base.entryType,
    };
  }

  /** Same rules as the manual form (its zod schema), plus "Other" needs a name and no future days where the form forbids them. */
  function validate(list: Draft[]): boolean {
    let ok = true;
    const today = todayISO();
    const next = list.map((d) => {
      const errors: Draft["errors"] = {};
      const parsed = expenseFormSchema.safeParse(toValues(d));
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const f = String(issue.path[0]);
          const field = (f === "description" ? "notes" : f) as keyof Draft["errors"];
          if (!errors[field]) errors[field] = t(issue.message);
        }
      }
      if (!d.amount || !(Number(d.amount) > 0)) errors.amount = t("Amount must be greater than 0");
      if (!d.date) errors.date = t("Please select a date");
      else if (noFutureDates && d.date > today) errors.date = t("The date can't be in the future");
      if (d.category === "Other" && !d.customCategory.trim()) errors.customCategory = t("Please enter custom category name");
      if (Object.keys(errors).length) ok = false;
      return { ...d, errors };
    });
    setDrafts(next);
    return ok;
  }

  async function confirmAndSave() {
    if (!saveOne || saving || !drafts.length) return;
    if (!validate(drafts)) {
      toast.error(t("Please fix the highlighted fields"));
      return;
    }
    setSaving(true);
    const saved: ExpenseFormValues[] = [];
    let remaining = [...drafts];
    for (const d of drafts) {
      const values = toValues(d);
      try {
        await saveOne(values);
        saved.push(values);
        remaining = remaining.filter((x) => x.key !== d.key);
      } catch (err) {
        setDrafts(remaining);
        setSaving(false);
        toast.error((err as Error)?.message || t("Failed to add expense"));
        if (saved.length) onSavedAll?.(saved);
        return;
      }
    }
    setSaving(false);
    cleanup();
    onOpenChange(false);
    onSavedAll?.(saved);
  }

  // Latest render's values (base, budget, callbacks) for the async AI step.
  const fillDirectRef = useRef<(e: VoiceExpense, said: string, question: string) => void>(() => {});
  fillDirectRef.current = (e, said, question) => {
    onFill(toValues(toDraft(e)), { said, question });
    close();
  };

  function fillForm() {
    const first = drafts[0];
    if (!first) return;
    onFill(toValues(first), { said: result?.transcript ?? "", question: drafts.length === 1 ? result?.question ?? "" : "" });
    close();
  }

  function speakCorrection() {
    setCorrecting(true);
    void start();
  }

  /* ---------------------------------------------------------------- render */

  const secs = Math.floor(elapsed / 1000);
  const timeText = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const langOptions = [...LANGUAGES, ...EXTRA_LANGS];

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent
        className="voice-sheet !bottom-0 !top-auto !left-0 flex max-h-[92dvh] w-full max-w-none !translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-[1.75rem] border-0 bg-background p-0 sm:rounded-t-[1.75rem] md:!bottom-auto md:!left-1/2 md:!top-1/2 md:max-w-[520px] md:!-translate-x-1/2 md:!-translate-y-1/2 md:rounded-[1.75rem] [&>button:last-child]:hidden"
        onInteractOutside={(e) => {
          if (phase === "recording" || saving) e.preventDefault();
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
                {phase === "review" ? t("Check and confirm") : t("Speak your expense")}
              </p>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                {phase === "review"
                  ? fillMode
                    ? t("Fix anything that's wrong, then use these details.")
                    : t("Nothing is saved until you tap Confirm & Save.")
                  : t("Any language, even mixed. Say the amount and what it was for.")}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={saving}
              aria-label={t("Close")}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-secondary text-foreground/70 transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90 disabled:opacity-50"
            >
              <X className="size-4" />
            </button>
          </div>
          {phase !== "review" && (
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
          )}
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
                    <span>{correcting ? t("Updating your expenses...") : t("Understanding...")}</span>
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
                    {correcting
                      ? t("Say what to change, e.g. “make it 180, not 150” or “add 50 for tea”.")
                      : t("Try: “I spent 150 on travel today” or “ఈరోజు ట్రావెల్ కోసం 150 రూపాయలు”")}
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

          {/* ------------------------------------------------------------- review */}
          {phase === "review" && result && (
            <div className="space-y-3">
              {result.transcript && (
                <div className="rounded-[1.25rem] bg-secondary/60 px-4 py-3 dark:bg-white/5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground">{t("You said")}</p>
                    {result.languageName && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                        <Languages className="size-3.5" aria-hidden />
                        {result.languageName}
                      </span>
                    )}
                  </div>
                  <p dir="auto" className="mt-1.5 break-words text-[15.5px] leading-snug text-foreground">
                    “{result.transcript}”
                  </p>
                </div>
              )}

              {result.question && (
                <p dir="auto" className="flex items-start gap-2 rounded-2xl bg-amber-500/10 px-3.5 py-3 text-[14px] leading-snug text-amber-800 dark:text-amber-300">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {result.question}
                </p>
              )}

              {drafts.length === 0 && !result.question && (
                <p className="rounded-2xl bg-secondary/60 px-3.5 py-3 text-[14px] text-muted-foreground dark:bg-white/5">
                  {t("No expense found in that. Say the amount and what it was for, e.g. “150 for bus”.")}
                </p>
              )}

              {fillMode && drafts.length > 1 && (
                <p className="text-[13px] text-muted-foreground">{t("Only one expense can be edited here, so the first one will be used.")}</p>
              )}

              {drafts.map((d, i) => (
                <DraftCard
                  key={d.key}
                  draft={d}
                  index={i}
                  count={drafts.length}
                  budget={budget}
                  noFutureDates={noFutureDates}
                  categories={categories}
                  onChange={(p) => update(d.key, p)}
                  onRemove={drafts.length > 1 ? () => setDrafts((l) => l.filter((x) => x.key !== d.key)) : undefined}
                />
              ))}

              <button
                type="button"
                onClick={speakCorrection}
                disabled={saving}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-dashed border-primary/40 text-[14px] font-medium text-primary transition-[background-color,scale] duration-200 hover:bg-primary/5 active:scale-[0.98] disabled:opacity-50"
              >
                <Mic className="size-4" />
                {drafts.length ? t("Speak to correct or add more") : t("Speak again")}
              </button>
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
          {phase === "review" && (
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_1.6fr] gap-2">
                <FooterButton onClick={close} disabled={saving}>
                  {t("Cancel")}
                </FooterButton>
                {fillMode ? (
                  <FooterButton primary onClick={fillForm} disabled={!drafts.length}>
                    <Check className="size-4" /> {t("Use these details")}
                  </FooterButton>
                ) : (
                  <FooterButton primary onClick={() => void confirmAndSave()} disabled={!drafts.length || saving}>
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                    {saving
                      ? t("Saving...")
                      : drafts.length > 1
                        ? t("Confirm & Save ({n})", { n: drafts.length })
                        : t("Confirm & Save")}
                  </FooterButton>
                )}
              </div>
              {!fillMode && drafts.length === 1 && (
                <button
                  type="button"
                  onClick={fillForm}
                  disabled={saving}
                  className="mx-auto flex cursor-pointer items-center gap-1.5 py-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  <PenLine className="size-3.5" /> {t("Open in the full form (add a receipt)")}
                </button>
              )}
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

/* ------------------------------------------------------------- one expense */

const fieldCls =
  "h-11 w-full min-w-0 rounded-xl bg-secondary/70 px-3 text-[15px] text-foreground outline-none ring-primary/40 transition-[box-shadow] focus:ring-2 dark:bg-white/5";
const errCls = "ring-2 ring-destructive/70 focus:ring-destructive";

function DraftCard({
  draft: d,
  index,
  count,
  budget,
  noFutureDates,
  categories,
  onChange,
  onRemove,
}: {
  draft: Draft;
  index: number;
  count: number;
  budget: boolean;
  noFutureDates: boolean;
  categories: string[];
  onChange: (patch: Partial<Draft>) => void;
  onRemove?: () => void;
}) {
  const id = `vx-${d.key}`;
  const err = (f: keyof Draft["errors"]) =>
    d.errors[f] ? (
      <p className="mt-1 text-[12.5px] text-destructive" id={`${id}-${f}-err`}>
        {d.errors[f]}
      </p>
    ) : null;
  const dateText = d.date ? formatDate(new Date(`${d.date}T00:00:00`), { weekday: "short", day: "numeric", month: "short" }) : "";

  return (
    <div className="pop-in rounded-[1.4rem] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-foreground/[0.06]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {count > 1 ? t("Expense {n} of {total}", { n: index + 1, total: count }) : t("Expense")}
        </p>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("Remove this expense")}
            className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-destructive"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {budget && (
        <div role="radiogroup" aria-label={t("Entry type")} className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
          {(["expense", "profit"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={d.kind === k}
              onClick={() => onChange({ kind: k })}
              className="h-8 cursor-pointer rounded-full text-[13px] font-medium text-muted-foreground transition-colors aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm"
            >
              {k === "expense" ? t("Expense") : t("Profit")}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-[1.2fr_1fr] gap-2.5">
        <div className="min-w-0">
          <label htmlFor={`${id}-amount`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("Amount")} (₹)
          </label>
          <input
            id={`${id}-amount`}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={d.amount}
            placeholder="0"
            aria-invalid={!!d.errors.amount}
            onChange={(e) => onChange({ amount: e.target.value })}
            className={cn(fieldCls, "num text-[18px] font-semibold", d.errors.amount && errCls)}
          />
          {err("amount")}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-date`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("Date")}
          </label>
          <input
            id={`${id}-date`}
            type="date"
            value={d.date}
            max={noFutureDates ? todayISO() : undefined}
            aria-invalid={!!d.errors.date}
            onChange={(e) => onChange({ date: e.target.value, dateSaid: true })}
            className={cn(fieldCls, "px-2.5 text-[14px]", d.errors.date && errCls)}
          />
          {err("date") ??
            (d.date && (
              <p className="mt-1 truncate text-[12px] text-muted-foreground" title={dateText}>
                {d.dateSaid ? dateText : t("Not said · {date}", { date: dateText })}
              </p>
            ))}
        </div>
      </div>

      <div className="mt-2.5">
        <label htmlFor={`${id}-title`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
          {t("Expense name")}
        </label>
        <input
          id={`${id}-title`}
          dir="auto"
          value={d.title}
          maxLength={60}
          aria-invalid={!!d.errors.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className={cn(fieldCls, d.errors.title && errCls)}
        />
        {err("title")}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <div className="min-w-0">
          <label htmlFor={`${id}-cat`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("Category")}
          </label>
          <select
            id={`${id}-cat`}
            value={d.category}
            onChange={(e) => onChange({ category: e.target.value })}
            className={cn(fieldCls, "voice-select cursor-pointer truncate pr-9")}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {tCategory(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-pay`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("Payment")}
          </label>
          <select
            id={`${id}-pay`}
            value={d.paymentType}
            onChange={(e) => onChange({ paymentType: e.target.value })}
            className={cn(fieldCls, "voice-select cursor-pointer truncate pr-9")}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {t(m.label)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {d.category === "Other" && (
        <div className="mt-2.5">
          <label htmlFor={`${id}-custom`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("Category name")}
          </label>
          <input
            id={`${id}-custom`}
            dir="auto"
            value={d.customCategory}
            maxLength={30}
            aria-invalid={!!d.errors.customCategory}
            onChange={(e) => onChange({ customCategory: e.target.value })}
            className={cn(fieldCls, d.errors.customCategory && errCls)}
          />
          {err("customCategory")}
        </div>
      )}

      {d.paymentType === "UPI" && (
        <div className="mt-2.5">
          <label htmlFor={`${id}-upi`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
            {t("UPI app")}
          </label>
          <select
            id={`${id}-upi`}
            value={d.upiApp}
            onChange={(e) => onChange({ upiApp: e.target.value })}
            className={cn(fieldCls, "voice-select cursor-pointer truncate pr-9")}
          >
            {UPI_APPS.filter((a) => a.id !== "Others").map((a) => (
              <option key={a.id} value={a.id}>
                {t(a.label)}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-2.5">
        <label htmlFor={`${id}-notes`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
          {t("Notes")} <span className="font-normal text-muted-foreground/70">{t("(Optional)")}</span>
        </label>
        <input
          id={`${id}-notes`}
          dir="auto"
          value={d.notes}
          maxLength={200}
          onChange={(e) => onChange({ notes: e.target.value })}
          className={cn(fieldCls, d.errors.notes && errCls)}
        />
        {err("notes")}
      </div>
    </div>
  );
}
