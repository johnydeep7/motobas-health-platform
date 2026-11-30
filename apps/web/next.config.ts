import type { NextConfig } from 'next';

// The browser only talks to this site. /api/v1/* is forwarded to the API, so the login cookie
// is first-party (no cross-site cookie problems on iPhone/Safari) and no CORS is involved.
const apiInternal = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() { return [{ source: '/api/v1/:path*', destination: `${apiInternal}/api/v1/:path*` }]; },
};
export default nextConfig;
