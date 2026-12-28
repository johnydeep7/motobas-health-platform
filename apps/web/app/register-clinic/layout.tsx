import type { Metadata } from 'next';
import { shareCard } from '../_lib/seo';
import { absoluteUrl } from '../_lib/site';

/**
 * The head of the clinic sign-up page.
 *
 * The page itself is a client component (it posts a form), so it cannot export metadata: without this file it inherited
 * the site's own title and description and carried no canonical link at all, which is how it and /trust ended up as the
 * only two pages in the sitemap sharing one description. The words here are the page's own.
 */
const TITLE = 'سجّل عيادتك أو صيدليتك على ميعاد';
const DESCRIPTION =
  'سجّل عيادتك أو صيدليتك أو معملك في دليل مطوبس الطبي: صفحة بعنوانك وتليفونك ومواعيدك، وطلبات حجز من المرضى، ومن غير عمولة على المريض.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/register-clinic') },
  robots: { index: true, follow: true },
  ...shareCard({ title: TITLE, description: DESCRIPTION, url: absoluteUrl('/register-clinic') }),
};

export default function RegisterClinicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
