import type { Metadata } from 'next';
import ContactView from '../_components/ContactView';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteTexts, textReader } from '../_lib/texts';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  const title = t('contact.meta.title');
  const description = t('contact.meta.description');
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl('/contact') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url: absoluteUrl('/contact') }),
  };
}

export default async function ContactPage() {
  const [texts, contact] = await Promise.all([getSiteTexts(), getSiteContact()]);
  return <ContactView texts={texts} contact={contact} />;
}
