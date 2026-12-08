import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { t } from "@/lib/i18n";
import { FAQS } from "@/lib/helpContent";
import { PageShell, Hl, matches, EmptySearch } from "@/components/legal/PageShell";

export const Route = createFileRoute("/faq")({
  component: FaqPage,
});

function FaqPage() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const searching = q.trim().length > 0;
  const items = FAQS.map((f, i) => ({ i, q: t(f.q), a: t(f.a), en: f })).filter((f) =>
    matches(q, f.q, f.a, f.en.q, f.en.a),
  );

  return (
    <PageShell
      title={t("Frequently Asked Questions")}
      query={q}
      onQuery={setQ}
      searchPlaceholder={t("Search questions")}
      fallback="/settings"
      fallbackSearch={{ view: "help" }}
    >
      {items.length === 0 ? (
        <EmptySearch q={q} />
      ) : (
        <div className="dp-list">
          {items.map((f) => {
            const isOpen = searching || open === f.i;
            return (
              <div key={f.i} className="border-t border-border first:border-t-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(open === f.i ? null : f.i)}
                  className="flex w-full items-start justify-between gap-4 py-4 text-start"
                >
                  <span className={`text-[16px] leading-snug tracking-[-0.012em] md:text-[17px] ${isOpen ? "font-semibold" : "font-medium"}`}>
                    <Hl text={f.q} q={q} />
                  </span>
                  <ChevronDown
                    className={`mt-0.5 size-[18px] shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none ${isOpen ? "rotate-180 text-primary" : ""}`}
                    strokeWidth={2.4}
                  />
                </button>
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                >
                  <div className="overflow-hidden">
                    <p className="pb-5 pe-8 text-[15px] leading-[1.6] text-foreground/75 md:text-[16px]">
                      <Hl text={f.a} q={q} />
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
