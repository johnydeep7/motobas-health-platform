import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * The address a rate limit is counted against.
 *
 * Two paths reach the API.
 *
 * 1. The web app is a proxy: its middleware reads the visitor address out of the same header chain described below,
 *    keeps it, and signs it with INTERNAL_PROXY_SECRET, so that address is trusted even though the API only ever sees
 *    the web server.
 * 2. Everything else (the patient app, curl, a script) talks to the API through the two proxies that sit in front of
 *    the public hostname, and both of them append one entry to X-Forwarded-For:
 *      - Cloudflare appends the address that connected to it, which is the visitor (or the last proxy before it) —
 *        developers.cloudflare.com/fundamentals/reference/http-request-headers: with no incoming header Cloudflare
 *        sends the visitor address alone; with one, it appends the connecting address to the end.
 *      - Render's load balancer appends the Cloudflare edge address it received the request from
 *        (feedback.render.com/features/p/send-the-correct-x-forwarded-for: Render appends, and a client cannot reset
 *        the header).
 *    So the visitor is the entry CLIENT_IP_HOPS from the end — two by default — and every entry a caller prepends is
 *    ignored. Reading the last entry instead (what this did before) keys the limit on a Cloudflare edge address, which
 *    every visitor behind that edge shares; reading the first entry lets a caller choose its own bucket.
 *
 * The hop count is the one piece of infrastructure knowledge here, so it is configurable (CLIENT_IP_HOPS) and it is
 * checked: if the address it lands on is itself inside Cloudflare's published ranges, the limit is being counted on an
 * edge address and a warning says so, instead of the mistake passing silently. docs/OPERATIONS.md describes how to
 * confirm the count against a running deployment (the counters table shows the address each limit is keyed on).
 */
export const DEFAULT_CLIENT_IP_HOPS = 2;

export function clientIpHops(): number {
  const configured = Number(process.env.CLIENT_IP_HOPS ?? DEFAULT_CLIENT_IP_HOPS);
  return Number.isFinite(configured) && configured >= 1 ? Math.floor(configured) : DEFAULT_CLIENT_IP_HOPS;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6 = /^[0-9a-f:.]{2,45}$/i;

/** A bare address, or undefined for anything that is not one (a port suffix, "unknown", an empty entry). */
export function normalizeAddress(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let candidate = value.trim();
  if (candidate.startsWith('[')) {
    const end = candidate.indexOf(']');
    if (end < 0) return undefined;
    candidate = candidate.slice(1, end);
  } else if (IPV4.test(candidate.slice(0, candidate.lastIndexOf(':'))) && candidate.includes(':')) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':')); // 203.0.113.9:51234
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) candidate = candidate.slice(7);
  const v4 = IPV4.exec(candidate);
  if (v4) {
    for (let i = 1; i <= 4; i += 1) if (Number(v4[i]) > 255) return undefined;
    return candidate;
  }
  if (candidate.includes(':') && IPV6.test(candidate)) return candidate.toLowerCase();
  return undefined;
}

const toNumber = (address: string): number => {
  const parts = address.split('.').map(Number);
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
};

const inV4Range = (address: string, cidr: string): boolean => {
  const [network, bits] = cidr.split('/');
  const mask = bits === '0' ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
  return ((toNumber(address) & mask) >>> 0) === ((toNumber(network) & mask) >>> 0);
};

/** Cloudflare's published IPv4 ranges. Used only to notice that a limit is counting an edge address, never to trust one. */
const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];

export function isCloudflareEdge(address: string | undefined): boolean {
  if (!address || !IPV4.test(address)) return false;
  return CLOUDFLARE_V4.some((cidr) => inV4Range(address, cidr));
}

let lastHopWarning = 0;
const warnMisconfiguredHops = (address: string, hops: number) => {
  const now = Date.now();
  if (now - lastHopWarning < 10 * 60_000) return;
  lastHopWarning = now;
  console.warn(`rate limits are counting a Cloudflare edge address (${address}); check CLIENT_IP_HOPS (currently ${hops})`);
};

/** The visitor address a request is counted against. See the block comment above for why it is this entry. */
export function clientIp(req: { get?: (name: string) => string | undefined; ip?: string; socket?: { remoteAddress?: string } }): string {
  const proxySecret = process.env.INTERNAL_PROXY_SECRET ?? '';
  const supplied = req.get?.('x-motobas-proxy-secret');
  const forwarded = req.get?.('x-motobas-client-ip');
  if (proxySecret.length >= 16 && supplied && forwarded && timingSafeEqual(digest(supplied), digest(proxySecret))) {
    return String(forwarded).slice(0, 64);
  }
  const chain = (req.get?.('x-forwarded-for') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  const hops = clientIpHops();
  // Only read the entry the trusted proxies wrote. A shorter chain means this process is not behind them (a local run,
  // a test), so fall back to what the platform reports rather than to a caller-supplied entry.
  const chosen = chain.length >= hops ? normalizeAddress(chain[chain.length - hops]) : undefined;
  if (chosen) {
    if (isCloudflareEdge(chosen)) warnMisconfiguredHops(chosen, hops);
    return chosen;
  }
  return normalizeAddress(req.ip) ?? normalizeAddress(req.socket?.remoteAddress) ?? req.ip ?? 'unknown';
}
