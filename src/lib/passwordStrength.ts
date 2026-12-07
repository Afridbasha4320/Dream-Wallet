/**
 * New-password rules for sign-up: four visible steps + a block on very common passwords.
 *
 * Why not "no two users may share a password": Firebase keeps only salted hashes, so the app
 * cannot compare passwords across accounts, and telling someone "that password is taken"
 * would reveal another person's password. Blocking the passwords attackers try first gives
 * the real protection that rule was after.
 */
import { tk } from "@/lib/i18n";

export const PASSWORD_STEPS = [
  { id: "length", label: tk("At least 8 characters"), test: (p: string) => p.length >= 8 },
  { id: "upper", label: tk("One capital letter (A–Z)"), test: (p: string) => /[A-Z]/.test(p) },
  { id: "number", label: tk("One number (0–9)"), test: (p: string) => /\d/.test(p) },
  { id: "symbol", label: tk("One symbol (like ! @ # ₹)"), test: (p: string) => /[^A-Za-z0-9\s]/.test(p) },
] as const;

/**
 * Passwords people pick most often (public breach lists), compared after lower-casing and
 * stripping digits/symbols at the ends, so "Password@123" and "India#2024" are caught too.
 */
const COMMON = new Set(
  (
    "password passw0rd pass qwerty qwertyuiop asdfgh asdfghjkl zxcvbnm abc abcd abcdef abcdefg letmein welcome " +
    "admin administrator login master monkey dragon sunshine princess football baseball cricket iloveyou " +
    "loveyou love lover shadow superman batman trustno1 starwars whatever freedom hello hellohello " +
    "india bharat hindustan jaihind krishna radhe radhakrishna jaishriram shriram sairam omsairam ganesh " +
    "hanuman jesus allah mahadev shiva harekrishna mother father family friends money rupees " +
    "dreampocket pocket expense secret changeme default test testing user guest google samsung apple " +
    "computer internet mobile phone nokia india123 qazwsx zaq1zaq1 1q2w3e4r 1qaz2wsx q1w2e3r4 aaaaaa " +
    "summer winter spring autumn january december monday sunday chennai mumbai delhi hyderabad bangalore " +
    "kolkata pune vizag vijayawada guntur telugu tamil kerala andhra telangana"
  ).split(" "),
);

function core(p: string) {
  return p.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
}

/** True when the password is a well-known one, a run of digits, or one repeated character. */
export function isCommonPassword(p: string): boolean {
  const trimmed = p.trim();
  if (!trimmed) return false;
  if (/^(.)\1+$/.test(trimmed)) return true;
  if (/^\d+$/.test(trimmed)) return true;
  if (/^(0123456789|1234567890|9876543210)/.test(trimmed)) return true;
  const c = core(trimmed);
  return c.length > 0 && COMMON.has(c);
}

/** True when the password is just the person's own name or email name with bits added. */
export function containsPersonalInfo(p: string, name: string, email: string): boolean {
  const c = core(p);
  if (c.length < 3) return false;
  const parts = [name.trim().toLowerCase(), email.split("@")[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? ""];
  return parts.some((part) => part.length >= 3 && (c === part || c.includes(part)));
}

export type PasswordCheck = {
  passed: Record<(typeof PASSWORD_STEPS)[number]["id"], boolean>;
  /** 0–4 steps done. */
  score: number;
  common: boolean;
  personal: boolean;
  ok: boolean;
};

export function checkPassword(p: string, name = "", email = ""): PasswordCheck {
  const passed = Object.fromEntries(PASSWORD_STEPS.map((s) => [s.id, s.test(p)])) as PasswordCheck["passed"];
  const score = Object.values(passed).filter(Boolean).length;
  const common = isCommonPassword(p);
  const personal = !common && containsPersonalInfo(p, name, email);
  return { passed, score, common, personal, ok: score === 4 && !common && !personal };
}
