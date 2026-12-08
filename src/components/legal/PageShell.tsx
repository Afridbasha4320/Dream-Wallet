import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Search, X, SearchX } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import "./pages.css";

/**
 * Full-width "official app" page: sticky frosted top bar (back + title), a large title,
 * a live search field, then the page content. Used by Help, FAQ, How to use, Privacy,
 * Terms, Rate and What's New.
 */
export function PageShell({
  title,
  subtitle,
  query,
  onQuery,
  searchPlaceholder,
  fallback = "/settings",
  fallbackSearch,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  query: string;
  onQuery: (q: string) => void;
  searchPlaceholder: string;
  /** Where Back goes when there is no history (page opened from a link or a notification). */
  fallback?: string;
  fallbackSearch?: Record<string, string>;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // The small bar title appears once the large title scrolls away (iOS style).
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [barTitle, setBarTitle] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setBarTitle(!e.isIntersecting), { rootMargin: "-56px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) window.history.back();
    else void navigate({ to: fallback, search: fallbackSearch as never });
  };

  return (
    <div className="dp-page min-h-screen bg-background text-foreground">
      <header className="dp-bar frosted sticky top-0 z-40 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="mx-auto grid h-[56px] max-w-[760px] grid-cols-[44px_1fr_44px] items-center px-3 md:px-6">
          <button
            type="button"
            onClick={goBack}
            aria-label={t("Back")}
            className="group grid size-10 place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          >
            <ArrowLeft className="size-[19px] transition-[translate] duration-200 group-hover:-translate-x-0.5" strokeWidth={2.3} />
          </button>
          <p
            aria-hidden={!barTitle}
            className={`truncate text-center text-[16px] font-semibold tracking-[-0.012em] transition-[opacity,translate] duration-200 motion-reduce:transition-none ${barTitle ? "opacity-100" : "translate-y-1 opacity-0"}`}
          >
            {title}
          </p>
          <span aria-hidden />
        </div>
      </header>

      <main className="mx-auto max-w-[760px] px-5 pb-28 pt-6 md:px-6 md:pt-10">
        <h1 ref={titleRef} className="dp-rise font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[44px]">{title}</h1>
        {subtitle && <div className="dp-rise mt-2 text-[15px] leading-relaxed text-muted-foreground md:text-[17px]">{subtitle}</div>}
        <div className="dp-rise mt-5">
          <SearchField value={query} onChange={onQuery} placeholder={searchPlaceholder} />
        </div>
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="group/search relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[17px] -translate-y-1/2 text-muted-foreground transition-colors duration-200 group-focus-within/search:text-primary" strokeWidth={2.2} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        className="h-11 w-full appearance-none rounded-full border-0 bg-secondary/80 pl-10 pr-10 text-[16px] text-foreground outline-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground focus:bg-card focus:ring-4 focus:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("Clear search")}
          className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-muted-foreground/20 text-foreground/70 transition-[scale] active:scale-90"
        >
          <X className="size-3.5" strokeWidth={2.6} />
        </button>
      )}
    </div>
  );
}

const norm = (s: string) => s.toLocaleLowerCase();

/** True when the query is empty or any of the texts contains it. */
export function matches(query: string, ...texts: (string | undefined)[]) {
  const q = norm(query.trim());
  if (!q) return true;
  return texts.some((x) => !!x && norm(x).includes(q));
}

/** The text with every match of the query marked. */
export function Hl({ text, q }: { text: string; q: string }) {
  const query = q.trim();
  if (!query) return <>{text}</>;
  const lower = norm(text);
  const needle = norm(query);
  const parts: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const at = lower.indexOf(needle, i);
    if (at === -1) {
      parts.push(<Fragment key={k++}>{text.slice(i)}</Fragment>);
      break;
    }
    if (at > i) parts.push(<Fragment key={k++}>{text.slice(i, at)}</Fragment>);
    parts.push(
      <mark key={k++} className="dp-mark">
        {text.slice(at, at + query.length)}
      </mark>,
    );
    i = at + query.length;
  }
  return <>{parts}</>;
}

export function EmptySearch({ q }: { q: string }) {
  return (
    <div className="dp-rise flex flex-col items-center px-6 py-16 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-secondary text-muted-foreground">
        <SearchX className="size-6" />
      </span>
      <p className="mt-4 text-[17px] font-semibold tracking-[-0.012em]">{t("No results")}</p>
      <p className="mt-1 max-w-[280px] text-[14px] leading-snug text-muted-foreground">
        {t("Nothing matches \"{q}\". Try another word.", { q: q.trim() })}
      </p>
    </div>
  );
}

/** Small uppercase section label, like iOS grouped lists. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="mb-1 mt-8 text-[13px] font-medium uppercase tracking-[0.04em] text-muted-foreground first:mt-0">{children}</h2>;
}
