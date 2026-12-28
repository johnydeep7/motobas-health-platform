import type { Metadata } from 'next';
import TrustView from '../_components/TrustView';
import { getSiteTexts, textReader } from '../_lib/texts';
import { shareCard } from '../_lib/seo';
import { absoluteUrl } from '../_lib/site';

/** The page's own title from «النصوص», and the description and canonical it never had: it shared the site's own
 * description with the sign-up page, so two of the 292 addresses in the sitemap read the same in a result. */
const DESCRIPTION =
  'إزاي ميعاد بيتأكد من بيانات العيادات والصيدليات والمعامل في مطوبس وقراها، وإيه اللي بيقوله للمريض قبل ما يحجز، ومين المسؤول عن كل معلومة على الموقع.';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  const title = t('trust.meta.title');
  return {
    title,
    description: DESCRIPTION,
    alternates: { canonical: absoluteUrl('/trust') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description: DESCRIPTION, url: absoluteUrl('/trust') }),
  };
}

export default async function TrustPage() {
  return <TrustView texts={await getSiteTexts()} />;
}
