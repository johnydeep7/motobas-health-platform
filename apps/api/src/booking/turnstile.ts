/**
 * Cloudflare Turnstile: the second opinion on a public booking, and never the gate.
 *
 * The booking page renders the widget and sends the token it earns with the booking. This module asks Cloudflare
 * whether that token is genuine. A genuine token raises the caller's ceiling (see booking-abuse.guard.ts); anything
 * else leaves the booking exactly where it was, on the challenge's own tiers and limits.
 *
 * The rule that shapes every branch here: a patient is never refused a booking because of this layer. So no token,
 * a widget that never loaded, a slow phone, a Cloudflare outage, a timeout, or a token that arrives already used all
 * end the same way, with the booking allowed and the caller judged on everything else the platform already checks.
 * Turnstile only ever adds evidence; it never takes the decision.
 *
 * Cloudflare does not need the domain: the widget is one script on the page and the check is one server-to-server
 * call, so this works while the site stays on its own hostname.
 */

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** A token is a few hundred characters; anything longer is not a token and is cut before it leaves the server. */
const TOKEN_MAX_LENGTH = 2048;

export type TurnstileVerdict =
  /** No key configured, or the page sent no token: nothing to judge. */
  | 'absent'
  /** Cloudflare said the token is genuine. */
  | 'passed'
  /** Cloudflare answered and said no (forged, expired, replayed, wrong site). */
  | 'failed'
  /** Cloudflare could not be asked (network, timeout, 5xx). */
  | 'unavailable';

/** True when a secret is configured, so the guard knows whether the widget is part of this deployment at all. */
export const turnstileConfigured = () => Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());

/**
 * Checks one token. Never throws and never waits longer than `timeoutMs`, because this runs inside a booking request.
 */
export async function checkTurnstile(token: string | undefined, remoteIp?: string, timeoutMs = 2500): Promise<TurnstileVerdict> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return 'absent';
  const response = String(token ?? '').trim();
  if (!response) return 'absent';
  const form = new URLSearchParams({ secret, response: response.slice(0, TOKEN_MAX_LENGTH) });
  if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp.slice(0, 64));
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return 'unavailable';
    const body = (await res.json()) as { success?: boolean };
    return body?.success === true ? 'passed' : 'failed';
  } catch {
    return 'unavailable';
  }
}
