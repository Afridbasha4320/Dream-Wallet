// Checks the on-phone amount reader used when the voice AI step fails.
// Run: node --experimental-transform-types scripts/test-voice-local.mts
import { guessAmount } from "../src/lib/voiceLocal.ts";

const cases: [string, number | null][] = [
  ["ఈరోజు హాస్పిటల్ కి మూడు వేలు అయ్యాయి", 3000],
  ["ఈరోజు హాస్పిటల్ కి 3000 అయ్యాయి", 3000],
  ["పెట్రోల్ కి ఐదు వందలు", 500],
  ["రెండు వేల ఐదు వందలు రెంట్", 2500],
  ["మూడువేలు హాస్పిటల్", 3000],
  ["వెయ్యి రూపాయలు కూరగాయలు", 1000],
  ["nenu ivala petrol ki 500 kottanu", 500],
  ["rendu vela rupees groceries", 2000],
  ["I spent 150 rupees on travel today", 150],
  ["Yesterday I paid 3,000 for groceries", 3000],
  ["three thousand five hundred rent", 3500],
  ["2.5k shopping", 2500],
  ["₹450 lunch", 450],
  ["Aaj office jaane ke liye 100 rupaye kharch kiye", 100],
  ["teen hazaar hospital", 3000],
  ["आज अस्पताल में तीन हज़ार खर्च हुए", 3000],
  ["dedh lakh bike", 150000],
  ["100 on breakfast and 150 on bus", null],
  ["hospital ki velli vachanu", null],
  ["one coffee", null],
  ["so I spent 200 on snacks", 200],
  ["petrol 500. done", 500],
];
let fail = 0;
for (const [text, want] of cases) {
  const got = guessAmount(text);
  const ok = got === want;
  if (!ok) fail++;
  console.log(ok ? "ok  " : "FAIL", JSON.stringify(text), "->", got, ok ? "" : `(want ${want})`);
}
console.log(`\n${cases.length - fail} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
