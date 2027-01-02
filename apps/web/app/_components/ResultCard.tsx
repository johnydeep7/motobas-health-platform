import TrackLink from './TrackLink';
import { phoneDisplay, phoneIsMobile, phoneTel, phoneWa, whatsappShareLink } from '../_lib/clinic';
import { absoluteUrl } from '../_lib/site';
import { openNowLabel } from '../_lib/kinds';
import { formatDistance } from '../_lib/distance';
import { PlaceName } from '../_lib/place-name';
import FavoriteButton from './FavoriteButton';

/** «١٠:٠٠ ص» in Cairo's clock: a card shows a time a patient can take, not a date they have to work out. */
const cardTime = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });

export type ResultCardPlace = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  /** The card's own fields. The API sends them only while the owner's switches are on. */
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  nextSlots?: { startsAt: string; serviceId?: string }[] | null;
};

/** A maps search built from the place name and village, so the visitor can get directions in one tap. */
export const mapsHref = (name: string, village: string) =>
  'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(`${name} ${village} مطوبس`);

/** The card's own words for WhatsApp: the name, the village, and the absolute page link, so the message works anywhere. */
export const shareHref = (id: string, name: string, village: string) =>
  whatsappShareLink(`${name} - ${village}\n${absoluteUrl(`/directory/place/${id}`)}`);

/**
 * One place in a directory list: the plain card the directory has always drawn. It keeps the hooks the in-browser
 * filters read (`data-dir-card`, `data-dir-id`, `data-search`), so the same card works on every page that lists places.
 */
export default function ResultCard({
  place: l,
  kindLabel,
  search,
  distanceMeters,
}: {
  place: ResultCardPlace;
  kindLabel: string;
  search: string;
  distanceMeters?: number | null;
}) {
  const open = openNowLabel(l.openNow);
  return (
    <article
      className="result-card"
      data-dir-card
      data-dir-id={l.id}
      data-kind={l.kind}
      data-specialty={l.specialtyAr}
      data-village={l.villageNameAr}
      data-search={search}
    >
      <div>
        <span className="result-type">{kindLabel}</span>
        {open && (
          <span className={`open-now ${open.tone}`} data-open-now={l.openNow}>
            {open.text}
          </span>
        )}
        {l.verification !== 'VERIFIED' && <span className="badge-unverified">قيد التوثيق</span>}
        {typeof distanceMeters === 'number' && (
          <span className="open-now" data-distance>
            {formatDistance(distanceMeters)}
          </span>
        )}
        <h2>
          <a href={`/directory/place/${l.id}`} style={{ color: 'inherit' }}>
            <PlaceName name={l.nameAr} />
          </a>
        </h2>
        <p>
          {l.villageNameAr}
          {l.addressText ? ` · ${l.addressText}` : ''}
        </p>
        {l.verification !== 'VERIFIED' && <p className="note">بيانات من مصدر عام، اتصل وأكد قبل ما تروح.</p>}
        {/* Three real times, straight into the booking page: the patient books from the card, not from a second page. */}
        {(l.nextSlots?.length ?? 0) > 0 && (
          <div className="card-slots">
            {l.nextSlots!.slice(0, 3).map((slot) => (
              <a
                key={slot.startsAt}
                className="card-slot"
                href={`/book?service=${slot.serviceId ?? l.bookingServiceId ?? l.id}&mode=DIRECT`}
              >
                {cardTime.format(new Date(slot.startsAt))}
              </a>
            ))}
          </div>
        )}
      </div>
      <div className="result-meta">
        <span>
          {l.phone ? (
            <>
              تليفون: <span dir="ltr">{phoneDisplay(l.phone)}</span>
            </>
          ) : (
            'لا يوجد رقم هاتف منشور'
          )}
        </span>
        <span className="result-links">
          {l.phone && (
            <TrackLink href={phoneTel(l.phone)} event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id }}>
              اتصال
            </TrackLink>
          )}
          {l.phone && phoneIsMobile(l.phone) && (
            <TrackLink
              href={phoneWa(l.phone)}
              event={{ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id }}
              rel="nofollow noopener"
              target="_blank"
            >
              واتساب
            </TrackLink>
          )}
          <a href={`/directory/place/${l.id}`}>التفاصيل</a>
          <a href={mapsHref(l.nameAr, l.villageNameAr)} rel="nofollow noopener" target="_blank">
            الخريطة
          </a>
          <a href={shareHref(l.id, l.nameAr, l.villageNameAr)} rel="nofollow noopener" target="_blank">
            شارك
          </a>
          <FavoriteButton
            place={{ id: l.id, nameAr: l.nameAr, kind: l.kind, specialtyAr: l.specialtyAr, villageNameAr: l.villageNameAr }}
          />
        </span>
      </div>
    </article>
  );
}
