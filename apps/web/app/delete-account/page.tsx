import type { Metadata } from 'next';
import DeleteAccountView from '../_components/DeleteAccountView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';
import LegalHiddenNotice from '../_components/LegalHiddenNotice';
import { isLegalDocPublished } from '../_lib/legal-settings';

export async function generateMetadata(): Promise<Metadata> {
  const [texts, published] = await Promise.all([getSiteTexts(), isLegalDocPublished('deletion')]);
  const t = textReader(texts);
  return {
    title: t('delete.meta.title'),
    description: t('delete.meta.description'),
    alternates: { canonical: absoluteUrl('/delete-account') },
    robots: published ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function DeleteAccountPage() {
  const [texts, contact, published] = await Promise.all([getSiteTexts(), getSiteContact(), isLegalDocPublished('deletion')]);
  if (!published) return <LegalHiddenNotice texts={texts} textKey="delete.hidden" />;
  return <DeleteAccountView texts={texts} contact={contact} />;
}
