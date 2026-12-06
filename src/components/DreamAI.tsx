import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUp, Loader2, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";

import { useAuth } from "@/lib/auth";
import {
  askDreamAI,
  clearDreamChat,
  loadDreamChat,
  saveDreamMessage,
  type DreamChart,
  type DreamMessage,
} from "@/lib/dream-ai";
import { t, tk } from "@/lib/i18n";

const SUGGESTIONS = [
  tk("How much did I spend this month?"),
  tk("Where is most of my money going?"),
  tk("Compare with last month"),
  tk("How is my budget doing?"),
  tk("How much did my family spend?"),
];

const COLORS = ["#0a8a5f", "#7c3aed", "#f59e0b", "#3b82f6", "#ef4444", "#ec4899"];
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Floating Dream AI button (home page) + chat sheet. Read-only Phase 1. */
export function DreamAI() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<DreamMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open || loaded || !user) return;
    let alive = true;
    void loadDreamChat(user.uid).then((list) => {
      if (!alive) return;
      setMessages(list);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [open, loaded, user]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, open]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy || !user) return;
    setError(null);
    setInput("");
    const userMsg: DreamMessage = { id: `u${Date.now()}`, role: "user", text: question, createdAt: Date.now() };
    const history = messages;
    const withUser = [...messages, userMsg];
    setMessages(withUser);
    void saveDreamMessage(user.uid, userMsg, withUser);
    setBusy(true);
    try {
      const reply = await askDreamAI(question, history);
      const aiMsg: DreamMessage = {
        id: `a${Date.now()}`,
        role: "assistant",
        text: reply.answer,
        chart: reply.chart,
        createdAt: Date.now(),
      };
      setMessages((prev) => {
        const next = [...prev, aiMsg];
        void saveDreamMessage(user.uid, aiMsg, next);
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function clearChat() {
    if (!user) return;
    setMessages([]);
    await clearDreamChat(user.uid);
  }

  const firstName = (user?.displayName || "").split(" ")[0];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={t("Open Dream AI assistant")}
          data-tour="dreamai"
          className="dream-ai-fab group fixed right-4 z-[45] grid size-[54px] place-items-center rounded-full text-white shadow-[0_10px_28px_-8px_rgb(91_33_182/0.65)] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-90 md:right-8"
        >
          <span aria-hidden className="absolute inset-0 rounded-full bg-[conic-gradient(from_140deg,#7c3aed,#2563eb,#0a8a5f,#7c3aed)]" />
          <span aria-hidden className="dream-ai-ring absolute -inset-1 rounded-full border-2 border-[#7c3aed]/35" />
          <span aria-hidden className="absolute inset-[3px] rounded-full bg-[radial-gradient(circle_at_30%_25%,rgb(255_255_255/0.35),transparent_55%)]" />
          <Sparkles className="relative size-6 drop-shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-transform duration-500 group-hover:rotate-12" />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="dream-ai-overlay fixed inset-0 z-[60] bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            if (window.matchMedia("(min-width: 768px)").matches) inputRef.current?.focus();
          }}
          className="dream-ai-panel fixed inset-x-0 bottom-0 z-[61] flex h-[92dvh] flex-col overflow-hidden rounded-t-[28px] bg-[#f6f7fb] shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.3)] outline-none dark:bg-[#111113] md:inset-x-auto md:bottom-8 md:right-8 md:h-[min(680px,calc(100dvh-64px))] md:w-[420px] md:rounded-[28px]"
        >
          {/* header */}
          <div className="relative shrink-0 overflow-hidden px-5 pb-4 pt-3">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_90%_at_100%_0%,rgb(124_58_237/0.16),transparent_60%),radial-gradient(90%_80%_at_0%_0%,rgb(10_138_95/0.12),transparent_60%)]" />
            <div className="relative mx-auto mb-3 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20 md:hidden" />
            <div className="relative flex items-center gap-3">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full text-white">
                <span aria-hidden className="absolute inset-0 rounded-full bg-[conic-gradient(from_140deg,#7c3aed,#2563eb,#0a8a5f,#7c3aed)]" />
                <Sparkles className="relative size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="font-[var(--font-display)] text-[17px] font-semibold leading-tight text-[#1d1d1f] dark:text-white">
                  {t("Dream AI")}
                </Dialog.Title>
                <p className="truncate text-[12px] text-muted-foreground">{t("Answers from your own Dream Pocket data")}</p>
              </div>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearChat}
                  aria-label={t("Clear chat")}
                  className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <RotateCcw className="size-[18px]" />
                </button>
              )}
              <Dialog.Close
                aria-label={t("Close")}
                className="grid size-9 place-items-center rounded-full bg-black/5 text-[#1d1d1f] transition-colors hover:bg-black/10 dark:bg-white/10 dark:text-white"
              >
                <X className="size-[18px]" />
              </Dialog.Close>
            </div>
          </div>

          {/* messages */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
            {messages.length === 0 && !busy ? (
              <div className="flex min-h-full flex-col justify-end gap-4 pb-2 pt-6">
                <div className="px-1">
                  <p className="font-[var(--font-display)] text-[26px] font-semibold leading-tight tracking-tight text-[#1d1d1f] dark:text-white">
                    {firstName ? t("Hi {name},", { name: firstName }) : t("Hi,")}<br />
                    <span className="bg-gradient-to-r from-[#7c3aed] via-[#2563eb] to-[#0a8a5f] bg-clip-text text-transparent">
                      {t("ask me about your money.")}
                    </span>
                  </p>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                    {t("I read your expenses, budget and family groups and explain them simply. I can't change anything yet.")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(t(s))}
                      className="rounded-full bg-white px-3.5 py-2 text-left text-[13px] font-medium text-[#1d1d1f] shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-black/[0.06] transition-[scale,background-color] duration-200 hover:bg-[#f1ecff] active:scale-95 dark:bg-white/[0.06] dark:text-white dark:ring-white/10"
                    >
                      {t(s)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 pt-1">
                {messages.map((m) => (
                  <Bubble key={m.id} message={m} />
                ))}
                {busy && (
                  <div className="flex items-center gap-2 self-start rounded-[20px] rounded-tl-[6px] bg-white px-4 py-3 text-[13px] text-muted-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06)] dark:bg-white/[0.06]">
                    <span className="dream-ai-dots flex gap-1" aria-hidden>
                      <i /> <i /> <i />
                    </span>
                    {t("Checking your numbers…")}
                  </div>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:bg-red-500/10 dark:text-red-300">
                {error}
              </p>
            )}
            <div ref={endRef} />
          </div>

          {/* composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="shrink-0 border-t border-black/[0.05] bg-white/80 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#111113]/80"
          >
            <div className="flex items-end gap-2 rounded-[24px] bg-[#f1f2f6] p-1.5 pl-4 ring-1 ring-transparent transition-shadow focus-within:ring-[#7c3aed]/40 dark:bg-white/[0.07]">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                maxLength={500}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                placeholder={t("Ask Dream AI…")}
                aria-label={t("Ask Dream AI")}
                className="max-h-28 min-h-[40px] flex-1 resize-none bg-transparent py-2.5 text-[15px] text-[#1d1d1f] outline-none placeholder:text-muted-foreground dark:text-white"
              />
              <button
                type="submit"
                disabled={!input.trim() || busy}
                aria-label={t("Send")}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-[#1d1d1f] text-white transition-[scale,opacity] duration-200 active:scale-90 disabled:opacity-30 dark:bg-white dark:text-black"
              >
                {busy ? <Loader2 className="size-[18px] animate-spin" /> : <ArrowUp className="size-[18px] stroke-[2.4]" />}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Bubble({ message }: { message: DreamMessage }) {
  if (message.role === "user") {
    return (
      <div className="max-w-[85%] self-end whitespace-pre-wrap rounded-[20px] rounded-tr-[6px] bg-[#1d1d1f] px-4 py-2.5 text-[14.5px] leading-relaxed text-white dark:bg-white dark:text-black">
        {message.text}
      </div>
    );
  }
  return (
    <div className="max-w-[92%] self-start rounded-[20px] rounded-tl-[6px] bg-white px-4 py-3 text-[14.5px] leading-relaxed text-[#1d1d1f] shadow-[0_1px_2px_rgb(0_0_0/0.06)] dark:bg-white/[0.06] dark:text-white/90">
      <p className="whitespace-pre-wrap">{message.text}</p>
      {message.chart && message.chart.data.length > 0 && <ChartCard chart={message.chart} />}
    </div>
  );
}

function ChartCard({ chart }: { chart: DreamChart }) {
  const total = chart.data.reduce((t, d) => t + d.value, 0);
  return (
    <div className="mt-3 rounded-2xl bg-[#f6f7fb] p-3 dark:bg-white/[0.05]">
      <p className="mb-1 text-[12px] font-semibold text-muted-foreground">{chart.title}</p>
      {chart.kind === "pie" ? (
        <div className="flex flex-col items-center gap-3">
          <div className="size-[132px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chart.data} dataKey="value" nameKey="name" innerRadius={40} outerRadius={62} paddingAngle={2} stroke="none" animationDuration={600}>
                  {chart.data.map((d, i) => (
                    <Cell key={d.name} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="w-full space-y-1.5">
            {chart.data.map((d, i) => (
              <li key={d.name} className="flex items-center gap-2 text-[12.5px]">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="num shrink-0 font-semibold">{inr(d.value)}</span>
                <span className="w-9 shrink-0 text-right text-muted-foreground">
                  {total > 0 ? `${Math.round((d.value / total) * 100)}%` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart.data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} interval="preserveStartEnd" />
              <Tooltip
                cursor={{ fill: "rgb(124 58 237 / 0.08)" }}
                formatter={(v: number) => [inr(v), t("Spent")]}
                contentStyle={{ borderRadius: 12, border: "none", fontSize: 12, boxShadow: "0 6px 20px -8px rgb(0 0 0/0.3)" }}
              />
              <Bar dataKey="value" radius={[6, 6, 2, 2]} fill="var(--chart-1)" maxBarSize={28} animationDuration={600} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
