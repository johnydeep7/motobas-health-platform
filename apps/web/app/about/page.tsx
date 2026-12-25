import type { Metadata } from 'next';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteStats } from '../_lib/site-stats';
import { getSiteTexts, textReader } from '../_lib/texts';
import AboutView from '../_components/AboutView';

// The numbers on this page are counted from the live directory, so the page is rebuilt when they could have changed
// rather than on every visit: an hour is enough, and the free instance is not asked for a count per page view.
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  const title = t('about.meta.title');
  const description = t('about.meta.description');
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl('/about') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url: absoluteUrl('/about') }),
  };
}

export default async function AboutPage() {
  const [stats, contact, texts] = await Promise.all([getSiteStats(), getSiteContact(), getSiteTexts()]);
  return <AboutView texts={texts} stats={stats} contact={contact} />;
}
