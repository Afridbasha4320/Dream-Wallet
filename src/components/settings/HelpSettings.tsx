import { useState, type ComponentType } from "react";
import { HelpCircle, BookOpen, Mail, AlertTriangle, MessageSquare, ChevronRight, Sparkles, FileText, Scale, Star } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t, tk } from "@/lib/i18n";
import { FAQS } from "@/lib/helpContent";
import { useAppUpdate } from "@/lib/appUpdate";
import { SearchField, Hl, matches, EmptySearch } from "@/components/legal/PageShell";

type Row = {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  tile: string;
  title: string;
  /** Extra words the search also matches (English). */
  words?: string;
  go: () => void;
  badge?: string;
};

/**
 * Settings > Help and Support. One-line rows (short titles, truncate as a last resort), a live
 * search over the rows and the FAQ, and links to the full Help, legal, Rate and What's New pages.
 */
export function HelpSettings() {
  const navigate = useNavigate();
  const update = useAppUpdate();
  const [q, setQ] = useState("");
  const sub = (subview: string) => () => navigate({ to: "/settings", search: { view: "help", subview } });

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: tk("Need Help?"),
      rows: [
        { icon: HelpCircle, tile: "bg-[#0a84ff]", title: tk("FAQ"), words: "frequently asked questions", go: () => navigate({ to: "/faq" }) },
        { icon: BookOpen, tile: "bg-[#5e5ce6]", title: tk("How to Use"), words: "guide tutorial", go: () => navigate({ to: "/how-to-use" }) },
        { icon: Mail, tile: "bg-[#30b0c7]", title: tk("Contact Support"), words: "email", go: sub("contact") },
        { icon: AlertTriangle, tile: "bg-[#ff9500]", title: tk("Report a Problem"), words: "bug issue", go: sub("report") },
        { icon: MessageSquare, tile: "bg-[#34c759]", title: tk("Send Feedback"), words: "idea suggestion", go: sub("feedback") },
      ],
    },
    {
      title: tk("About"),
      rows: [
        {
          icon: Sparkles,
          tile: "bg-[#7c5cff]",
          title: tk("What's New"),
          words: "update version",
          badge: update.available ? t("Update") : undefined,
          go: () => navigate({ to: "/whats-new" }),
        },
        { icon: FileText, tile: "bg-[#0a84ff]", title: tk("Privacy Policy"), words: "data", go: () => navigate({ to: "/privacy" }) },
        { icon: Scale, tile: "bg-[#636366]", title: tk("Terms of Service"), words: "terms", go: () => navigate({ to: "/terms" }) },
        { icon: Star, tile: "bg-[#ff2d55]", title: tk("Rate the App"), words: "rating stars review", go: () => navigate({ to: "/rate" }) },
      ],
    },
  ];

  const shown = groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => matches(q, t(r.title), r.title, r.words)) }))
    .filter((g) => g.rows.length > 0);
  const faqHits = q.trim() ? FAQS.filter((f) => matches(q, t(f.q), t(f.a), f.q, f.a)).slice(0, 6) : [];

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <SearchField value={q} onChange={setQ} placeholder={t("Search help")} />

      {shown.length === 0 && faqHits.length === 0 && <EmptySearch q={q} />}

      {shown.map((g) => (
        <section key={g.title} className="mt-7">
          <h2 className="mb-1 text-[13px] font-medium uppercase tracking-[0.04em] text-muted-foreground">{t(g.title)}</h2>
          <div className="stagger">
            {g.rows.map((r) => (
              <button
                key={r.title}
                type="button"
                onClick={() => void r.go()}
                className="group relative flex min-h-[50px] w-full items-center gap-3 py-2 text-start transition-[opacity] active:opacity-60 after:pointer-events-none after:absolute after:bottom-0 after:start-[40px] after:end-0 after:h-px after:bg-border last:after:hidden"
              >
                <span className={`grid size-[28px] shrink-0 place-items-center rounded-[8px] text-white ${r.tile}`}>
                  <r.icon className="size-4" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[16px] tracking-[-0.012em] text-foreground">
                  <Hl text={t(r.title)} q={q} />
                </span>
                {r.badge && (
                  <span className="pop-in shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">{r.badge}</span>
                )}
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
              </button>
            ))}
          </div>
        </section>
      ))}

      {faqHits.length > 0 && (
        <section className="mt-7">
          <h2 className="mb-1 text-[13px] font-medium uppercase tracking-[0.04em] text-muted-foreground">{t("Questions")}</h2>
          {faqHits.map((f) => (
            <button
              key={f.q}
              type="button"
              onClick={() => navigate({ to: "/faq" })}
              className="block w-full border-b border-border py-3.5 text-start last:border-b-0 active:opacity-60"
            >
              <p className="text-[15px] font-medium leading-snug">
                <Hl text={t(f.q)} q={q} />
              </p>
              <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-muted-foreground">
                <Hl text={t(f.a)} q={q} />
              </p>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
