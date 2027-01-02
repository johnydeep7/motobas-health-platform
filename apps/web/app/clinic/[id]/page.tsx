import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ClinicView from '../../_components/ClinicView';
import { getClinic } from '../../_lib/facility-data';
import { facilityJsonLd, facilityMetadata, jsonLdScript } from '../../_lib/seo';
import { absoluteUrl } from '../../_lib/site';
import { getWhatsappTemplates } from '../../_lib/whatsapp';

export const dynamic = 'force-dynamic';

type Params = Promise<{ id: string }>;

/** One facility's page at its own address, fully rendered on the server for Google. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const clinic = await getClinic(id);
  if (!clinic) return { title: 'صفحة المكان', robots: { index: false, follow: true } };
  return facilityMetadata(clinic);
}

export default async function ClinicByIdPage({ params }: { params: Params }) {
  const { id } = await params;
  const clinic = await getClinic(id);
  if (!clinic) notFound();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(facilityJsonLd(clinic)) }} />
      <ClinicView clinic={clinic} pageUrl={absoluteUrl(`/clinic/${clinic.id}`)} whatsapp={await getWhatsappTemplates()} />
    </>
  );
}
