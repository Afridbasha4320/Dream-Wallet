import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Star, Check, ChevronRight, MessageSquare, AlertTriangle, Mail, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { t, tk } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { fetchAppRating, saveAppRating } from "@/lib/appRating";
import { PageShell, Hl, matches, EmptySearch, SectionLabel } from "@/components/legal/PageShell";

export const Route = createFileRoute("/rate")({
  component: RatePage,
});

const LABELS = [tk("Tap a star to rate"), tk("Not good"), tk("Could be better"), tk("Okay"), tk("Good"), tk("Love it")];

function RatePage() {
  const { user } = useAuth();
  const uid: string | null = user?.uid ?? null;
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [popKey, setPopKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [rated, setRated] = useState(false);

  // Pre-fill a rating given before.
  useEffect(() => {
    if (!uid) return;
    let live = true;
    fetchAppRating(uid)
      .then((r) => {
        if (!live || !r) return;
        setStars(r.stars);
        setComment(r.comment);
        setRated(true);
        setDone(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);

  const send = async () => {
    if (!uid || !stars) return;
    setSaving(true);
    try {
      await saveAppRating(uid, stars, comment);
      setRated(true);
      setDone(true);
    } catch {
      toast.error(t("Could not send. Check your internet and try again."));
    } finally {
      setSaving(false);
    }
  };

  const links = [
    { icon: MessageSquare, tile: "bg-[#34c759]", title: tk("Send Feedback"), go: () => navigate({ to: "/settings", search: { view: "help", subview: "feedback" } }) },
    { icon: AlertTriangle, tile: "bg-[#ff9500]", title: tk("Report a Problem"), go: () => navigate({ to: "/settings", search: { view: "help", subview: "report" } }) },
    { icon: Mail, tile: "bg-[#0a84ff]", title: tk("Contact Support"), go: () => navigate({ to: "/settings", search: { view: "help", subview: "contact" } }) },
    { icon: Sparkles, tile: "bg-[#7c5cff]", title: tk("What's New"), go: () => navigate({ to: "/whats-new" }) },
  ].filter((l) => matches(q, t(l.title), l.title));

  const rateHit = matches(q, t("Your rating"), "rate rating stars star review comment", t("Rate the App"), t("Tell us more (optional)"), ...LABELS.map((l) => t(l)));
  const moreHit = links.length > 0;

  return (
    <PageShell
      title={t("Rate the App")}
      subtitle={t("Tell us how Dream Pocket is working for you.")}
      query={q}
      onQuery={setQ}
      searchPlaceholder={t("Search this page")}
      fallback="/settings"
      fallbackSearch={{ view: "help" }}
    >
      {!rateHit && !moreHit && <EmptySearch q={q} />}

      {rateHit && (
        <section className="dp-rise">
          <SectionLabel>
            <Hl text={t("Your rating")} q={q} />
          </SectionLabel>

          {!uid ? (
            <div className="flex flex-col items-start gap-3 border-b border-border py-6">
              <p className="text-[15px] text-muted-foreground">{t("Log in to rate Dream Pocket.")}</p>
              <button type="button" onClick={() => navigate({ to: "/login" })} className="h-11 rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground active:scale-[0.98]">
                {t("Log in")}
              </button>
            </div>
          ) : done ? (
            <div className="flex flex-col items-center border-b border-border py-8 text-center">
              <span className="pop-in grid size-16 place-items-center rounded-full bg-primary text-primary-foreground">
                <Check className="size-8" strokeWidth={2.8} />
              </span>
              <p className="mt-4 font-display text-[22px] font-semibold tracking-[-0.015em]">{t("Thank you!")}</p>
              <p className="mt-1 max-w-[300px] text-[15px] leading-snug text-muted-foreground">{t("Your rating helps us make Dream Pocket better.")}</p>
              <div className="mt-4 flex gap-1" aria-label={t("{n} stars", { n: stars })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className={`size-6 ${n <= stars ? "fill-[#ff9f0a] text-[#ff9f0a]" : "text-muted-foreground/30"}`} strokeWidth={1.8} />
                ))}
              </div>
              {comment.trim() && <p className="mt-3 max-w-[420px] text-[14px] italic leading-snug text-foreground/70">“{comment.trim()}”</p>}
              <button type="button" onClick={() => setDone(false)} className="mt-5 h-10 rounded-full bg-secondary px-5 text-[14px] font-medium text-foreground active:scale-[0.97]">
                {t("Edit rating")}
              </button>
            </div>
          ) : (
            <div className="border-b border-border pb-7 pt-4">
              <div className="flex justify-center gap-1.5 sm:gap-3" role="radiogroup" aria-label={t("Rate the App")}>
                {[1, 2, 3, 4, 5].map((n) => {
                  const on = n <= stars;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={stars === n}
                      aria-label={t("{n} stars", { n })}
                      onClick={() => {
                        setStars(n);
                        setPopKey((k) => k + 1);
                      }}
                      className="dp-star relative grid size-[56px] place-items-center rounded-full active:scale-90"
                    >
                      {on && n === stars && <span key={`b${popKey}`} aria-hidden className="dp-burst absolute inset-1 rounded-full bg-[#ff9f0a]/30" />}
                      <Star
                        key={on ? `on${popKey}` : "off"}
                        className={`relative size-11 ${on ? "dp-star-pop fill-[#ff9f0a] text-[#ff9f0a]" : "text-muted-foreground/35"}`}
                        style={on ? { animationDelay: `${(n - 1) * 45}ms` } : undefined}
                        strokeWidth={1.6}
                      />
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-center text-[15px] font-medium text-muted-foreground" aria-live="polite">
                {t(LABELS[stars])}
              </p>

              <label className="mt-6 block text-[13px] font-medium uppercase tracking-[0.04em] text-muted-foreground" htmlFor="rate-comment">
                <Hl text={t("Tell us more (optional)")} q={q} />
              </label>
              <textarea
                id="rate-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, 1000))}
                rows={4}
                placeholder={t("What do you like? What should we improve?")}
                className="mt-2 w-full resize-none rounded-[18px] border-0 bg-secondary/80 px-4 py-3 text-[16px] leading-snug text-foreground outline-none transition-[background-color,box-shadow] placeholder:text-muted-foreground focus:bg-card focus:ring-4 focus:ring-primary/15"
              />
              <div className="mt-4 flex items-center justify-between gap-3">
                {rated ? (
                  <button type="button" onClick={() => setDone(true)} className="h-11 rounded-full px-4 text-[15px] font-medium text-muted-foreground">
                    {t("Cancel")}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={send}
                  disabled={!stars || saving}
                  className="h-11 rounded-full bg-primary px-8 text-[16px] font-semibold text-primary-foreground transition-[scale,opacity,background-color] duration-200 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-45"
                >
                  {saving ? t("Sending...") : t("Send")}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {moreHit && (
        <section className="dp-rise mt-8">
          <SectionLabel>{t("More ways to help")}</SectionLabel>
          <div className="dp-list">
            {links.map((l) => (
              <button
                key={l.title}
                type="button"
                onClick={() => void l.go()}
                className="group flex min-h-[52px] w-full items-center gap-3.5 border-b border-border py-2.5 text-start last:border-b-0"
              >
                <span className={`grid size-[28px] shrink-0 place-items-center rounded-[8px] text-white ${l.tile}`}>
                  <l.icon className="size-4" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[16px] tracking-[-0.012em]">
                  <Hl text={t(l.title)} q={q} />
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
              </button>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  );
}
