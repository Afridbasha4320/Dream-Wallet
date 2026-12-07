/**
 * Backup for voice entry when the AI step fails (Google busy / limit / offline AI): read the amount
 * from the spoken words on the phone itself, so the form is still filled and the user only checks it.
 * Handles digits ("3000", "3,000", "3k", "₹500") and number words in English, Telugu and Hindi
 * (Devanagari + Latin): "three thousand", "మూడు వేలు", "teen hazaar", "तीन हज़ार", "rendu vandala yabhai".
 * Returns null when no clear amount is found (the form then asks for it).
 */

const UNITS: Record<string, number> = {};
const MULTS: Record<string, number> = {};
const add = (table: Record<string, number>, n: number, ...words: string[]) => words.forEach((w) => (table[w] = n));

// English
add(UNITS, 1, "one", "a"); add(UNITS, 2, "two"); add(UNITS, 3, "three"); add(UNITS, 4, "four"); add(UNITS, 5, "five");
add(UNITS, 6, "six"); add(UNITS, 7, "seven"); add(UNITS, 8, "eight"); add(UNITS, 9, "nine"); add(UNITS, 10, "ten");
add(UNITS, 11, "eleven"); add(UNITS, 12, "twelve"); add(UNITS, 15, "fifteen"); add(UNITS, 20, "twenty"); add(UNITS, 25, "twenty-five");
add(UNITS, 30, "thirty"); add(UNITS, 40, "forty"); add(UNITS, 50, "fifty"); add(UNITS, 60, "sixty"); add(UNITS, 70, "seventy");
add(UNITS, 80, "eighty"); add(UNITS, 90, "ninety");
add(MULTS, 100, "hundred"); add(MULTS, 1000, "thousand", "k"); add(MULTS, 100000, "lakh", "lakhs", "lac");
// Telugu (script + common Latin spellings)
add(UNITS, 1, "ఒక", "ఒకటి", "oka", "okati"); add(UNITS, 2, "రెండు", "రెండ", "rendu"); add(UNITS, 3, "మూడు", "మూడ", "moodu", "mudu");
add(UNITS, 4, "నాలుగు", "నాలుగ", "nalugu"); add(UNITS, 5, "ఐదు", "అయిదు", "ఐద", "aidu", "ayidu"); add(UNITS, 6, "ఆరు", "ఆర", "aaru", "aru");
add(UNITS, 7, "ఏడు", "ఏడ", "edu", "yedu"); add(UNITS, 8, "ఎనిమిది", "enimidi"); add(UNITS, 9, "తొమ్మిది", "tommidi");
add(UNITS, 10, "పది", "padi"); add(UNITS, 20, "ఇరవై", "iravai", "iravay"); add(UNITS, 30, "ముప్పై", "muppai", "muppay");
add(UNITS, 40, "నలభై", "nalabhai"); add(UNITS, 50, "యాభై", "ఏభై", "yabhai", "yaabhai"); add(UNITS, 60, "అరవై", "aravai");
add(UNITS, 70, "డెబ్బై", "debbai"); add(UNITS, 80, "ఎనభై", "enabhai"); add(UNITS, 90, "తొంభై", "tombhai");
add(MULTS, 100, "వంద", "వందలు", "వందల", "వందా", "vanda", "vandalu", "vandala");
add(MULTS, 1000, "వేలు", "వేల", "వెయ్యి", "వేయి", "velu", "vela", "veyyi");
add(MULTS, 100000, "లక్ష", "లక్షలు", "లక్షల", "laksha", "lakshalu");
add(UNITS, 100, "నూరు"); add(UNITS, 1000, "వెయ్యి");
// Hindi (Devanagari + Latin)
add(UNITS, 1, "एक", "ek"); add(UNITS, 2, "दो", "do"); add(UNITS, 3, "तीन", "teen"); add(UNITS, 4, "चार", "char", "chaar");
add(UNITS, 5, "पांच", "पाँच", "paanch", "panch"); add(UNITS, 6, "छह", "छः", "chhe", "che"); add(UNITS, 7, "सात", "saat");
add(UNITS, 8, "आठ", "aath"); add(UNITS, 9, "नौ", "nau"); add(UNITS, 10, "दस", "das"); add(UNITS, 20, "बीस", "bees");
add(UNITS, 25, "पच्चीस", "pachchis"); add(UNITS, 30, "तीस", "tees"); add(UNITS, 40, "चालीस", "chalis"); add(UNITS, 50, "पचास", "pachas");
add(UNITS, 1.5, "डेढ़", "dedh"); add(UNITS, 2.5, "ढाई", "dhai");
add(MULTS, 100, "सौ", "sau"); add(MULTS, 1000, "हज़ार", "हजार", "hazaar", "hazar", "hajar");
add(MULTS, 100000, "लाख", "lakh");

const MULT_VALUES = new Set([100, 1000, 100000]);

/** Splits Telugu words that carry the multiplier glued on ("మూడువేలు", "వెయ్యిరూపాయలు"). */
function tokens(text: string): string[] {
  const lower = text.toLowerCase().replace(/[₹,]/g, (c) => (c === "," ? "" : " "));
  return lower
    .split(/[\s!?;:()"'“”]+|\.(?!\d)/)
    .flatMap((w) => {
      const glued = w.match(/^(.+?)(వేలు|వేల|వందలు|వందల|వంద|లక్షలు|లక్ష)(.*)$/);
      return glued && UNITS[glued[1]!] !== undefined ? [glued[1]!, glued[2]!, glued[3]!] : [w];
    })
    .map((w) => w.replace(/(కి|కు|లో|కోసం)$/, ""))
    .filter(Boolean);
}

export function guessAmount(text: string): number | null {
  const found: number[] = [];
  const ws = tokens(text);
  let i = 0;
  while (i < ws.length) {
    const w = ws[i]!;
    // Digits: "3000", "3k", "1.5k", "2 lakh", "500rs"
    const d = w.match(/^(\d+(?:\.\d+)?)(k|rs|₹|\/-|రూపాయలు)?$/);
    if (d) {
      let n = Number(d[1]);
      if (d[2] === "k") n *= 1000;
      const next = ws[i + 1];
      if (next && MULTS[next]) { n *= MULTS[next]!; i++; }
      found.push(n);
      i++;
      continue;
    }
    // Words: [unit] [mult] [unit] [mult] ... e.g. "rendu vela aidu vandalu" = 2500, "three thousand five hundred"
    if (UNITS[w] !== undefined || MULTS[w] !== undefined) {
      let total = 0;
      let cur = 0;
      let used = false;
      while (i < ws.length && (UNITS[ws[i]!] !== undefined || MULTS[ws[i]!] !== undefined)) {
        const x = ws[i]!;
        if (MULTS[x] !== undefined && !(UNITS[x] !== undefined && cur === 0 && !MULT_VALUES.has(UNITS[x]!) )) {
          const m = MULTS[x]!;
          if (m === 100) cur = (cur || 1) * 100;
          else { total += (cur || 1) * m; cur = 0; }
        } else {
          cur += UNITS[x]!;
        }
        used = true;
        i++;
      }
      const n = total + cur;
      // A lone "a"/"oka"/"do" etc. is not an amount; only keep word numbers of 10 and more.
      if (used && n >= 10) found.push(n);
      continue;
    }
    i++;
  }
  const clear = found.filter((n) => Number.isFinite(n) && n > 0 && n <= 100_000_000);
  // One amount said: use it. Several: the user said more than one thing; let the form ask (null).
  return clear.length === 1 ? Math.round(clear[0]! * 100) / 100 : null;
}
