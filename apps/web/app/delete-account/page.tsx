import type { Metadata } from 'next';
import DeleteAccountView from '../_components/DeleteAccountView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  return {
    title: t('delete.meta.title'),
    description: t('delete.meta.description'),
    alternates: { canonical: absoluteUrl('/delete-account') },
    robots: { index: true, follow: true },
  };
}

export default async function DeleteAccountPage() {
  const [texts, contact] = await Promise.all([getSiteTexts(), getSiteContact()]);
  return <DeleteAccountView texts={texts} contact={contact} />;
}
