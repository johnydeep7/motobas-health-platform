import type { MetadataRoute } from 'next';

/** Emitted only when NEXT_PUBLIC_SITE_URL is configured; a sitemap needs absolute URLs. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site) return [];
  const paths = ['/', '/search', '/trust', '/privacy', ...(process.env.PUBLIC_DIRECTORY_ENABLED === 'true' ? ['/directory'] : [])];
  return paths.map((p) => ({ url: new URL(p, site).toString(), changeFrequency: 'weekly' as const, priority: p === '/' ? 1 : 0.7 }));
}
