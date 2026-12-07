/**
 * Reads a rupee amount from spoken words, on the phone and on the server:
 * - when the voice AI step fails (Google busy / limit / offline AI), so the form is still filled;
 * - when the AI left the amount empty although the words clearly say one.
 * Handles digits ("3000", "3,000", "3k", "₹500", "రూ.500") and number words from 1 to crores in
 * Telugu (script + Latin: "మూడు వేలు", "రెండొందల యాభై", "రెండున్నర వేలు", "ఒకటిన్నర లక్ష",
 * "అర లక్ష", "నూట ఇరవై ఐదు", "పదిహేను వందలు", "రెండు కోట్లు", "rendu vela aidu vandalu"),
 * English ("three thousand five hundred", "two crore") and Hindi ("teen hazaar", "डेढ़ लाख").
 * Returns null when no clear amount is found (the form then asks for it).
 */

type Tok = { n: number } | { m: number; half?: boolean };
const LEX = new Map<string, Tok>();
const num = (n: number, ...words: string[]) => words.forEach((w) => LEX.set(w, { n }));
const mult = (m: number, ...words: string[]) => words.forEach((w) => LEX.set(w, { m }));

/* ------------------------------------------------------------------ Telugu (script) */
const TE_UNITS: [number, string[]][] = [
  [1, ["ఒకటి", "ఒక", "ఒక్క", "ఓ"]],
  [2, ["రెండు"]],
  [3, ["మూడు"]],
  [4, ["నాలుగు", "నాలుక్కు"]],
  [5, ["ఐదు", "అయిదు", "ఐదో"]],
  [6, ["ఆరు"]],
  [7, ["ఏడు"]],
  [8, ["ఎనిమిది", "ఎనిమిదీ"]],
  [9, ["తొమ్మిది", "తొమ్మిదీ"]],
  [10, ["పది", "పదీ"]],
];
for (const [n, ws] of TE_UNITS) num(n, ...ws);
num(11, "పదకొండు", "పదకొండ");
num(12, "పన్నెండు", "పన్నెండ");
num(13, "పదమూడు", "పదముడు");
num(14, "పద్నాలుగు", "పదునాలుగు", "పధ్నాలుగు");
num(15, "పదిహేను", "పదైదు", "పదిహేన");
num(16, "పదహారు", "పదారు", "పదియారు");
num(17, "పదిహేడు", "పదేడు");
num(18, "పద్దెనిమిది", "పద్దెనిమిదీ", "పదెనిమిది");
num(19, "పందొమ్మిది", "పంతొమ్మిది");
num(20, "ఇరవై", "ఇరవయ్యి", "ఇరవయి", "ఇర్వై");
num(30, "ముప్పై", "ముప్పయి", "ముప్పయ్యి", "ముప్ఫై");
num(40, "నలభై", "నలబై", "నలభయి", "నలభయ్యి");
num(50, "యాభై", "యాబై", "ఏభై", "యాభయి", "యాభయ్యి");
num(60, "అరవై", "అరవయి", "అరవయ్యి");
num(70, "డెబ్బై", "డెబ్భై", "డెబ్బయి", "డెబ్బయ్యి");
num(80, "ఎనభై", "ఎనబై", "ఎనభయి", "ఎనభయ్యి");
num(90, "తొంభై", "తొంబై", "తొంభయి", "తొంభయ్యి");
num(100, "నూరు", "నూట", "నూటి");
num(0.5, "అర");
num(0.25, "పావు");
num(0.75, "ముప్పావు");
mult(100, "వంద", "వందలు", "వందల", "వందా", "ఒంద", "ఒందలు");
mult(1000, "వెయ్యి", "వేయి", "వేలు", "వేల", "వెయ్యు", "వేలా");
mult(100000, "లక్ష", "లక్షలు", "లక్షల", "లక్షా", "లక్షు");
mult(10000000, "కోటి", "కోట్లు", "కోట్ల", "కోటీ");
// Glued hundreds: రెండొందలు = 200 … తొమ్మిదొందల = 900 (unit minus its last vowel sign + ొందలు).
for (const [n, ws] of TE_UNITS) {
  if (n < 2 || n > 9) continue;
  for (const w of ws) {
    const stem = w.replace(/[ుిీో]$/, "");
    for (const tail of ["ొందలు", "ొందల", "ొంద", "ందలు", "ందల"]) LEX.set(stem + tail, { n: n * 100 });
  }
}
// "and a half": ఒకటిన్నర = 1.5, రెండున్నర = 2.5 … పదిన్నర = 10.5; వెయ్యిన్నర = 1500, లక్షన్నర = 1.5 lakh.
for (const [n, ws] of TE_UNITS) for (const w of ws) LEX.set(`${w}న్నర`, { n: n + 0.5 });
for (const [w, m] of [["వెయ్యి", 1000], ["వేయి", 1000], ["లక్ష", 100000], ["కోటి", 10000000], ["వంద", 100]] as const) {
  LEX.set(`${w}న్నర`, { m, half: true });
}

