import type { Metadata } from 'next';
import TrustView from '../_components/TrustView';
import { getSiteTexts, textReader } from '../_lib/texts';

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  return { title: t('trust.meta.title') };
}

export default async function TrustPage() {
  return <TrustView texts={await getSiteTexts()} />;
}
