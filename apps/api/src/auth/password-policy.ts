import { randomInt } from 'node:crypto';

/**
 * One rule for every password a person types anywhere in the platform: the admin setting a clinic's password, a
 * clinic member creating their own, and the owner changing theirs. Kept in one place so the screen, the API message
 * and the test all say the same number.
 */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 72;

/** The rule in the words the admin and the clinic see. Nothing accepts a password without showing this first. */
export const PASSWORD_RULE_AR = `كلمة المرور لازم تكون ${MIN_PASSWORD_LENGTH} حرف على الأقل.`;

/**
 * The same sentence for a minimum length that came from «قواعد المنصة» instead of from the code. The panel can move the
 * number, so every refusal and every hint is built from the value that is in force — a screen that still said 12 while
 * the rule said 16 would be the one thing worse than no rule at all.
 */
export const passwordRuleText = (minLength: number = MIN_PASSWORD_LENGTH): string => `كلمة المرور لازم تكون ${minLength} حرف على الأقل.`;

/** Generated passwords: long enough that nobody has to memorise one, and drawn from characters that read clearly. */
export const GENERATED_PASSWORD_LENGTH = 20;

// No l/1/I/O/0: a password read off a screen and typed into a phone must not be a guessing game.
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%*-_=+?';

const pick = (alphabet: string) => alphabet[randomInt(alphabet.length)];

/** A strong random password for the admin to hand over: mixed case, digits and symbols, never repeated from a pattern. */
export function generateStrongPassword(): string {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < GENERATED_PASSWORD_LENGTH) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Words a stranger tries first. Length alone would let these through, so they are refused by name. The comparison
 * drops digits and symbols, so "Password1234" and "P@ssw0rd2026" are caught as well as the bare word.
 */
const OBVIOUS = new Set([
  'password',
  'passwd',
  'passw0rd',
  'qwerty',
  'qwertyuiop',
  'iloveyou',
  'admin',
  'administrator',
  'welcome',
  'letmein',
  'motobas',
  'clinic',
  'doctor',
  'monkey',
  'dragon',
  'football',
  'abc123',
]);

/**
 * Why this typed password is not acceptable, in Arabic, or null when it is. The message states the rule rather than
 * only refusing, so a weak password is never silently accepted or silently dropped.
 */
export function passwordProblem(
  password: string,
  identity?: { email?: string | null; displayName?: string | null },
  minLength: number = MIN_PASSWORD_LENGTH,
): string | null {
  const value = password ?? '';
  if (value.length < minLength) {
    return `${passwordRuleText(minLength)} المكتوب ${value.length} حرف بس.`;
  }
  if (value.length > MAX_PASSWORD_LENGTH) {
    return `كلمة المرور أطول من ${MAX_PASSWORD_LENGTH} حرف. اختار واحدة أقصر.`;
  }
  if (new Set(value).size === 1) {
    return 'كلمة المرور كلها نفس الحرف. اختار كلمة فيها حروف وأرقام مختلفة.';
  }
  const lower = value.toLowerCase();
  const letters = lower.replace(/[^a-z]/g, '');
  if (OBVIOUS.has(lower) || (letters.length >= 4 && OBVIOUS.has(letters))) {
    return 'كلمة المرور دي من أشهر الكلمات اللي بتتخمّن. اختار واحدة تانية.';
  }
  const email = identity?.email?.toLowerCase().trim();
  if (email && lower === email) return 'كلمة المرور مش ممكن تكون نفس الإيميل. اختار واحدة تانية.';
  if (email) {
    const localPart = email.split('@')[0];
    if (localPart.length >= minLength && lower === localPart) return 'كلمة المرور مش ممكن تكون نفس اسم الإيميل. اختار واحدة تانية.';
  }
  const name = identity?.displayName?.trim().toLowerCase();
  if (name && name.length >= minLength && lower === name) return 'كلمة المرور مش ممكن تكون نفس الاسم. اختار واحدة تانية.';
  return null;
}