/* ------------------------------------------------------------------ Telugu (Latin, as typed / heard) */
const TL_UNITS: [number, string[]][] = [
  [1, ["okati", "oka", "okka", "o"]],
  [2, ["rendu", "rend"]],
  [3, ["moodu", "mudu", "muudu"]],
  [4, ["nalugu", "naalugu"]],
  [5, ["aidu", "ayidu", "aydu"]],
  [6, ["aaru", "aru"]],
  [7, ["edu", "yedu", "eedu"]],
  [8, ["enimidi", "enmidi", "yenimidi"]],
  [9, ["tommidi", "thommidi"]],
  [10, ["padi", "padhi"]],
];
for (const [n, ws] of TL_UNITS) num(n, ...ws.filter((w) => w !== "o" && w !== "rend"));
num(11, "padakondu"); num(12, "pannendu"); num(13, "padamudu", "padamoodu"); num(14, "padnalugu", "padhnalugu");
num(15, "padihenu", "padhihenu", "padaidu"); num(16, "padaharu", "padaaru"); num(17, "padihedu"); num(18, "paddenimidi");
num(19, "pandommidi", "panthommidi");
num(20, "iravai", "iravay", "iravayi", "iravaiyi"); num(30, "muppai", "muppay", "muppayi"); num(40, "nalabhai", "nalabai", "nalabhay");
num(50, "yabhai", "yaabhai", "yabai", "yaabai", "ebhai"); num(60, "aravai", "aravay", "aravayi"); num(70, "debbai", "debbay", "debbayi");
num(80, "enabhai", "enabai", "enabhay"); num(90, "tombhai", "tombai", "thombhai");
num(100, "nuru", "nooru", "nuta", "noota");
num(0.5, "ara"); num(0.25, "paavu", "pavu"); num(0.75, "muppavu", "muppaavu");
mult(100, "vanda", "vandalu", "vandala", "vandha", "vandhalu", "vandhala");
mult(1000, "veyyi", "veyi", "velu", "vela", "veelu", "veela");
mult(100000, "laksha", "lakshalu", "lakshala", "lacha", "lachalu");
mult(10000000, "koti", "kotlu", "kotla");
for (const [n, ws] of TL_UNITS) {
  for (const w of ws) {
    if (n >= 2 && n <= 9) for (const tail of ["ondalu", "ondala", "vandalu", "vandala"]) LEX.set(w.replace(/[ui]$/, "") + tail, { n: n * 100 });
    if (w.length > 1) LEX.set(`${w}nnara`, { n: n + 0.5 });
  }
}
LEX.set("veyyinnara", { m: 1000, half: true });
LEX.set("lakshannara", { m: 100000, half: true });

/* ------------------------------------------------------------------ English */
num(1, "one", "a"); num(2, "two"); num(3, "three"); num(4, "four"); num(5, "five"); num(6, "six"); num(7, "seven");
num(8, "eight"); num(9, "nine"); num(10, "ten"); num(11, "eleven"); num(12, "twelve"); num(13, "thirteen");
num(14, "fourteen"); num(15, "fifteen"); num(16, "sixteen"); num(17, "seventeen"); num(18, "eighteen"); num(19, "nineteen");
num(20, "twenty"); num(30, "thirty"); num(40, "forty"); num(50, "fifty"); num(60, "sixty"); num(70, "seventy");
num(80, "eighty"); num(90, "ninety"); num(0.5, "half");
mult(100, "hundred", "hundreds"); mult(1000, "thousand", "thousands", "k"); mult(100000, "lakh", "lakhs", "lac", "lacs");
mult(10000000, "crore", "crores", "cr");

/* ------------------------------------------------------------------ Hindi (Devanagari + Latin) */
num(1, "एक", "ek"); num(2, "दो", "do"); num(3, "तीन", "teen"); num(4, "चार", "char", "chaar"); num(5, "पांच", "पाँच", "paanch", "panch");
num(6, "छह", "छः", "chhe", "che"); num(7, "सात", "saat"); num(8, "आठ", "aath"); num(9, "नौ", "nau"); num(10, "दस", "das");
num(20, "बीस", "bees"); num(25, "पच्चीस", "pachchis"); num(30, "तीस", "tees"); num(40, "चालीस", "chalis"); num(50, "पचास", "pachas");
num(1.5, "डेढ़", "dedh"); num(2.5, "ढाई", "dhai");
mult(100, "सौ", "sau"); mult(1000, "हज़ार", "हजार", "hazaar", "hazar", "hajar"); mult(100000, "लाख", "lakh");
mult(10000000, "करोड़", "करोड", "karod", "karor");

