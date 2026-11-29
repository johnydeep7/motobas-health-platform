import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'دليل مطوبس الطبي',
  description: 'ابحث عن الأطباء والعيادات ومعامل التحاليل ومراكز الأشعة في مطوبس وقراها.',
  referrer: 'no-referrer',
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
