'use client';

import { PAID_LABEL_FEATURED, PAID_REASON_FEATURED } from '../_lib/paid-labels';
import BookingModeNote from './BookingModeNote';

import { useState } from 'react';
import TrackLink from './TrackLink';
import BookingSheet, { type BookingSheetSlot } from './BookingSheet';
import { cairoDayKey } from '../_lib/cairo';
import { mediaBase } from '../_lib/media-base';
import { KIND_AR, openNowLabel } from '../_lib/kinds';
import { phoneDisplay, phoneIsMobile, phoneTel, phoneWa } from '../_lib/clinic';
import { PlaceName } from '../_lib/place-name';
import { formatDistance } from '../_lib/distance';
import FavoriteButton from './FavoriteButton';
import { PlaceCardActions, PlaceCardDivider, PlaceCardPhone, PlaceCardSlot, PlaceCardTags } from './PlaceCard';

/**
 * The place's card in the search results and the directory: a photo, the name, the kind and speciality, the area,
 * whether it is open now, the nearest time a patient can actually book, and one clear action.
 *
 * Every field is drawn only when the data behind it exists. A place with no photo shows no photo frame, a place with
 * no published hours shows no state chip, and a place with nothing bookable gets «اتصل» or «التفاصيل» rather than a
 * «احجز» button that leads to a form that cannot send. Nothing here is invented: no ratings, no counts, no times.
 */
export type FacilityCardPlace = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText?: string | null;
  phone?: string | null;
  verification?: 'VERIFIED' | 'UNVERIFIED' | string;
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  nextSlotAt?: string | null;
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  isFeatured?: boolean;
  /** Up to three real open times, sent only while the owner's card switch is on. */
  nextSlots?:
    | {
        id?: string;
        startsAt: string;
        serviceId?: string;
        serviceNameAr?: string | null;
        price?: number | null;
        currency?: string | null;
      }[]
    | null;
  /** The nearest open time of any kind, so the sheet opens on «أقرب موعد» too. */
  nearestSlot?: {
    id: string;
    startsAt: string;
    serviceId: string;
    serviceNameAr?: string | null;
    price?: number | null;
    currency?: string | null;
  } | null;
};

/** «اليوم ٤:٣٠ م» for today, «غدًا ٩:٠٠ ص» for tomorrow, otherwise the weekday and the time, in Cairo's clock. */
export function slotLabel(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const time = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(when);
  const today = day(now);
  const tomorrow = day(new Date(now.getTime() + 86_400_000));
  if (day(when) === today) return `اليوم ${time}`;
  if (day(when) === tomorrow) return `غدًا ${time}`;
  const weekday = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long' }).format(when);
  return `${weekday} ${time}`;
}

/** The one action the card offers: book it, call it, or read more about it. */
function primaryAction(place: FacilityCardPlace): { label: string; href: string; tracked: boolean; booking: boolean } {
  const serviceId = place.bookingServiceId;
  if (serviceId) {
    const mode = place.bookingMode === 'REQUEST' ? 'REQUEST' : 'DIRECT';
    return {
      label: mode === 'REQUEST' ? 'اطلب حجز' : 'احجز',
      href: `/book?service=${serviceId}&mode=${mode}`,
      tracked: false,
      booking: true,
    };
  }
  if (place.phone) return { label: 'اتصل', href: phoneTel(place.phone), tracked: true, booking: false };
  return { label: 'التفاصيل', href: `/directory/place/${place.id}`, tracked: false, booking: false };
}