/** Endings glued on a number word: case markers, "rupees", "became". Removed only when the bare word is known. */
const TE_TAILS = ["రూపాయలకి", "రూపాయలు", "రూపాయల", "రూపాయి", "రూపాయ", "కోసం", "అయ్యాయి", "అయింది", "అయ్యింది", "కి", "కు", "లో", "తో", "కీ", "కూ", "ని", "కే", "లకి"];
const LATIN_TAILS = ["rupees", "rupayalu", "rupaayalu", "rs", "ki", "ku", "lo"];
const ENTRIES = [...LEX.keys()].sort((a, b) => b.length - a.length);

/** Splits a glued word into known number words ("రెండువేలఐదొందలు" → రెండు, వేల, ఐదొందలు); null if it is not all number. */
function segment(word: string): string[] | null {
  const best: (string[] | null)[] = Array(word.length + 1).fill(null);
  best[0] = [];
  for (let i = 0; i < word.length; i++) {
    if (!best[i]) continue;
    for (const e of ENTRIES) {
      if (e.length > 1 && word.startsWith(e, i) && !best[i + e.length]) best[i + e.length] = [...best[i]!, e];
    }
  }
  return best[word.length];
}

function lookup(word: string): string[] | null {
  if (LEX.has(word)) return [word];
  let w = word;
  for (let k = 0; k < 3; k++) {
    const tail = [...TE_TAILS, ...LATIN_TAILS].find((t) => w.length > t.length && w.endsWith(t));
    if (!tail) break;
    w = w.slice(0, -tail.length);
    if (LEX.has(w)) return [w];
  }
  // Glued Telugu only (Latin words are short and would mis-split): keep it when it holds a real number.
  if (!/[ఀ-౿]/.test(w)) return null;
  const parts = segment(w);
  return parts && parts.some((p) => { const t = LEX.get(p)!; return "m" in t || t.n >= 10; }) ? parts : null;
}

type Item = { digits: number } | { word: string };

function items(text: string): Item[] {
  const clean = text
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/₹|rs\.?(?=\s*\d)|రూ\.?(?=\s*\d)/g, " ")
    // "3వేలు", "500రూపాయలు", "రూ500": digits and letters apart
    .replace(/(\d)(?=[ऀ-ॿఀ-౿])/g, "$1 ")
    .replace(/([ऀ-ॿఀ-౿])(?=\d)/g, "$1 ")
    .replace(/-/g, " ");
  const out: Item[] = [];
  for (const raw of clean.split(/[\s!?;:()"'“”/]+|\.(?!\d)/)) {
    if (!raw) continue;
    const d = raw.match(/^(\d+(?:\.\d+)?)(k|rs|\/)?$/);
    if (d) {
      out.push({ digits: Number(d[1]) * (d[2] === "k" ? 1000 : 1) });
      continue;
    }
    const parts = lookup(raw);
    if (parts) parts.forEach((p) => out.push({ word: p }));
    else out.push({ word: raw });
  }
  return out;
}

/** Reads one run of number words / digits: [unit] [mult] [unit] [mult] … (Indian order). */
function readRun(run: Tok[]): number {
  let total = 0;
  let cur = 0;
  for (const t of run) {
    if ("n" in t) cur += t.n;
    else if (t.m === 100) cur = (cur || 1) * 100 + (t.half ? 50 : 0);
    else {
      total += (cur || 1) * t.m + (t.half ? t.m / 2 : 0);
      cur = 0;
    }
  }
  return total + cur;
}

export function guessAmount(text: string): number | null {
  const list = items(text);
  const found: number[] = [];
  let i = 0;
  while (i < list.length) {
    const it = list[i]!;
    const tok = "digits" in it ? { n: it.digits } : LEX.get(it.word);
    if (!tok) {
      i++;
      continue;
    }
    const run: Tok[] = [];
    let hasDigits = false;
    let hasMult = false;
    while (i < list.length) {
      const x = list[i]!;
      const t: Tok | undefined = "digits" in x ? { n: x.digits } : LEX.get(x.word);
      if (!t) break;
      // Two plain numbers in a row after digits ("150 200") are two amounts, not one.
      if ("digits" in x && run.length && !hasMult && run.some((r) => "n" in r)) break;
      if ("digits" in x) hasDigits = true;
      if ("m" in t) hasMult = true;
      run.push(t);
      i++;
    }
    const n = readRun(run);
    // A lone small word ("oka coffee", "రెండు టీలు", "a") is a count, not an amount.
    if (hasDigits || hasMult || n >= 10) found.push(n);
  }
  const clear = found.filter((n) => Number.isFinite(n) && n > 0 && n <= 1_000_000_000);
  // One amount said: use it. Several: the user said more than one thing; let the form ask (null).
  return clear.length === 1 ? Math.round(clear[0]! * 100) / 100 : null;
}
