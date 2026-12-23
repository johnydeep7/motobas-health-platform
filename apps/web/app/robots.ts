import type { MetadataRoute } from 'next';
import { absoluteUrl, siteUrl } from './_lib/site';

/** Staff, admin, booking and API screens are not for search engines; every public page is open. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/staff', '/provider', '/manage-booking', '/my-record', '/book', '/api', '/healthz'],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
