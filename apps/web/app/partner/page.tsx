import type { Metadata } from 'next';
import PartnerView from '../_components/PartnerView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  const title = t('partner.meta.title');
  const description = t('partner.meta.description');
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl('/partner') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url: absoluteUrl('/partner') }),
  };
}

export default async function PartnerPage() {
  const [contact, texts] = await Promise.all([getSiteContact(), getSiteTexts()]);
  return <PartnerView texts={texts} contact={contact} />;
}
