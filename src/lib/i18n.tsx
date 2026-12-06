/**
 * App languages.
 *
 * - The English text IS the key: `t("Add expense")`. A language file
 *   (`src/locales/<code>.json`) maps that English text to the translation; a
 *   missing entry falls back to English, so nothing ever shows blank.
 * - Values: `t("Hi {name}", { name })`. Rich text: `tRich("Tap <b>Add</b>", { b: (c) => <strong>{c}</strong> })`.
 * - Strings defined outside components (menus, constants): wrap them in `tk("...")`
 *   so the extractor finds them, then show them with `t(item.label)`.
 * - `npm run i18n` (scripts/i18n.mjs) collects every key into `src/locales/en.json`
 *   and reports what each language is missing.
 * - Dates use `dateLocale()` / `formatDate()`; amounts stay `en-IN` (Latin digits,
 *   lakh grouping) in every language.
 */
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";

export type Language = {
  code: string;
  /** English name. */
  name: string;
  /** Name in its own script. */
  native: string;
  group: "india" | "world";
  rtl?: boolean;
  /** Google Fonts family for the script (loaded only when chosen). */
  font?: string;
  /** Region used for date formats. */
  region?: string;
};

export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English", group: "india", region: "IN" },
  { code: "te", name: "Telugu", native: "తెలుగు", group: "india", font: "Noto Sans Telugu", region: "IN" },
  { code: "hi", name: "Hindi", native: "हिन्दी", group: "india", font: "Noto Sans Devanagari", region: "IN" },
  { code: "ta", name: "Tamil", native: "தமிழ்", group: "india", font: "Noto Sans Tamil", region: "IN" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", group: "india", font: "Noto Sans Kannada", region: "IN" },
  { code: "ml", name: "Malayalam", native: "മലയാളം", group: "india", font: "Noto Sans Malayalam", region: "IN" },
  { code: "mr", name: "Marathi", native: "मराठी", group: "india", font: "Noto Sans Devanagari", region: "IN" },
  { code: "bn", name: "Bengali", native: "বাংলা", group: "india", font: "Noto Sans Bengali", region: "IN" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી", group: "india", font: "Noto Sans Gujarati", region: "IN" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", group: "india", font: "Noto Sans Gurmukhi", region: "IN" },
  { code: "ur", name: "Urdu", native: "اردو", group: "india", rtl: true, font: "Noto Naskh Arabic", region: "IN" },
  { code: "es", name: "Spanish", native: "Español", group: "world" },
  { code: "fr", name: "French", native: "Français", group: "world" },
  { code: "de", name: "German", native: "Deutsch", group: "world" },
  { code: "pt", name: "Portuguese", native: "Português", group: "world", region: "BR" },
  { code: "ar", name: "Arabic", native: "العربية", group: "world", rtl: true, font: "Noto Naskh Arabic" },
  { code: "zh", name: "Chinese (Simplified)", native: "简体中文", group: "world", font: "Noto Sans SC", region: "CN" },
  { code: "ja", name: "Japanese", native: "日本語", group: "world", font: "Noto Sans JP" },
  { code: "ru", name: "Russian", native: "Русский", group: "world" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia", group: "world" },
];

type Dict = Record<string, string>;

// en.json is only the list of keys (English is the fallback), so it is never loaded.
const loaders = import.meta.glob<{ default: Dict }>(["../locales/*.json", "!../locales/en.json"]);
const loaderFor = (code: string) => loaders[`../locales/${code}.json`];

/** Languages that have a translation file (plus English). */
export const AVAILABLE_LANGUAGES = LANGUAGES.filter((l) => l.code === "en" || !!loaderFor(l.code));

const STORAGE_KEY = "dp-language";
let current = "en";
let dict: Dict = {};
const listeners = new Set<() => void>();

export function getLanguage() {
  return current;
}

export function languageInfo(code = current): Language {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]!;
}

function interpolate(s: string, vars?: Record<string, string | number>) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Translate an English string into the chosen language. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const s = current === "en" ? key : dict[key] || key;
  return interpolate(s, vars);
}

/**
 * A category name for display. The "Home" category (household spending) needs its own key,
 * because "Home" alone is the Home tab. The key is marked in expense-utils.ts.
 */
