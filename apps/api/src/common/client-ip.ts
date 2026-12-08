import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * The address a rate limit is counted against.
 *
 * Two paths reach the API. The web app is a proxy: its middleware forwards the visitor address it read from the
 * platform's load balancer, signed with INTERNAL_PROXY_SECRET, so that address can be trusted even though the API
 * itself only ever sees the proxy. Everything else (the patient app, curl, a script) talks to the API directly and
 * sends whatever it likes in X-Forwarded-For; there the best available address is what the platform reports, which is
 * why the booking limits in booking-abuse.guard.ts do not rely on an address alone.
 */
export function clientIp(req: { get?: (name: string) => string | undefined; ip?: string; socket?: { remoteAddress?: string } }): string {
  const proxySecret = process.env.INTERNAL_PROXY_SECRET ?? '';
  const supplied = req.get?.('x-motobas-proxy-secret');
  const forwarded = req.get?.('x-motobas-client-ip');
  if (proxySecret.length >= 16 && supplied && forwarded && timingSafeEqual(digest(supplied), digest(proxySecret))) {
    return String(forwarded).slice(0, 64);
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}
