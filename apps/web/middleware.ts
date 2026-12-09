import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// The API sits behind its own load balancer, so it would only ever see this web server's address.
// Pass the real visitor address along, signed with a shared secret, so rate limits count each visitor separately.
//
// Two proxies append one entry each to X-Forwarded-For before the request reaches this server: Cloudflare appends the
// address that connected to it (the visitor, or the last proxy before Cloudflare), and Render's load balancer appends
// the Cloudflare edge address it received the request from. So the visitor is the entry CLIENT_IP_HOPS from the end —
// two by default — while the last entry is the edge address every visitor behind that edge shares, and anything the
// visitor prepends to the header is ignored. apps/api/src/common/client-ip.ts applies the same rule to callers that
// reach the API directly; docs/OPERATIONS.md describes how to confirm the count against a deployment.
const proxyHops = () => {
  const configured = Number(process.env.CLIENT_IP_HOPS ?? 2);
  return Number.isFinite(configured) && configured >= 1 ? Math.floor(configured) : 2;
};

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete('x-motobas-client-ip');
  headers.delete('x-motobas-proxy-secret');
  const secret = process.env.INTERNAL_PROXY_SECRET;
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const hops = proxyHops();
  const ip = chain.length >= hops ? chain[chain.length - hops] : chain[chain.length - 1];
  if (secret && ip) { headers.set('x-motobas-client-ip', ip); headers.set('x-motobas-proxy-secret', secret); }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: '/api/v1/:path*' };
