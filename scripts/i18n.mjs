#!/usr/bin/env node
/**
 * Language files check.
 *
 *   node scripts/i18n.mjs            collect keys -> src/locales/en.json, report each language
 *   node scripts/i18n.mjs --check    same, exit 1 if a language misses keys or breaks a {value}/<tag>
 *   node scripts/i18n.mjs --prune    also drop keys no longer used from every language file
 *
 * Keys are the English strings passed to t("..."), tk("...") and tRich("...") in src/ and api/.
 * Server files under api/ stay self-contained (no relative imports, see api/cron/notify.ts):
 * each one that has a `// <i18n-data>` ... `// </i18n-data>` block gets its own keys written into it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const LOCALES = path.join(root, "src", "locales");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "locales") continue;
      walk(p, out);
    } else if (/\.(tsx?|mts)$/.test(e.name) && !e.name.endsWith(".gen.ts") && e.name !== "i18n.tsx") out.push(p);
  }
  return out;
}

const CALL = /(?<![\w$.])(t|tk|tRich)\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)\s*[,)]/g;
const LIT = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')`;
const TERNARY = new RegExp(String.raw`(?<![\w$.])(t|tRich)\(\s*[^"'\x60(),?]{1,60}\?\s*` + LIT + String.raw`\s*:\s*` + LIT + String.raw`\s*[,)]`, "g");
const DYNAMIC =/(?<![\w$.])(t|tRich)\(\s*(?!["'`)])([^,)]{0,60})/g;

function collect(files) {
  const keys = new Map(); // key -> first file
  const dynamic = [];
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    if (!/\b(t|tk|tRich)\(/.test(src)) continue;
    const rel = path.relative(root, f).replace(/\\/g, "/");
    for (const m of src.matchAll(CALL)) {
      // eslint-disable-next-line no-new-func
      const key = new Function(`return ${m[2]}`)();
      if (!keys.has(key)) keys.set(key, rel);
    }
    // Plurals written as t(n === 1 ? "one" : "many", ...): both literals are keys.
    for (const m of src.matchAll(TERNARY)) {
      for (const lit of [m[2], m[3]]) {
        // eslint-disable-next-line no-new-func
        const key = new Function(`return ${lit}`)();
        if (!keys.has(key)) keys.set(key, rel);
      }
    }
    for (const m of src.matchAll(DYNAMIC)) dynamic.push(`${rel}: ${m[1]}(${m[2].trim()}`);
  }
  return { keys, dynamic };
}

const srcFiles = walk(path.join(root, "src"));
const apiFiles = walk(path.join(root, "api"));
const { keys, dynamic } = collect([...srcFiles, ...apiFiles]);

const en = {};
for (const k of keys.keys()) en[k] = k;
fs.mkdirSync(LOCALES, { recursive: true });
fs.writeFileSync(path.join(LOCALES, "en.json"), JSON.stringify(en, null, 2) + "\n");

const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const tags = (s) => [...s.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort().join("");

let bad = false;
const all = {};
console.log(`${keys.size} keys.`);
for (const file of fs.readdirSync(LOCALES).filter((f) => f.endsWith(".json") && f !== "en.json").sort()) {
  const code = file.replace(/\.json$/, "");
  const p = path.join(LOCALES, file);
  const dict = JSON.parse(fs.readFileSync(p, "utf8"));
  const missing = [...keys.keys()].filter((k) => !dict[k]);
  const stale = Object.keys(dict).filter((k) => !keys.has(k));
  const broken = [...keys.keys()].filter((k) => dict[k] && (holes(dict[k]) !== holes(k) || tags(dict[k]) !== tags(k)));
  console.log(`${code}: ${Object.keys(dict).length - stale.length}/${keys.size}` + (missing.length ? `, ${missing.length} missing` : "") + (stale.length ? `, ${stale.length} unused` : "") + (broken.length ? `, ${broken.length} with a wrong {value} or <tag>` : ""));
  if (args.has("--verbose")) {
    for (const k of missing.slice(0, 40)) console.log(`   missing: ${k}`);
    for (const k of broken) console.log(`   broken: ${k}  =>  ${dict[k]}`);
  }
  if (missing.length || broken.length) bad = true;
  if (args.has("--prune") && stale.length) {
    for (const k of stale) delete dict[k];
    fs.writeFileSync(p, JSON.stringify(dict, null, 2) + "\n");
  }
  all[code] = dict;
}

// Server files: write each file's own keys into its <i18n-data> block.
const BLOCK = /(\/\/ <i18n-data>[^\n]*\n)[\s\S]*?(\n[ \t]*\/\/ <\/i18n-data>)/;
for (const f of apiFiles) {
  const src = fs.readFileSync(f, "utf8");
  if (!BLOCK.test(src)) continue;
  const own = [...collect([f]).keys.keys()];
  const data = {};
  for (const [code, dict] of Object.entries(all)) {
    const part = Object.fromEntries(own.filter((k) => dict[k]).map((k) => [k, dict[k]]));
    if (Object.keys(part).length) data[code] = part;
  }
  const body = `const I18N: Record<string, Record<string, string>> = ${JSON.stringify(data)};`;
  const next = src.replace(BLOCK, (_, a, b) => a + body + b);
  if (next !== src) fs.writeFileSync(f, next);
  console.log(`${path.relative(root, f)}: ${own.length} keys, ${Object.keys(data).length} languages written`);
}

if (args.has("--dynamic")) for (const d of dynamic) console.log(`dynamic: ${d}`);
if (args.has("--check") && bad) process.exit(1);
