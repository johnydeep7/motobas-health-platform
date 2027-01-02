import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PlaceView from '../../../_components/PlaceView';
import SiteFooter from '../../../_components/SiteFooter';
import { getSiteContact } from '../../../_lib/site-contact';
import { getPlace, getPlaceBooking } from '../../../_lib/facility-data';
import { jsonLdScript, placeJsonLd, placeMetadata } from '../../../_lib/seo';
import { absoluteUrl } from '../../../_lib/site';
import { getSiteTexts } from '../../../_lib/texts';
import { getWhatsappTemplates } from '../../../_lib/whatsapp';

export const dynamic = 'force-dynamic';

type Params = Promise<{ id: string }>;

/** One directory place at its own address, rendered on the server so Google reads it without JavaScript. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const place = await getPlace(id);
  if (!place) return { title: 'تفاصيل المكان', robots: { index: false, follow: true } };
  return placeMetadata(place, await getPlaceBooking(place.id));
}

export default async function PlaceByIdPage({ params }: { params: Params }) {
  const { id } = await params;
  const place = await getPlace(id);
  if (!place) notFound();
  const booking = await getPlaceBooking(place.id);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(placeJsonLd(place, booking)) }} />
      <PlaceView
        listing={place}
        booking={booking}
        pageUrl={absoluteUrl(`/directory/place/${place.id}`)}
        texts={await getSiteTexts()}
        whatsapp={await getWhatsappTemplates()}
      />
      <SiteFooter contact={await getSiteContact()} />
    </>
  );
}
