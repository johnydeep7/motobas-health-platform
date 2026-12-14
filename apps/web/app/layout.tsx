import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './tokens.css';
import './globals.css';
import './theme.css';
import './components.css';
import Announcements from './_components/Announcements';
import InstallPrompt from './_components/InstallPrompt';
import PublicAnalytics from './_components/PublicAnalytics';
import ErrorReporter from './_components/ErrorReporter';
import PwaRegister from './_components/PwaRegister';
import { SITE_NAME } from './_lib/seo';
import { BRAND_LINE } from './_components/BrandLockup';
import { siteUrl } from './_lib/site';

/**
 * Cairo, self-hosted as four static weights instead of the Google CSS build.
 *
 * The CSS build Google serves gives every Arabic-Indic digit the same advance, so «١٠:٠٠» renders as «١ ٠ : ٠ ٠» with
 * the colon floating between wide gaps. These four files are instanced from Cairo's variable font and subset to Arabic
 * and Latin, the same four the app ships, so a time on the site and a time in the app are drawn the same way.
 */
const cairo = localFont({
  src: [
    { path: './fonts/Cairo-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/Cairo-SemiBold.ttf', weight: '600', style: 'normal' },
    { path: './fonts/Cairo-Bold.ttf', weight: '700', style: 'normal' },
    { path: './fonts/Cairo-ExtraBold.ttf', weight: '800', style: 'normal' },
  ],
  display: 'swap',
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
  openGraph: { type: 'website', locale: 'ar_EG', siteName: SITE_NAME, url: '/', images: [{ url: '/og.png', width: 1200, height: 630, alt: `${SITE_NAME} - ${BRAND_LINE}` }] },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
  // Installable to the home screen, which is how a patient gets an app icon with no store and no fee.
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
  icons: { icon: [{ url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#0f6b66' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl" className={cairo.variable}>
    <body>
      {/* All three render nothing until the page is interactive: an announcement, an install offer or a service worker
          must never delay or block the first paint. */}
      <Announcements />
      {children}
      <InstallPrompt />
      <PublicAnalytics />
      <ErrorReporter />
      <PwaRegister />
    </body>
  </html>;
}
