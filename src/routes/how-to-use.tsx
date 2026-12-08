import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PlusCircle, Mic, ScanLine, Wallet, Target, PieChart, Users, Plane, Sparkles, Bell, Lock } from "lucide-react";
import { t } from "@/lib/i18n";
import { HOW_TO } from "@/lib/helpContent";
import { PageShell, Hl, matches, EmptySearch } from "@/components/legal/PageShell";

export const Route = createFileRoute("/how-to-use")({
  component: HowToUsePage,
});

const ICONS = [PlusCircle, Mic, ScanLine, Wallet, Target, PieChart, Users, Plane, Sparkles, Bell, Lock];
const TILES = ["bg-[#0a84ff]", "bg-[#ff3b30]", "bg-[#5e5ce6]", "bg-primary", "bg-[#ff9500]", "bg-[#30b0c7]", "bg-[#af52de]", "bg-[#34c759]", "bg-[#7c5cff]", "bg-[#ff2d55]", "bg-[#636366]"];

function HowToUsePage() {
  const [q, setQ] = useState("");
  const items = HOW_TO.map((h, i) => ({ i, title: t(h.title), desc: t(h.desc), en: h })).filter((h) =>
    matches(q, h.title, h.desc, h.en.title, h.en.desc),
  );

  return (
    <PageShell
      title={t("How to Use Dream Pocket")}
      query={q}
      onQuery={setQ}
      searchPlaceholder={t("Search guides")}
      fallback="/settings"
      fallbackSearch={{ view: "help" }}
    >
      {items.length === 0 ? (
        <EmptySearch q={q} />
      ) : (
        <ol className="dp-list">
          {items.map((h) => {
            const Icon = ICONS[h.i] ?? PlusCircle;
            return (
              <li key={h.i} className="flex gap-4 border-t border-border py-5 first:border-t-0 first:pt-1">
                <span className={`grid size-9 shrink-0 place-items-center rounded-[10px] text-white ${TILES[h.i] ?? "bg-primary"}`}>
                  <Icon className="size-[18px]" strokeWidth={2.1} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.012em] md:text-[17px]">
                    <Hl text={h.title} q={q} />
                  </h2>
                  <p className="mt-1 text-[15px] leading-[1.6] text-foreground/75 md:text-[16px]">
                    <Hl text={h.desc} q={q} />
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </PageShell>
  );
}
