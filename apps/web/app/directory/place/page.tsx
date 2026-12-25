import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PlaceView from '../../_components/PlaceView';
import { getPlace, getPlaceBooking } from '../../_lib/facility-data';
import { jsonLdScript, placeJsonLd, placeMetadata } from '../../_lib/seo';
import { absoluteUrl } from '../../_lib/site';
import { getSiteTexts } from '../../_lib/texts';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ id?: string }>;

/** The old share link (/directory/place?id=…) keeps working; its canonical link is /directory/place/<id>. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { id } = await searchParams;
  const place = id ? await getPlace(id) : null;
  if (!place) return { title: 'تفاصيل المكان', robots: { index: false, follow: true } };
  return placeMetadata(place, await getPlaceBooking(place.id));
}

export default async function PlacePage({ searchParams }: { searchParams: SearchParams }) {
  const { id } = await searchParams;
  const place = id ? await getPlace(id) : null;
  if (!place) notFound();
  const booking = await getPlaceBooking(place.id);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(placeJsonLd(place, booking)) }} />
      <PlaceView listing={place} booking={booking} pageUrl={absoluteUrl(`/directory/place/${place.id}`)} texts={await getSiteTexts()} />
    </>
  );
}
