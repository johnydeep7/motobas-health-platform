import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// The API sits behind its own load balancer, so it would only ever see this web server's address.
// Pass the real visitor address along, signed with a shared secret, so rate limits count each visitor separately.
export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete('x-motobas-client-ip');
  headers.delete('x-motobas-proxy-secret');
  const secret = process.env.INTERNAL_PROXY_SECRET;
  // Render's load balancer appends the visitor address last; anything before it is client supplied.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean).pop();
  if (secret && ip) { headers.set('x-motobas-client-ip', ip); headers.set('x-motobas-proxy-secret', secret); }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: '/api/v1/:path*' };