export function tCategory(name: string): string {
  if (name === "Home") return current === "en" ? "Home" : t("Home (household category)");
  return t(name);
}

/** Marks a string for translation without translating it now (show it later with `t()`). */
export function tk<T extends string>(key: T): T {
  return key;
}

type TagRender = (chunk: ReactNode, i: number) => ReactNode;

/**
 * Translate a string that holds simple tags, e.g. "Tap <b>Add</b> to save",
 * rendering each tag with the given function. Tags must not be nested.
 */
export function tRich(key: string, tags: Record<string, TagRender>, vars?: Record<string, string | number>): ReactNode {
  const s = t(key, vars);
  const out: ReactNode[] = [];
  const re = /<(\w+)>([\s\S]*?)<\/\1>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const render = tags[m[1]!];
    out.push(<Fragment key={i}>{render ? render(m[2], i) : m[2]}</Fragment>);
    i++;
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out}</>;
}

/** BCP 47 tag for Intl date/time formats in the chosen language (always Latin digits). */
export function dateLocale(code = current) {
  const l = languageInfo(code);
  return `${l.code}${l.region ? `-${l.region}` : ""}-u-nu-latn`;
}

export function formatDate(d: Date | number, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(dateLocale(), opts).format(d);
}

function applyDocument(code: string) {
  if (typeof document === "undefined") return;
  const l = languageInfo(code);
  const html = document.documentElement;
  html.lang = l.code;
  html.dir = l.rtl ? "rtl" : "ltr";
  if (l.font) {
    const id = `dp-font-${l.font.replace(/\s+/g, "-")}`;
    if (!document.getElementById(id)) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${l.font.replace(/\s+/g, "+")}:wght@400;500;600;700&display=swap`;
      document.head.appendChild(link);
    }
    html.style.setProperty("--font-script", `"${l.font}"`);
  } else {
    html.style.removeProperty("--font-script");
  }
}

function storedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "en";
  } catch {
    return "en";
  }
}

const RELOAD_KEY = "dp-language-reload";

/** One reload per visit when a language file is missing after an app update. */
function reloadIntoUpdate(code: string): boolean {
  if (typeof window === "undefined" || !navigator.onLine) return false;
  try {
    if (sessionStorage.getItem(RELOAD_KEY)) return false;
    sessionStorage.setItem(RELOAD_KEY, "1");
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Switch the app language (loads its file first). Returns false if it can't be loaded. */
export async function setLanguage(code: string): Promise<boolean> {
  const loader = loaderFor(code);
  if (code !== "en" && !loader) return false;
  try {
    dict = code === "en" ? {} : (await loader!()).default;
  } catch {
    // The app was updated while this page stayed open: its language files have new names now,
    // so the old page can't load them. Reload once into the new version with this choice saved.
    if (reloadIntoUpdate(code)) return true;
    return false;
  }
  try {
    sessionStorage.removeItem(RELOAD_KEY);
  } catch {
    /* ignore */
  }
  current = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // private mode: the choice lasts for this visit
  }
  applyDocument(code);
  listeners.forEach((fn) => fn());
  return true;
}

/** Called once before the first render, so the first screen is already in the right language. */
export async function initI18n() {
  const code = storedLanguage();
  if (code !== "en" && !(await setLanguage(code))) applyDocument("en");
  else if (code === "en") applyDocument("en");
}

/** The language saved on the account wins over this device's choice (signed in on a new phone). */
export function applyAccountLanguage(code: unknown) {
  if (typeof code !== "string" || !code || code === current) return;
  if (!AVAILABLE_LANGUAGES.some((l) => l.code === code)) return;
  void setLanguage(code);
}

const LangContext = createContext("en");

/** Holds the current language; everything below re-renders when it changes. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState(current);
  useEffect(() => {
    const fn = () => setLang(current);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** The current language code; components that call it re-render when it changes. */
export function useLanguage() {
  return useContext(LangContext);
}

/** Re-mounts the screens when the language changes, so every text redraws in the new language. */
export function LanguageRemount({ children }: { children: ReactNode }) {
  const lang = useLanguage();
  return <Fragment key={lang}>{children}</Fragment>;
}
