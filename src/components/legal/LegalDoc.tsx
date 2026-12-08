import { useState } from "react";
import { Languages } from "lucide-react";
import { t } from "@/lib/i18n";
import { PageShell, Hl, matches, EmptySearch } from "./PageShell";
import { LEGAL_UPDATED, type LegalSection } from "./legalContent";

/** A searchable legal page (Privacy Policy, Terms of Service). */
export function LegalDoc({ title, sections }: { title: string; sections: LegalSection[] }) {
  const [q, setQ] = useState("");
  const visible = sections.filter((s) => matches(q, s.title, ...(s.paras ?? []), ...(s.bullets ?? []), ...(s.after ?? [])));

  return (
    <PageShell
      title={title}
      query={q}
      onQuery={setQ}
      searchPlaceholder={t("Search this page")}
      fallback="/settings"
      fallbackSearch={{ view: "help" }}
      subtitle={
        <>
          <p>{t("Last updated: {date}", { date: LEGAL_UPDATED })}</p>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[13px]">
            <Languages className="size-4 shrink-0" />
            {t("This page is in English.")}
          </p>
        </>
      }
    >
      {visible.length === 0 ? (
        <EmptySearch q={q} />
      ) : (
        <div className="dp-list">
          {visible.map((s) => (
            <section key={s.id} id={s.id} className="border-t border-border py-6 first:border-t-0 first:pt-1">
              <h2 className="font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] md:text-[21px]">
                <span className="me-2 text-muted-foreground tabular-nums">{sections.indexOf(s) + 1}.</span>
                <Hl text={s.title} q={q} />
              </h2>
              {s.paras?.map((p, k) => (
                <p key={k} className="mt-2.5 text-[15px] leading-[1.65] text-foreground/80 md:text-[16px]">
                  <Hl text={p} q={q} />
                </p>
              ))}
              {s.bullets && (
                <ul className="mt-3 space-y-2.5">
                  {s.bullets.map((b, k) => (
                    <li key={k} className="relative ps-5 text-[15px] leading-[1.6] text-foreground/80 md:text-[16px]">
                      <span aria-hidden className="absolute start-0.5 top-[0.62em] size-1.5 rounded-full bg-primary/70" />
                      <Hl text={b} q={q} />
                    </li>
                  ))}
                </ul>
              )}
              {s.after?.map((p, k) => (
                <p key={k} className="mt-3 text-[15px] leading-[1.65] text-foreground/80 md:text-[16px]">
                  <Hl text={p} q={q} />
                </p>
              ))}
            </section>
          ))}
        </div>
      )}
    </PageShell>
  );
}
