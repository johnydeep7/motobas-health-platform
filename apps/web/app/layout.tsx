import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './tokens.css';
import './globals.css';
import './theme.css';
import './components.css';
// The two phone navigations (the clinic's bottom tabs, the admin's sections screen). Its own file so the stylesheet the
// rest of the site shares is not edited for it; every rule in it is inside a phone-width ceiling.
import './mobile-nav.css';
import Announcements from './_components/Announcements';
import InstallPrompt from './_components/InstallPrompt';
import PublicAnalytics from './_components/PublicAnalytics';
import ErrorReporter from './_components/ErrorReporter';
import PwaRegister from './_components/PwaRegister';
import { SiteChromeProvider } from './_components/SiteChrome';
import { SHARE_IMAGE, SITE_NAME } from './_lib/seo';
import { siteUrl } from './_lib/site';
import { getSiteNav } from './_lib/site-nav';
import { getSiteContact } from './_lib/site-contact';
import { appearanceCss, getSiteAppearance } from './_lib/site-appearance';

/**
 * Cairo, self-hosted as four static weights instead of the Google CSS build.
 *
 * The CSS build Google serves gives every Arabic-Indic digit the same advance, so «١٠:٠٠» renders as «١ ٠ : ٠ ٠» with
 * the colon floating between wide gaps. These four files are instanced from Cairo's variable font and subset to Arabic
 * and Latin, the same four the app ships, so a time on the site and a time in the app are drawn the same way.
 *
 * Served as WOFF2, which is the same font in a smaller file: measured on the live site, the four weights arrived as
 * 140 KB of brotli-compressed TTF on every page, and the same four as WOFF2 are 100 KB.
 *
 * Not preloaded. Next preloads every file it is given, so the four weights (the largest thing on the page after the
 * JavaScript) were being pulled before the render-blocking stylesheet and the text that was waiting on it. With
 * `display: 'swap'` the text paints in the fallback at once and swaps when the font lands, and `adjustFontFallback`
 * keeps the box the same size, so nothing jumps.
 */
const cairo = localFont({
  src: [
    { path: './fonts/Cairo-Regular.woff2', weight: '400', style: 'normal' },
    { path: './fonts/Cairo-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: './fonts/Cairo-Bold.woff2', weight: '700', style: 'normal' },
    { path: './fonts/Cairo-ExtraBold.woff2', weight: '800', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  variable: '--font-cairo',
  fallback: ['Tahoma', 'Arial', 'sans-serif'],
});

// Every canonical link, share card and sitemap entry is resolved against metadataBase, so the site keeps
// pointing at its own address when it moves to a domain of its own: set NEXT_PUBLIC_SITE_URL.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'ميعاد', template: `%s | ${SITE_NAME}` },
  description: 'ابحث عن الأطباء والعيادات ومعامل التحاليل ومراكز الأشعة في مطوبس وقراها، واحجز ميعادك من غير حساب.',
  applicationName: SITE_NAME,
  referrer: 'no-referrer',
  robots: { index: true, follow: true },
  // Google Search Console ownership of https://motobas-web.onrender.com (URL-prefix property).
  verification: { google: 'sef0s_TXUUc5OkJBquDst-LWaqy1bNXgGsEjTWP8D4w' },
  // The share card is what most people see first in a WhatsApp or Facebook link, so it carries the brand line at a size
  // that still reads on a phone.
  openGraph: { type: 'website', locale: 'ar_EG', siteName: SITE_NAME, url: '/', images: [SHARE_IMAGE] },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
  // Installable to the home screen, which is how a patient gets an app icon with no store and no fee.
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = { themeColor: '#0f6b66' };

/**
 * The links the header carries and the ways to reach the owner are read once here, on the server, and handed to the
 * header through a provider: the same four links on every page, drawn in the first paint, and a change he saves in the
 * panel shows up on the next visit rather than after the page becomes interactive.
 */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [nav, contact, look] = await Promise.all([getSiteNav(), getSiteContact(), getSiteAppearance()]);
  return (
    <html lang="ar" dir="rtl" className={cairo.variable}>
      <body>
        {/* His colours, from «تحكم الموقع», as the variables every surface already reads. They come after the
          stylesheets, so they win, and nothing in the CSS has to know they changed. */}
        <style id="site-appearance" dangerouslySetInnerHTML={{ __html: appearanceCss(look) }} />
        {/* All three render nothing until the page is interactive: an announcement, an install offer or a service worker
          must never delay or block the first paint. */}
        <Announcements />
        <SiteChromeProvider nav={nav} channels={contact.channels} logoUrl={look.logoUrl}>
          {children}
        </SiteChromeProvider>
        <InstallPrompt />
        <PublicAnalytics />
        <ErrorReporter />
        <PwaRegister />
      </body>
    </html>
  );
}
