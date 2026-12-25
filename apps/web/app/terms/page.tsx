import type { Metadata } from 'next';
import TermsView from '../_components/TermsView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  return {
    title: t('terms.meta.title'),
    description: t('terms.meta.description'),
    alternates: { canonical: absoluteUrl('/terms') },
    robots: { index: true, follow: true },
  };
}

export default async function TermsPage() {
  const [texts, contact] = await Promise.all([getSiteTexts(), getSiteContact()]);
  return <TermsView texts={texts} contact={contact} />;
}