export default function FacilityCard({
  place,
  showPhoto,
  bookSheet,
  day,
  distanceMeters,
}: {
  place: FacilityCardPlace;
  showPhoto: boolean;
  /** How far the place is from the visitor, once they allowed their location; absent means the page did not ask. */
  distanceMeters?: number | null;
  /** The owner's switch: on, a time opens the sheet that shows the place and the price before the booking starts. */
  bookSheet?: boolean;
  /** The day the visitor filtered to, so the card offers that day's times rather than its first three. */
  day?: string;
}) {
  const [sheet, setSheet] = useState<{ slot: BookingSheetSlot; mode: 'DIRECT' | 'REQUEST' } | null>(null);
  const href = `/directory/place/${place.id}`;
  const open = openNowLabel(place.openNow);
  const kind = KIND_AR[place.kind] ?? place.kind;
  const photo = showPhoto ? (place.photoThumbUrl ?? place.photoUrl ?? null) : null;
  const action = primaryAction(place);
  const unverified = place.verification !== undefined && place.verification !== 'VERIFIED';
  // The same hooks the in-browser filters already use on the plain cards, so filtering and its counts keep working.
  // The day filter picks the times the card offers: a visitor who asked for Saturday sees Saturday's times, not the
  // first three the place happens to have.
  const visibleSlots = (place.nextSlots ?? []).filter((slot) => !day || cairoDayKey(new Date(slot.startsAt)) === day).slice(0, 3);
  // The nearest time is a button only when there is no slot button under it to open the same sheet: one card offering
  // the same time twice reads as two different times.
  const nearestClickable = Boolean(bookSheet && place.nearestSlot && visibleSlots.length === 0);
  const haystack = `${place.nameAr} ${place.specialtyAr} ${place.villageNameAr} ${place.addressText ?? ''} ${place.phone ?? ''} ${kind}`;
  return (
    <article
      className="facility-card"
      data-facility-card
      data-dir-card
      data-dir-id={place.id}
      data-kind={place.kind}
      data-specialty={place.specialtyAr}
      data-village={place.villageNameAr}
      data-search={haystack}
    >
      {photo && (
        <a className="facility-card-media" href={href} tabIndex={-1} aria-hidden="true">
          {/* A fixed frame and a small copy: the card never shifts the page and never downloads a full-size photo. */}
          <img src={`${mediaBase}${photo}`} alt="" width={480} height={270} loading="lazy" decoding="async" />
        </a>
      )}
      <div className="facility-card-body">
        <PlaceCardTags>
          {/* A featured place bought a position in the order, not an ad: the label says so, and the line under the
              card says why it is up here. The words come from one file so no page can drop them. */}
          {place.isFeatured && <span className="ad-mark">{PAID_LABEL_FEATURED}</span>}
          <span className="result-type">{kind}</span>
          {/* The speciality is worth its own chip only when it says something the kind does not: «صيدلية · صيدلية» reads as a mistake. */}
          {place.specialtyAr && place.specialtyAr !== kind && <span className="facility-card-specialty">{place.specialtyAr}</span>}
          {/* «إزاي الميعاد بيتأكد»: on the card, so the patient knows before opening the place whether the time is
              confirmed on the spot or waits for the clinic. */}
          <BookingModeNote mode={place.bookingMode} className="book-mode-on-card" />
          {open && <span className={`open-now ${open.tone}`}>{open.text}</span>}
          {typeof distanceMeters === 'number' && (
            <span className="open-now" data-distance>
              {formatDistance(distanceMeters)}
            </span>
          )}
          {unverified && <span className="badge-unverified">قيد التوثيق</span>}
        </PlaceCardTags>
        <h2>
          <a href={href}>
            <PlaceName name={place.nameAr} />
          </a>
        </h2>
        <p className="facility-card-meta">
          {place.villageNameAr}
          {place.addressText ? ` · ${place.addressText}` : ''}
        </p>
        {/* Why this card is above the others: the visitor reads the reason next to the thing it explains, not in a
            footer he may never reach. */}
        {place.isFeatured && (
          <p className="paid-reason" data-paid-reason>
            {PAID_REASON_FEATURED}
          </p>
        )}
        {/* «أقرب ميعاد» is the first thing the eye lands on after the name: one green chip, the same shape and the same
            place on every card, whether it opens the booking sheet or says the time in words. */}
        {place.nextSlotAt && (
          <p className="facility-card-slot">
            {nearestClickable && place.nearestSlot ? (
              <PlaceCardSlot
                onClick={() =>
                  setSheet({ slot: place.nearestSlot as BookingSheetSlot, mode: place.bookingMode === 'DIRECT' ? 'DIRECT' : 'REQUEST' })
                }
                ariaLabel={`أقرب موعد ${slotLabel(place.nextSlotAt)}`}
              >
                <span data-card-nearest>أقرب موعد · {slotLabel(place.nextSlotAt)}</span>
              </PlaceCardSlot>
            ) : (
              <PlaceCardSlot href={`/directory/place/${place.id}`} ariaLabel={`أقرب موعد ${slotLabel(place.nextSlotAt)}`}>
                أقرب موعد · {slotLabel(place.nextSlotAt)}
              </PlaceCardSlot>
            )}
          </p>
        )}
        {/* Three real times, straight into the booking: the patient books from the card, not from a second page. With the
          owner's sheet switch on, a time opens the sheet first, so nothing is booked before the patient has read it. */}
        {visibleSlots.length > 0 && (
          <div className="card-slots">
            {visibleSlots.map((slot) =>
              bookSheet && slot.id ? (
                <button
                  key={slot.startsAt}
                  type="button"
                  className="card-slot"
                  data-card-slot
                  onClick={() =>
                    setSheet({
                      slot: {
                        id: slot.id as string,
                        startsAt: slot.startsAt,
                        serviceId: slot.serviceId ?? place.bookingServiceId ?? place.id,
                        serviceNameAr: slot.serviceNameAr,
                        price: slot.price,
                        currency: slot.currency,
                      },
                      mode: 'DIRECT',
                    })
                  }
                >
                  {slotLabel(slot.startsAt)}
                </button>
              ) : (
                <a
                  key={slot.startsAt}
                  className="card-slot"
                  href={`/book?service=${slot.serviceId ?? place.bookingServiceId ?? place.id}&mode=DIRECT`}
                >
                  {slotLabel(slot.startsAt)}
                </a>
              ),
            )}
          </div>
        )}
        {sheet && (
          <BookingSheet
            placeNameAr={place.nameAr}
            villageNameAr={place.villageNameAr}
            slot={sheet.slot}
            whenLabel={slotLabel(sheet.slot.startsAt)}
            mode={sheet.mode}
            day={day || cairoDayKey(new Date(sheet.slot.startsAt))}
            onClose={() => setSheet(null)}
          />
        )}
        {place.phone && <PlaceCardPhone href={phoneTel(place.phone)} label={phoneDisplay(place.phone)} />}
        <PlaceCardDivider />
        <PlaceCardActions>
          {action.tracked ? (
            <TrackLink
              className={`cta ${action.booking ? 'cta-accent' : 'cta-brand'}`}
              href={action.href}
              event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: place.id }}
            >
              {action.label}
            </TrackLink>
          ) : (
            <a className={`cta ${action.booking ? 'cta-accent' : 'cta-brand'}`} href={action.href}>
              {action.label}
            </a>
          )}
          {place.phone && phoneIsMobile(place.phone) && (
            <TrackLink
              href={phoneWa(place.phone)}
              event={{ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: place.id }}
              rel="nofollow noopener"
              target="_blank"
            >
              واتساب
            </TrackLink>
          )}
          {action.label !== 'التفاصيل' && <a href={href}>التفاصيل</a>}
          <FavoriteButton
            place={{
              id: place.id,
              nameAr: place.nameAr,
              kind: place.kind,
              specialtyAr: place.specialtyAr,
              villageNameAr: place.villageNameAr,
            }}
          />
        </PlaceCardActions>
      </div>
    </article>
  );
}
