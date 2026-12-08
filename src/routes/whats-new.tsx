import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Check, Download, RefreshCw, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { t, formatDate } from "@/lib/i18n";
import { APP_VERSION, WHATS_NEW } from "@/lib/whatsNew";
import { useAppUpdate, startUpdate, checkForUpdate, type UpdateState } from "@/lib/appUpdate";
import { PageShell, Hl, matches, EmptySearch } from "@/components/legal/PageShell";

export const Route = createFileRoute("/whats-new")({
  validateSearch: (s: Record<string, unknown>): { update?: string } => ({
    update: typeof s.update === "string" ? s.update : undefined,
  }),
  component: WhatsNewPage,
});

function WhatsNewPage() {
  const { update } = Route.useSearch();
  const u = useAppUpdate();
  const [q, setQ] = useState("");
  const autoStarted = useRef(false);

  // Opened from "Update now" in the banner: start right away.
  useEffect(() => {
    if (update === "1" && u.available && u.phase === "ready" && !autoStarted.current) {
      autoStarted.current = true;
      void startUpdate();
    }
  }, [update, u.available, u.phase]);

  const entries = WHATS_NEW.map((e) => {
    const versionHit = matches(q, e.version, t("Version {version}", { version: e.version }));
    const items = e.items.filter((it) => versionHit || matches(q, t(it), it));
    return { ...e, items };
  }).filter((e) => e.items.length > 0);

  return (
    <PageShell
      title={t("What's New")}
      subtitle={t("Version {version}", { version: APP_VERSION })}
      query={q}
      onQuery={setQ}
      searchPlaceholder={t("Search updates")}
      fallback="/settings"
      fallbackSearch={{ view: "help" }}
    >
      <UpdatePanel u={u} />

      {entries.length === 0 ? (
        <EmptySearch q={q} />
      ) : (
        <div className="dp-list">
          {entries.map((e) => (
            <section key={e.version} className="border-t border-border py-6 first:border-t-0 first:pt-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="flex min-w-0 items-center gap-2 font-display text-[19px] font-semibold tracking-[-0.015em] md:text-[21px]">
                  <span className="truncate">
                    <Hl text={t("Version {version}", { version: e.version })} q={q} />
                  </span>
                  {e.version === APP_VERSION && (
                    <span className="shrink-0 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-primary">
                      {t("Latest")}
                    </span>
                  )}
                </h2>
                <time dateTime={e.date} className="shrink-0 text-[13px] text-muted-foreground">
                  {formatDate(new Date(`${e.date}T12:00:00`), { day: "numeric", month: "short", year: "numeric" })}
                </time>
              </div>
              <ul className="mt-3 space-y-2.5">
                {e.items.map((it) => (
                  <li key={it} className="relative ps-5 text-[15px] leading-[1.55] text-foreground/80 md:text-[16px]">
                    <span aria-hidden className="absolute start-0.5 top-[0.6em] size-1.5 rounded-full bg-primary/70" />
                    <Hl text={t(it)} q={q} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageShell>
  );
}

/* ------------------------------------------------------------------ update panel */

function Ring({ percent, busy }: { percent: number; busy: boolean }) {
  const r = 25;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-[64px] shrink-0 place-items-center">
      <svg viewBox="0 0 60 60" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="30" cy="30" r={r} fill="none" strokeWidth="5" className="stroke-primary/15" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className="dp-ring-arc stroke-primary"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, percent)) / 100)}
        />
      </svg>
      {busy && percent === 0 ? (
        <RefreshCw className="dp-spin size-5 text-primary" />
      ) : (
        <span className="num text-[15px] font-semibold tabular-nums tracking-[-0.02em] text-foreground">{percent}%</span>
      )}
    </div>
  );
}

function stepLabel(u: UpdateState) {
  if (u.phase === "downloading") return t("Downloading the new version");
  if (u.phase === "checking")
    return u.total ? t("Getting files {done} of {total}", { done: u.done ?? 0, total: u.total }) : t("Checking files");
  if (u.phase === "activating") return t("Installing");
  if (u.phase === "reloading") return t("Restarting Dream Pocket");
  return "";
}

function UpdatePanel({ u }: { u: UpdateState }) {
  const [checking, setChecking] = useState(false);
  const busy = u.phase === "checking" || u.phase === "activating" || u.phase === "reloading" || u.phase === "downloading";

  const check = async () => {
    setChecking(true);
    const r = await checkForUpdate();
    setChecking(false);
    if (r === "none") toast.success(t("You're up to date"));
    else if (r === "unsupported") toast(t("Updates arrive automatically in the installed app."));
  };

  if (!u.available && !busy && u.phase !== "error") {
    return (
      <div className="dp-rise mb-2 flex items-center justify-between gap-3 border-b border-border pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <Check className="size-[18px]" strokeWidth={2.6} />
          </span>
          <p className="truncate text-[15px] font-medium">{t("You're up to date")}</p>
        </div>
        <button
          type="button"
          onClick={check}
          disabled={checking}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-secondary px-4 text-[14px] font-medium text-foreground transition-[scale,background-color] active:scale-[0.97] disabled:opacity-60"
        >
          <RefreshCw className={`size-3.5 ${checking ? "dp-spin" : ""}`} strokeWidth={2.4} />
          {t("Check")}
        </button>
      </div>
    );
  }

  return (
    <section
      aria-live="polite"
      className="dp-rise mb-2 rounded-[22px] bg-primary/[0.07] px-4 py-4 ring-1 ring-primary/15 dark:bg-primary/[0.1] md:px-5"
    >
      <div className="flex items-center gap-4">
        {u.phase === "ready" ? (
          <span className="pop-in grid size-[64px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Download className="size-7" strokeWidth={2.2} />
          </span>
        ) : u.phase === "error" ? (
          <span className="grid size-[64px] shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-7" />
          </span>
        ) : (
          <Ring percent={u.percent} busy={busy} />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-snug tracking-[-0.015em]">
            {u.phase === "ready"
              ? t("Update available")
              : u.phase === "error"
                ? t("The update did not finish")
                : u.phase === "downloading"
                  ? t("Downloading update…")
                  : t("Updating Dream Pocket")}
          </p>
          <p className="mt-0.5 text-[14px] leading-snug text-muted-foreground">
            {u.phase === "ready"
              ? t("A new version of Dream Pocket is ready. It takes a few seconds and keeps your data.")
              : u.phase === "error"
                ? t("Check your internet and try again.")
                : stepLabel(u)}
          </p>
        </div>
      </div>
      {busy && (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-primary/15" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.percent}>
          <div className="dp-bar-fill h-full rounded-full bg-primary" style={{ width: `${u.percent}%` }} />
        </div>
      )}
      {(u.phase === "ready" || u.phase === "error") && (
        <button
          type="button"
          onClick={() => void startUpdate()}
          className="mt-4 h-11 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground transition-[scale,background-color] duration-200 hover:bg-primary/90 active:scale-[0.98] md:w-auto md:px-8"
        >
          {u.phase === "error" ? t("Try again") : t("Update now")}
        </button>
      )}
    </section>
  );
}
