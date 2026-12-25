import type { Metadata } from 'next';
import PrivacyView from '../_components/PrivacyView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  return {
    title: t('privacy.meta.title'),
    description: t('privacy.meta.description'),
    alternates: { canonical: absoluteUrl('/privacy') },
    robots: { index: true, follow: true },
  };
}

export default async function PrivacyPage() {
  const [texts, contact] = await Promise.all([getSiteTexts(), getSiteContact()]);
  return <PrivacyView texts={texts} contact={contact} />;
}
