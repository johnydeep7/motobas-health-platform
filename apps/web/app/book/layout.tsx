import type { Metadata } from 'next';

/** Booking form: not for search engines. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
