import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ClinicView from '../_components/ClinicView';
import { getClinic } from '../_lib/facility-data';
import { facilityJsonLd, facilityMetadata, jsonLdScript } from '../_lib/seo';
import { absoluteUrl } from '../_lib/site';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ id?: string }>;

/** The old share link (/clinic?id=…) keeps working; its canonical link is the clean /clinic/<id> page. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { id } = await searchParams;
  const clinic = id ? await getClinic(id) : null;
  if (!clinic) return { title: 'صفحة المكان', robots: { index: false, follow: true } };
  return facilityMetadata(clinic);
}

export default async function ClinicPage({ searchParams }: { searchParams: SearchParams }) {
  const { id } = await searchParams;
  const clinic = id ? await getClinic(id) : null;
  if (!clinic) notFound();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(facilityJsonLd(clinic)) }} />
      <ClinicView clinic={clinic} pageUrl={absoluteUrl(`/clinic/${clinic.id}`)} />
    </>
  );
}
