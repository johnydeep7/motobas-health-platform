import type { MetadataRoute } from 'next';

/** Staff, admin and booking-management screens are not for search engines. */
export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/staff', '/provider', '/manage-booking', '/book'] }],
    ...(site ? { sitemap: `${site.replace(/\/$/, '')}/sitemap.xml` } : {}),
  };
}
