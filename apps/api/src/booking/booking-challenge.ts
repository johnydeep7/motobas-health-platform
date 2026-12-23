import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * A silent booking challenge.
 *
 * The booking page asks for a challenge, hashes it with a counter until the digest has enough leading zero bits, and
 * sends the answer back with the booking. Nothing is shown to the patient: the work is a fraction of a second and it
 * happens while they are typing their name and phone number.
 *
 * The challenge is signed and short lived, so the API needs no table and no extra service to trust it, and it is
 * single use, so one answer cannot be replayed for a second booking. This is the whole reason it costs nothing: the
 * proof is checked with one HMAC and one SHA-256.
 *
 * It is a speed bump, not a wall. A script can solve the same puzzle; what it cannot do is solve it for free, in a
 * tight loop, and hide behind the same address (see booking-abuse.guard.ts for the ceilings that go with it).
 */

/** How long a page has to answer the challenge it was handed. */
export const CHALLENGE_TTL_MS = 120_000;
/** Leading zero bits a solution needs: 16 is about 65k hashes, a fraction of a second in a phone browser. */
export const CHALLENGE_DIFFICULTY = 16;
export const CHALLENGE_HEADER = 'x-motobas-challenge';
export const CHALLENGE_SOLUTION_HEADER = 'x-motobas-solution';

/**
 * Derived from the secret the deployment already has, with a distinct label, so the challenge key never equals the
 * OTP key and no new environment variable or account is needed.
 */
const challengeKey = () => {
  const base = process.env.CHALLENGE_SECRET ?? process.env.OTP_SECRET;
  if (!base) {
    if (process.env.NODE_ENV === 'production') throw new Error('OTP_SECRET or CHALLENGE_SECRET is required in production');
    return createHmac('sha256', 'dev-only-challenge-secret').update('motobas:booking-challenge:v1').digest();
  }
  return createHmac('sha256', base).update('motobas:booking-challenge:v1').digest();
};

const sign = (payload: string) => createHmac('sha256', challengeKey()).update(payload).digest('base64url').slice(0, 22);

/** True when the digest starts with at least `bits` zero bits. */
export function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  const whole = bits >> 3;
  const rest = bits & 7;
  for (let i = 0; i < whole; i += 1) if (digest[i] !== 0) return false;
  if (rest !== 0 && digest[whole] >> (8 - rest) !== 0) return false;
  return true;
}

export interface IssuedChallenge {
  token: string;
  difficulty: number;
  expiresInMs: number;
}

export function issueChallenge(now = Date.now(), difficulty = CHALLENGE_DIFFICULTY): IssuedChallenge {
  const payload = `v1.${now + CHALLENGE_TTL_MS}.${difficulty}.${randomBytes(9).toString('base64url')}`;
  return { token: `${payload}.${sign(payload)}`, difficulty, expiresInMs: CHALLENGE_TTL_MS };
}

export type ChallengeFailure = 'missing' | 'malformed' | 'expired' | 'signature' | 'unsolved';
export type ChallengeCheck = { ok: true; id: string; expiresAt: number } | { ok: false; reason: ChallengeFailure };

/** Checks the signature, the expiry and the work. Single use is the caller's job (it needs the shared counter). */
export function verifyChallenge(token?: string, solution?: string, now = Date.now()): ChallengeCheck {
  if (!token || !solution) return { ok: false, reason: 'missing' };
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== 'v1') return { ok: false, reason: 'malformed' };
  const [, exp, difficultyText, id, signature] = parts;
  const expected = sign(`v1.${exp}.${difficultyText}.${id}`);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return { ok: false, reason: 'signature' };
  const expiresAt = Number(exp);
  const difficulty = Number(difficultyText);
  if (!Number.isSafeInteger(expiresAt) || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 30)
    return { ok: false, reason: 'malformed' };
  if (expiresAt < now) return { ok: false, reason: 'expired' };
  if (!/^\d{1,10}$/.test(solution)) return { ok: false, reason: 'unsolved' };
  const digest = createHash('sha256').update(`${token}.${solution}`).digest();
  if (!hasLeadingZeroBits(digest, difficulty)) return { ok: false, reason: 'unsolved' };
  return { ok: true, id, expiresAt };
}
