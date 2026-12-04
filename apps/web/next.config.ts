import type { NextConfig } from 'next';

// The browser only talks to this site. /api/v1/* is forwarded to the API, so the login cookie
// is first-party (no cross-site cookie problems on iPhone/Safari) and no CORS is involved.
const apiInternal = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const csp = ["default-src 'self'", "script-src 'self' 'unsafe-inline' https://cloud.umami.is", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https:", "font-src 'self' data:", "connect-src 'self' https://cloud.umami.is https://gateway.umami.is https://api-gateway.umami.dev", "frame-src https://www.openstreetmap.org", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
    return [{ source: '/:path*', headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }];
  },
  async rewrites() { return [{ source: '/api/v1/:path*', destination: `${apiInternal}/api/v1/:path*` }]; },
};
export default nextConfig;
