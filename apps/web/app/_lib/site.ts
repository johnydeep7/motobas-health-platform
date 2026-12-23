// The public address of this site. Every canonical link, sitemap entry and share link is built from here,
// so moving the site to its own domain is one environment variable: NEXT_PUBLIC_SITE_URL=https://example.com
// (SITE_URL is read too, for a deploy that only sets the server-side name).
const FALLBACK_SITE_URL = 'https://motobas-web.onrender.com';

/** The site's own address with no trailing slash, so `new URL(path, `${siteUrl()}/`)` always lands right. */
export function siteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL ?? '').trim();
  const base = raw === '' ? FALLBACK_SITE_URL : raw;
  return base.replace(/\/+$/, '');
}

/** An absolute link to a page on this site, e.g. absoluteUrl('/clinic/abc') → https://host/clinic/abc. */
export function absoluteUrl(path: string): string {
  return new URL(path.startsWith('/') ? path : `/${path}`, `${siteUrl()}/`).toString();
}

/**
 * An address the API returned relative to itself (a photo path such as "/directory/branches/…/photos/…"),
 * turned into a link a crawler can follow. The browser reaches those through the site's /api/v1 proxy.
 */
export function publicUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return absoluteUrl(pathOrUrl.startsWith('/api/') ? pathOrUrl : `/api/v1${pathOrUrl}`);
}

/**
 * The Android build a patient can install today: the app.apk asset of the repository's newest GitHub release, so the
 * link costs nothing, needs no store account and does not expire like an EAS artifact link does. It is the stable
 * `latest` address on purpose, so publishing a newer build is publishing a release whose asset is named app.apk and
 * every download from the site follows it with no code change. NEXT_PUBLIC_ANDROID_APK_URL overrides it.
 */
export const ANDROID_APK_URL =
  (process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? '').trim() ||
  'https://github.com/johnydeep7/motobas-health-platform/releases/latest/download/app.apk';
