import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { clientIp } from '../common/client-ip';
import { getRateStore } from '../common/rate-limit';
import { CHALLENGE_HEADER, CHALLENGE_SOLUTION_HEADER, verifyChallenge } from './booking-challenge';
import { checkTurnstile } from './turnstile';

/**
 * Who is booking, and how much they may book.
 *
 * Every public booking is one of four kinds:
 *   TURNSTILE — the page's Turnstile widget earned a token Cloudflare confirmed (see turnstile.ts). Widest ceiling.
 *   VERIFIED  — the page answered the silent challenge (see booking-challenge.ts). Generous ceiling.
 *   APP       — a request shaped like the patient app, which cannot answer a challenge until it ships support.
 *   PLAIN     — anything else: a browser that could not answer, or a script. Tight ceiling.
 *
 * Turnstile can only raise a caller's tier, never lower it and never refuse a booking: a patient whose widget did
 * not load books on the challenge's own limits, exactly as before it existed.
 *
 * The point of the split is that a real patient never has to do anything and never sees an error because of it: a
 * browser that cannot run the challenge falls back to PLAIN and still books, just within tighter limits.
 *
 * An address is not the only fence, because a caller that reaches the API directly can claim any address it likes.
 * The last fence in this file counts created bookings per service per hour, which no amount of address or phone
 * rotation gets around, and it only counts bookings that were actually created, so it can never be used to lock real
 * patients out of a clinic.
 */

export type BookingTier = 'TURNSTILE' | 'VERIFIED' | 'APP' | 'PLAIN';

/** Booking attempts per address, by how well the caller proved itself. */
export const BOOKING_TIER_LIMITS: Record<BookingTier, { limit: number; windowMs: number }> = {
  TURNSTILE: { limit: 40, windowMs: 15 * 60_000 },
  VERIFIED: { limit: 30, windowMs: 15 * 60_000 },
  APP: { limit: 15, windowMs: 15 * 60_000 },
  PLAIN: { limit: 8, windowMs: 15 * 60_000 },
};

/** Created bookings per branch service per hour, whatever address or phone they came from. Staff bookings do not count. */
export const bookingsPerServicePerHour = () => {
  const configured = Number(process.env.BOOKINGS_PER_SERVICE_PER_HOUR ?? 30);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 30;
};
export const SERVICE_HOUR_WINDOW_MS = 60 * 60_000;
export const serviceHourKey = (branchServiceId: string) => `booking-service-hour:${branchServiceId}`;

/**
 * How a request says it is the app: the header the app already sends at login (`X-Client-Type: mobile`), the header
 * it will send once it adopts the challenge (`X-Motobas-Client`), or the User-Agent its HTTP stack sends today
 * (React Native on Android goes through okhttp). See docs/MOBILE-CLIENT.md.
 */
const APP_USER_AGENT = /okhttp|exponent|expo|reactnative|react-native|motobas-android/i;

export function isAppRequest(headers: Record<string, unknown>): boolean {
  const type = String(headers['x-client-type'] ?? '')
    .trim()
    .toLowerCase();
  if (type === 'mobile' || type === 'app' || type === 'android' || type === 'ios') return true;
  const client = String(headers['x-motobas-client'] ?? '')
    .trim()
    .toLowerCase();
  if (client.startsWith('app') || client.startsWith('mobile')) return true;
  return APP_USER_AGENT.test(String(headers['user-agent'] ?? ''));
}

/** Tests raise every ceiling through this, the same knob the rest of the API uses. */
const multiplier = () => Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1) || 1);

const refusal = (retryAfterSeconds: number, messageAr: string) =>
  new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Too many booking attempts; try again shortly',
      messageAr,
      retryAfterSeconds,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

@Injectable()
export class BookingAbuseGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const store = getRateStore((message) => console.warn(message));

    let tier: BookingTier;
    const check = verifyChallenge(req.get(CHALLENGE_HEADER), req.get(CHALLENGE_SOLUTION_HEADER));
    if (check.ok) {
      // Single use: the first request to present an answer claims it, a replay falls back to the plain ceiling.
      const { count } = await store.hit(`booking-challenge:${check.id}`, Math.max(1_000, check.expiresAt - Date.now()));
      tier = count === 1 ? 'VERIFIED' : 'PLAIN';
    } else {
      tier = isAppRequest(req.headers) ? 'APP' : 'PLAIN';
    }
    // The second opinion, and only ever an upgrade: a confirmed token earns the widest ceiling, and a missing,
    // forged, expired or unverifiable one leaves the caller on the tier the challenge already decided. A booking is
    // never refused because of this layer, so every branch below keeps the booking possible.
    const turnstile = await checkTurnstile(
      String((req.body as { turnstileToken?: string } | undefined)?.turnstileToken ?? ''),
      clientIp(req),
    );
    if (turnstile === 'passed') tier = 'TURNSTILE';
    else if (turnstile === 'failed') {
      // A token Cloudflare rejects is the one thing here that is evidence of a bot rather than of a slow phone:
      // count it, so the address shows up in the counters, and carry on with the booking on the tier it had.
      await store.hit(`booking-turnstile-refused:${clientIp(req)}`, 15 * 60_000);
    }
    req.bookingTier = tier;

    const policy = BOOKING_TIER_LIMITS[tier];
    const { count, resetInMs } = await store.hit(`booking-attempt:${tier}:${clientIp(req)}`, policy.windowMs);
    if (count > policy.limit * multiplier()) {
      const retryAfterSeconds = Math.max(1, Math.ceil(resetInMs / 1000));
      res.setHeader?.('Retry-After', String(retryAfterSeconds));
      const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
      throw refusal(retryAfterSeconds, `محاولات حجز كتير من نفس الجهاز. جرّب تاني بعد ${minutes} دقيقة.`);
    }

    const branchServiceId = String(req.body?.branchServiceId ?? '');
    if (branchServiceId) {
      const created = await store.peek(serviceHourKey(branchServiceId));
      if (created >= bookingsPerServicePerHour() * multiplier()) {
        res.setHeader?.('Retry-After', String(SERVICE_HOUR_WINDOW_MS / 1000));
        throw refusal(SERVICE_HOUR_WINDOW_MS / 1000, 'الخدمة دي استقبلت حجوزات كتير في وقت قصير. جرّب تاني بعد شوية أو كلم العيادة.');
      }
    }
    return true;
  }
}
