// The booking page answers the API's silent challenge: ask for one, then hash it with a counter until the digest
// starts with enough zero bits. It takes a fraction of a second, it happens while the patient is typing, and nothing
// is shown. If the browser cannot do it (no Web Crypto, an old phone, a failed request, the time budget runs out)
// the answer is empty and the booking is sent without it: the API then applies its tighter fallback limits instead of
// refusing a real patient.

export type ChallengeAnswer = Record<string, string>;

export const CHALLENGE_HEADER = 'x-motobas-challenge';
export const CHALLENGE_SOLUTION_HEADER = 'x-motobas-solution';

/** True when the digest starts with at least `bits` zero bits. Mirrors the API's check exactly. */
export function hasLeadingZeroBits(digest: Uint8Array, bits: number): boolean {
  const whole = bits >> 3;
  const rest = bits & 7;
  for (let i = 0; i < whole; i += 1) if (digest[i] !== 0) return false;
  if (rest !== 0 && (digest[whole] >> (8 - rest)) !== 0) return false;
  return true;
}

/**
 * Solves the challenge the API hands out. `budgetMs` caps the work so a slow phone never leaves the patient waiting:
 * past the budget the answer is empty and the booking still goes through.
 */
export async function answerBookingChallenge(base: string, budgetMs = 3000): Promise<ChallengeAnswer> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return {};
    const res = await fetch(`${base}/bookings/challenge`, { cache: 'no-store' });
    if (!res.ok) return {};
    const body = (await res.json()) as { token?: string; difficulty?: number };
    const token = body.token ?? '';
    const difficulty = body.difficulty ?? 0;
    if (!token || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 30) return {};
    const encoder = new TextEncoder();
    const deadline = Date.now() + budgetMs;
    for (let nonce = 0; ; nonce += 1) {
      const digest = new Uint8Array(await subtle.digest('SHA-256', encoder.encode(`${token}.${nonce}`)));
      if (hasLeadingZeroBits(digest, difficulty)) {
        return { [CHALLENGE_HEADER]: token, [CHALLENGE_SOLUTION_HEADER]: String(nonce) };
      }
      if ((nonce & 255) === 255 && Date.now() > deadline) return {};
    }
  } catch {
    return {};
  }
}
