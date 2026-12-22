import type { Metadata } from 'next';

/**
 * «ملفي» is one person's record: it is behind a login, and it must never be crawled, indexed or previewed in a search
 * result. The page carries the same rule in the robots file.
 */
export const metadata: Metadata = {
  title: 'ملفي',
  robots: { index: false, follow: false },
};

export default function MyRecordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
