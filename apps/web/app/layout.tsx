import type { Metadata, Viewport } from 'next';
import { Cairo } from 'next/font/google';
import './globals.css';
import './theme.css';
import Announcements from './_components/Announcements';
import InstallPrompt from './_components/InstallPrompt';
import PublicAnalytics from './_components/PublicAnalytics';
import PwaRegister from './_components/PwaRegister';
import { SITE_NAME } from './_lib/seo';
import { siteUrl } from './_lib/site';

const cairo = Cairo({ subsets: ['arabic', 'latin'], weight: ['400', '600', '700', '800'], display: 'swap', variable: '--font-cairo' });

// Every canonical link, share card and sitemap entry is resolved against metadataBase, so the site keeps
// pointing at its own address when it moves to a domain of its own: set NEXT_PUBLIC_SITE_URL.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'دليل مطوبس الطبي', template: `%s | ${SITE_NAME}` },
  description: 'ابحث عن الأطباء والعيادات ومعامل التحاليل ومراكز الأشعة في مطوبس وقراها، واحجز ميعادك من غير حساب.',
  applicationName: SITE_NAME,
  referrer: 'no-referrer',
  robots: { index: true, follow: true },
  // Google Search Console ownership of https://motobas-web.onrender.com (URL-prefix property).
  verification: { google: 'sef0s_TXUUc5OkJBquDst-LWaqy1bNXgGsEjTWP8D4w' },
  openGraph: { type: 'website', locale: 'ar_EG', siteName: SITE_NAME, url: '/' },
  // Installable to the home screen, which is how a patient gets an app icon with no store and no fee.
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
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
      <PwaRegister />
    </body>
  </html>;
}
