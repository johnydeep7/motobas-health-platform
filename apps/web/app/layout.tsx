import type { Metadata } from 'next';
import { Cairo } from 'next/font/google';
import './globals.css';
import './theme.css';
import PublicAnalytics from './_components/PublicAnalytics';

const cairo = Cairo({ subsets: ['arabic', 'latin'], weight: ['400', '600', '700', '800'], display: 'swap', variable: '--font-cairo' });

export const metadata: Metadata = {
  title: 'دليل مطوبس الطبي',
  description: 'ابحث عن الأطباء والعيادات ومعامل التحاليل ومراكز الأشعة في مطوبس وقراها.',
  referrer: 'no-referrer',
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl" className={cairo.variable}><body>{children}<PublicAnalytics /></body></html>;
}
