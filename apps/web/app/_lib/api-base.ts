// Browser calls go to the site's own origin (/api/v1) and Next forwards them to the API (see next.config.ts).
// That keeps the session cookie first-party, which iPhones and strict browsers require.
// Server-side rendering talks to the API directly through API_INTERNAL_URL.
export const apiBase: string = typeof window === 'undefined'
  ? `${process.env.API_INTERNAL_URL ?? 'http://localhost:4000'}/api/v1`
  : '/api/v1';
