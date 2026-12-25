import type { NextConfig } from 'next';

// The browser only talks to this site. /api/v1/* is forwarded to the API, so the login cookie
// is first-party (no cross-site cookie problems on iPhone/Safari) and no CORS is involved.
const apiInternal = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
// The release every error report from the browser names: the service plus the commit this build came from.
// It is inlined at build time because the browser cannot read the build's environment at run time.
const release = `motobas-web@${(process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? 'dev').slice(0, 7)}`;
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Compression happens at Cloudflare, in front of this server. Next's own compression middleware adds a close
  // listener to every response it touches - which is what fills the log with "11 close listeners added to
  // [ServerResponse]" - and holds a zlib stream and its buffers per response in a 512 MB container. Turning it off
  // leaves the bytes on the wire unchanged (verified: gzip still arrives, same order of size) and takes both the
  // listener and the buffers out of the site process.
  compress: false,
  env: { NEXT_PUBLIC_RELEASE: release },
  async headers() {
    // Three third parties, each named where it is used and nowhere else: Umami for cookieless visitor counts,
    // Cloudflare Turnstile for the booking form's bot check (one script, one iframe, one verify call), and Sentry for
    // error reports from the browser.
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://cloud.umami.is https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://cloud.umami.is https://gateway.umami.is https://api-gateway.umami.dev https://challenges.cloudflare.com https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://tiles.openfreemap.org",
      'frame-src https://www.openstreetmap.org https://challenges.cloudflare.com',
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "worker-src 'self' blob:",
    ].join('; ');
    return [
      {
        // The build's chunk file names do not change when their bytes do, so the default `immutable` year on them kept
        // serving yesterday's JavaScript to anyone who had the site open before a deploy - the page looked current and
        // the code behind it was old. Revalidation is cheap: the files carry an ETag and an unchanged one answers 304.
        source: '/_next/static/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${apiInternal}/api/v1/:path*` }];
  },
};
export default nextConfig;
