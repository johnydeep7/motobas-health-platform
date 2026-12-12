import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// The API sits behind its own load balancer, so it would only ever see this web server's address.
// Pass the real visitor address along, signed with a shared secret, so rate limits count each visitor separately.
//
// The proxies in front of this server append an entry each to X-Forwarded-For: Cloudflare appends the address that
// connected to it (the visitor), and Render's fronting appends Cloudflare addresses after that. So the visitor is the
// rightmost entry that is not a Cloudflare edge address — scanning from the right means anything a visitor prepends to
// the header can never be chosen. apps/api/src/common/client-ip.ts applies the same rule to callers that reach the API
// directly; docs/OPERATIONS.md shows how to confirm it against a deployment.
//
// One case overrides that scan: a hop in front of this server that holds the shared secret may resolve the visitor
// itself and sign the answer. The legacy API hostname's forwarder is that hop during the single-service cutover
// (docs/SINGLE-SERVICE.md): it sees the visitor's real chain and this server only sees the forwarder, so without this
// every visitor of the installed app would be counted as the forwarder. Only a correct secret is trusted, and both
// headers are removed before the request goes upstream, so a visitor cannot set either of them.
const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];

const ipv4 = (value: string) => {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (!match) return undefined;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  if (parts.some((part) => part > 255)) return undefined;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
};

const isCloudflareEdge = (value: string) => {
  const address = ipv4(value);
  if (address === undefined) return value.includes(':') && /^2(400:cb00|606:4700|803:f800|405:b500|405:8100|a06:98c0)|^2c0f:f248/i.test(value);
  return CLOUDFLARE_V4.some((cidr) => {
    const [network, bits] = cidr.split('/');
    const mask = bits === '0' ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
    return ((address & mask) >>> 0) === ((ipv4(network) ?? 0) & mask) >>> 0;
  });
};

const isPrivate = (value: string) =>
  /^(10\.|127\.|169\.254\.|192\.168\.)/.test(value) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(value) ||
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(value) ||
  value === '::1' || /^(fd|fe80)/i.test(value);

/** Equal without telling the caller how much of the secret it got right (this runtime has no timingSafeEqual). */
const sameSecret = (given: string, expected: string) => {
  const left = new TextEncoder().encode(given);
  const right = new TextEncoder().encode(expected);
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left[i] ^ right[i];
  return difference === 0;
};

const visitorFromChain = (chain: string[]) => {
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    if (!isCloudflareEdge(chain[i]) && !isPrivate(chain[i])) return chain[i];
  }
  return undefined;
};

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  const claimedIp = headers.get('x-motobas-client-ip');
  const claimedSecret = headers.get('x-motobas-proxy-secret');
  headers.delete('x-motobas-client-ip');
  headers.delete('x-motobas-proxy-secret');
  const secret = process.env.INTERNAL_PROXY_SECRET;
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const signed = Boolean(secret && claimedIp && claimedSecret && sameSecret(claimedSecret, secret));
  const ip = signed ? claimedIp ?? undefined : visitorFromChain(chain);
  if (secret && ip) { headers.set('x-motobas-client-ip', ip); headers.set('x-motobas-proxy-secret', secret); }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: '/api/v1/:path*' };
