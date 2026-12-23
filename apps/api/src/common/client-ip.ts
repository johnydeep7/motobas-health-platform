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
 * 2. Everything else (the patient app, curl, a script) talks to the API through the proxies in front of the public
 *    hostname, which append an entry each to X-Forwarded-For. Cloudflare appends the address that connected to it (the
 *    visitor, or the last proxy before Cloudflare); Render's fronting appends Cloudflare addresses after that — the
 *    live deployment showed the counters keyed on two different Cloudflare addresses per request, so the chain is
 *    longer and less stable than "one proxy, one entry".
 *
 * So instead of counting hops from the end (which is wrong the moment the number of proxies changes), the visitor is
 * the rightmost entry that is neither a Cloudflare edge address nor a private one. Scanning from the right is what
 * makes it safe: whatever a caller prepends sits to the left of the entry the proxies wrote for it, so it can never be
 * the one chosen.
 *
 * When the chain holds no public address at all (a caller inside the platform's own network, the web server, or the
 * test suite), the rightmost entry that is not an edge address is used. That entry is still one a proxy wrote, so a
 * prepended address cannot reset the limit there either. Only a chain of nothing but edge addresses leaves the
 * platform's own view (req.ip), which behind the proxies is itself the last entry they wrote.
 *
 * docs/OPERATIONS.md shows how to confirm this against a deployment: the counters table records the address each
 * limit is keyed on, so a Cloudflare range in there means the rule is wrong, and a visitor address means it is right.
 */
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
  return (toNumber(address) & mask) >>> 0 === (toNumber(network) & mask) >>> 0;
};

/** Cloudflare's published ranges (cloudflare.com/ips). Used to recognise an edge address, never to trust one. */
const CLOUDFLARE_V4 = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
];
const CLOUDFLARE_V6 = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const inV6Range = (address: string, cidr: string): boolean => {
  const [network, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const expand = (value: string): string => {
    const [head, tail] = value.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const fill = 8 - left.length - right.length;
    return [...left, ...(value.includes('::') ? new Array(fill).fill('0') : []), ...right].map((part) => part.padStart(4, '0')).join('');
  };
  const a = expand(address);
  const b = expand(network);
  if (a.length !== 32 || b.length !== 32) return false;
  const whole = Math.floor(bits / 4);
  return (
    a.slice(0, whole) === b.slice(0, whole) &&
    (bits % 4 === 0 || parseInt(a[whole], 16) >> (4 - (bits % 4)) === parseInt(b[whole], 16) >> (4 - (bits % 4)))
  );
};

export function isCloudflareEdge(address: string | undefined): boolean {
  if (!address) return false;
  if (IPV4.test(address)) return CLOUDFLARE_V4.some((cidr) => inV4Range(address, cidr));
  if (address.includes(':')) return CLOUDFLARE_V6.some((cidr) => inV6Range(address, cidr));
  return false;
}

const PRIVATE_V4 = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8'];

/** An address a limit should not be keyed on when something better exists (a host inside the platform's own network). */
export function isPrivateAddress(address: string | undefined): boolean {
  if (!address) return false;
  if (IPV4.test(address)) return PRIVATE_V4.some((cidr) => inV4Range(address, cidr));
  return address === '::1' || address.startsWith('fd') || address.startsWith('fe80');
}

let lastEdgeWarning = 0;
const warnEdgeAddress = (address: string) => {
  const now = Date.now();
  if (now - lastEdgeWarning < 10 * 60_000) return;
  lastEdgeWarning = now;
  console.warn(`rate limits are counting a Cloudflare edge address (${address}); the visitor address was not found in x-forwarded-for`);
};

/** The visitor address a request is counted against. See the block comment above for why it is this entry. */
export function clientIp(req: { get?: (name: string) => string | undefined; ip?: string; socket?: { remoteAddress?: string } }): string {
  const proxySecret = process.env.INTERNAL_PROXY_SECRET ?? '';
  const supplied = req.get?.('x-motobas-proxy-secret');
  const forwarded = req.get?.('x-motobas-client-ip');
  if (proxySecret.length >= 16 && supplied && forwarded && timingSafeEqual(digest(supplied), digest(proxySecret))) {
    return String(forwarded).slice(0, 64);
  }
  const chain = (req.get?.('x-forwarded-for') ?? '')
    .split(',')
    .map((entry) => normalizeAddress(entry))
    .filter((entry): entry is string => Boolean(entry));
  let nearestHop: string | undefined;
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const candidate = chain[i];
    if (isCloudflareEdge(candidate)) continue;
    if (!isPrivateAddress(candidate)) return candidate;
    // The rightmost entry a proxy wrote, kept in case the chain carries no public address at all. Not req.ip: behind
    // TRUST_PROXY that is the leftmost entry, which the caller controls.
    if (!nearestHop) nearestHop = candidate;
  }
  if (nearestHop) return nearestHop;
  const fallback = normalizeAddress(req.ip) ?? normalizeAddress(req.socket?.remoteAddress);
  if (fallback && isCloudflareEdge(fallback)) warnEdgeAddress(fallback);
  return fallback ?? req.ip ?? 'unknown';
}
