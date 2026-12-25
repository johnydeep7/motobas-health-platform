import type { Metadata } from 'next';
import PrivacyView from '../_components/PrivacyView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';
import LegalHiddenNotice from '../_components/LegalHiddenNotice';
import { isLegalDocPublished } from '../_lib/legal-settings';

export async function generateMetadata(): Promise<Metadata> {
  const [texts, published] = await Promise.all([getSiteTexts(), isLegalDocPublished('privacy')]);
  const t = textReader(texts);
  return {
    title: t('privacy.meta.title'),
    description: t('privacy.meta.description'),
    alternates: { canonical: absoluteUrl('/privacy') },
    robots: published ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function PrivacyPage() {
  const [texts, contact, published] = await Promise.all([getSiteTexts(), getSiteContact(), isLegalDocPublished('privacy')]);
  if (!published) return <LegalHiddenNotice texts={texts} textKey="privacy.hidden" />;
  return <PrivacyView texts={texts} contact={contact} />;
}
