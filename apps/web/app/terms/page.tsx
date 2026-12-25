import type { Metadata } from 'next';
import TermsView from '../_components/TermsView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';
import LegalHiddenNotice from '../_components/LegalHiddenNotice';
import { isLegalDocPublished } from '../_lib/legal-settings';

export async function generateMetadata(): Promise<Metadata> {
  const [texts, published] = await Promise.all([getSiteTexts(), isLegalDocPublished('terms')]);
  const t = textReader(texts);
  return {
    title: t('terms.meta.title'),
    description: t('terms.meta.description'),
    alternates: { canonical: absoluteUrl('/terms') },
    robots: published ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function TermsPage() {
  const [texts, contact, published] = await Promise.all([getSiteTexts(), getSiteContact(), isLegalDocPublished('terms')]);
  if (!published) return <LegalHiddenNotice texts={texts} textKey="terms.hidden" />;
  return <TermsView texts={texts} contact={contact} />;
}
