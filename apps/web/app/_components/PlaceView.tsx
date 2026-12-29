'use client';

import DoctorProfileLinks from './DoctorProfileLinks';

import { useEffect, useState } from 'react';
import ClaimOwnerForm from './ClaimOwnerForm';
import MapOnTap from './MapOnTap';
import { track } from '../_lib/track';
import { arabicDigits, bookingCta, bookingState, servicePrice } from '../_lib/facility';
import {
  WEEKDAYS_AR,
  addressMapLink,
  cairoWeekday,
  formatClock,
  joinAddress,
  mapLink,
  phoneDisplay,
  phoneIsMobile,
  phoneTel,
  phoneWa,
  whatsappShareLink,
} from '../_lib/clinic';
import type { PlaceBooking, PlaceHourWindow, SeoPlace } from '../_lib/seo';
import { openNowLabel } from '../_lib/kinds';
import { KIND_AR } from '../_lib/kinds';
import SiteHeader from './SiteHeader';
import Breadcrumbs from './Breadcrumbs';
import StickyCtaBar from './StickyCtaBar';
import { PlaceName } from '../_lib/place-name';
import { doctorName } from '../_lib/names';
import { textReader, type SiteTexts } from '../_lib/texts';
import { WHATSAPP_TEMPLATE_DEFAULTS, renderWhatsappMessage, whatsappLink } from '@motobas/contracts';
import type { WhatsappTemplates } from '../_lib/whatsapp';

type HoursWindow = PlaceHourWindow;

const telHref = phoneTel;
const isMobile = phoneIsMobile;
const waHref = phoneWa;
/** Egyptian numbers are shown in the local 01xxxxxxxxx form people actually dial. */
const shownPhone = phoneDisplay;
const slotFmt = new Intl.DateTimeFormat('ar-EG', {
  timeZone: 'Africa/Cairo',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
/** A period that closes after midnight (a pharmacy open 08:00-01:00) is said out loud, so nobody reads it as a typo. */
const hoursLabel = (w: HoursWindow) => `${formatClock(w.opensAt)} إلى ${formatClock(w.closesAt)}${w.endsNextDay ? ' (بعد نص الليل)' : ''}`;
const readDate = (iso: string) =>
  new Date(`${iso}T12:00:00+02:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * One page per directory place: everything we know, how to reach it, and what the visitor can do next.
 * The place and its bookable prices are rendered by the server, so Google reads them without JavaScript.
 */
export default function PlaceView({
  listing: l,
  booking,
  pageUrl,
  texts = {},
  whatsapp = WHATSAPP_TEMPLATE_DEFAULTS,
}: {
  listing: SeoPlace;
  booking: PlaceBooking | null;
  pageUrl: string;
  texts?: SiteTexts;
  /** «واتساب مباشر»: the words the WhatsApp button opens with, from the panel. */
  whatsapp?: WhatsappTemplates;
}) {
  const t = textReader(texts);
  const fill = (sentence: string, vars: Record<string, string>) => sentence.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
  const [today] = useState(() => cairoWeekday());
  // A place page view is a funnel step of its own: the visitor searched, then opened a place.
  useEffect(() => {
    track({ type: 'PLACE_VIEW', directoryListingId: l.id });
  }, [l.id]);
  // A Decimal can arrive as a string, so the point is read as a number either way.
  const lat = l.latitude === null || l.latitude === undefined ? null : Number(l.latitude);
  const lng = l.longitude === null || l.longitude === undefined ? null : Number(l.longitude);
  const hasPoint = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const unverified = l.verification !== 'VERIFIED';
  // The hours the page shows, and the badge beside the name, are read off one set of rows: the hours the facility set
  // for the place when it is linked to one, and the public source only when it is not. The API decides which, with
  // the same rule the facility's own page uses, so the two pages cannot name a different closing time.
  const hours = booking?.hours ?? (l.hours ? { source: 'public' as const, days: l.hours.days } : null);
  const openState = booking?.openNow ?? l.openNow;
  const openNow = openNowLabel(openState);
  // Read from the record by the API, never guessed here: 'approximate' means the point is the village centre, a street
  // midpoint or a landmark rather than the door, and the page says so wherever the patient could act on it.
  const approximate = l.coordinatePrecision === 'approximate';
  const basisAr = l.coordinateBasisAr ?? t('place.basis.fallback');
  // The eyebrow names the place twice when the kind and the speciality are the same word («صيدلية · صيدلية»), which
  // tells a visitor nothing. The repeat is dropped only when the two are the same; where they differ
  // («معمل تحاليل · تحاليل طبية») both stay, because the second is what the visitor searched for.
  const kindLabel = KIND_AR[l.kind] ?? t('place.eyebrow.fallback');
  const specialty = (l.specialtyAr ?? '').trim();
  const eyebrow = !specialty || specialty === kindLabel ? kindLabel : `${kindLabel} · ${specialty}`;
  const shareText = `${l.nameAr} - ${l.villageNameAr}${l.phone ? `\nتليفون: ${shownPhone(l.phone)}` : ''}\n${pageUrl}`;
  // «واتساب»: the message a visitor sends is already written — the place's own name, section and village, so the clinic
  // knows who is asking before the patient types a word. A place with no words for it keeps the plain chat.
  const introMessage = renderWhatsappMessage(whatsapp.clinicIntro, {
    clinic: l.nameAr,
    specialty: l.specialtyAr,
    village: l.villageNameAr,
    link: pageUrl,
  });

  return (
    <main className="shell search-page facility-page has-cta-bar">
      <SiteHeader back={false} />
      {/* The trail the structured data carries, drawn for the visitor too: a page three steps from the front page is a
          page Google can place, and a patient who landed here from a search can climb back to the village or the list. */}
      <nav className="note" aria-label="مسار الصفحة" data-place-breadcrumb>
        <a href="/">الرئيسية</a> · <a href="/directory">ميعادك</a> ·{' '}
        <a href={`/directory/village/${encodeURIComponent(l.villageNameAr)}`}>{l.villageNameAr}</a> · <span>{l.nameAr}</span>
      </nav>
      <section className="clinic-head place-head clinic-hero">
        <div className="place-head-main">
          {/* «الرئيسية › التخصص › القرية» instead of a lone «رجوع»: a visitor from a Google result sees what this page
              belongs to, and can step up one level rather than back one screen. */}
          <Breadcrumbs
            light
            items={[
              { label: 'الرئيسية', href: '/' },
              ...(l.specialtyAr ? [{ label: l.specialtyAr, href: `/directory?specialty=${encodeURIComponent(l.specialtyAr)}` }] : []),
              { label: l.villageNameAr, href: `/directory/village/${encodeURIComponent(l.villageNameAr)}` },
              { label: l.nameAr },
            ]}
          />
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="page-title">
            <PlaceName name={l.nameAr} />
          </h1>
          <p className="place-head-address">{joinAddress([l.villageNameAr, l.addressText])}</p>
          {/* Where the coordinate is only approximate, the patient is told before the buttons, not after: a pin on the
            village centre must never read like a pin on the clinic's door. */}
          {approximate && (
            <p className="note place-approx" data-place-approx>
              {fill(t('place.approxNote'), { basis: basisAr })}
            </p>
          )}
          <p className="place-head-status">
            {openNow && (
              <span className={`open-now ${openNow.tone}`} data-open-now={l.openNow}>
                {openNow.text}
              </span>
            )}
            {unverified && <span className="badge-unverified">{t('place.unverified')}</span>}
          </p>
        </div>
        {/* Calling is what a visitor came to do here, so it is the one accent action; the rest stay quiet beside it.
          Directions and sharing sit with the phone, where a visitor already has their thumb. */}
        <div className="place-actions">
          {/* One accent action, and it is the one this place can actually serve: the phone when it has a number, and the
            directions when it does not. A place with no phone used to carry no accent action at all. */}
          {l.phone ? (
            <a
              className="btn btn-accent"
              href={telHref(l.phone)}
              onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id })}
            >
              {t('place.call')}
            </a>
          ) : (
            <a
              className="btn btn-accent"
              href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {approximate ? t('place.directionsApprox') : t('place.directions')}
            </a>
          )}
          {l.phone && isMobile(l.phone) && (
            <a
              className="btn btn-ghost"
              href={introMessage ? whatsappLink(l.phone, introMessage) : waHref(l.phone)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id })}
            >
              {t('place.whatsapp')}
            </a>
          )}
          {l.phone && (
            <a
              className="btn btn-ghost"
              href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
              target="_blank"
              rel="noopener noreferrer"
              title={approximate ? `${t('place.directionsApprox')}: ${basisAr}` : undefined}
            >
              {approximate ? t('place.directionsApprox') : t('place.directions')}
            </a>
          )}
          <a className="btn btn-ghost" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">
            {t('place.shareWhatsapp')}
          </a>
        </div>
      </section>

      {/* A linked place has a page of its own on each branch; one chip for one branch, one per branch when there are more. */}
      {booking?.linked && (booking.branches?.length ?? 0) > 0 && (
        <section className="result-card stack-card" aria-label={t('place.page.aria')}>
          <h2>{t('place.page.title')}</h2>
          <p className="note">{t('place.page.note')}</p>
          <div className="place-actions">
            {(booking.branches ?? []).length === 1 ? (
              <a className="btn btn-brand" href={`/clinic/${booking.branches![0].id}`}>
                {t('place.page.open')}
              </a>
            ) : (
              (booking.branches ?? []).map((b) => (
                <a key={b.id} className="btn btn-brand" href={`/clinic/${b.id}`}>
                  {b.name}
                </a>
              ))
            )}
          </div>
        </section>
      )}

      {/* The order a visitor needs: what the place can do for them, then whether it is open, then the reference
        detail. Products and tests belong to the facility's own page, so a directory place leads with its booking
        rows when it has them and with its hours when it does not - never with a description. */}
      {booking?.linked && booking.services.length > 0 && (
        <section className="result-card stack-card">
          <h2>{t('place.services.title')}</h2>
          <p className="note">{fill(t('place.services.note'), { org: booking.organization?.name ?? '' })}</p>
          {booking.services.map((sv) => {
            // The same state the facility's own page shows: a slot, a request, or a phone call. A contact-only service
            // never gets a booking link, because the API would refuse it.
            const state = bookingState(sv);
            const cta = bookingCta(state, sv.id);
            return (
              <div key={sv.id} className="service-row">
                <p>
                  <strong>{sv.name}</strong>
                  {sv.doctor ? ` · د. ${doctorName(sv.doctor)}` : ''}
                  {` · ${servicePrice(sv.price, sv.currency, sv.priceVerified)}`}
                  {sv.durationMinutes ? ` · ${arabicDigits(sv.durationMinutes)} دقيقة` : ''}
                </p>
                {state === 'BOOKABLE' ? (
                  <div className="chips">
                    {(sv.slots ?? []).slice(0, 3).map((slot) => (
                      <a key={slot.id} className="chip" href={`/book?service=${sv.id}&mode=DIRECT`}>
                        {slotFmt.format(new Date(slot.startsAt))}
                      </a>
                    ))}
                    {(sv.slots ?? []).length > 3 && (
                      <a className="chip" href={`/book?service=${sv.id}&mode=DIRECT`}>
                        {t('place.services.all')}
                      </a>
                    )}
                  </div>
                ) : (
                  <p className="note">{cta.note}</p>
                )}
                {cta.href ? (
                  <p className="service-row-action">
                    <a className="btn btn-brand" href={cta.href}>
                      {cta.label}
                    </a>
                  </p>
                ) : state !== 'BOOKABLE' && l.phone ? (
                  <p className="service-row-action">
                    <a className="btn btn-ghost" href={telHref(l.phone)}>
                      {cta.label}
                    </a>
                  </p>
                ) : null}
              </div>
            );
          })}
        </section>
      )}

      <section className="result-card stack-card">
        <h2>{t('place.hours.title')}</h2>
        {hours ? (
          <>
            <table className="clinic-hours">
              <tbody>
                {WEEKDAYS_AR.map((day, idx) => {
                  const d = hours.days.find((x) => x.weekday === idx);
                  const label =
                    !d || (!d.closed && !d.windows.length)
                      ? t('place.hours.unknown')
                      : d.closed
                        ? t('place.hours.closed')
                        : d.windows.map(hoursLabel).join('، ');
                  return (
                    <tr key={day} className={idx === today ? 'today' : undefined}>
                      <th scope="row">{day}</th>
                      <td>{label}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {hours.source === 'public' ? (
              <>
                {l.hours?.note && <p className="note">{l.hours.note}</p>}
                <p className="note">
                  {fill(t('place.hours.publicNote'), {
                    checked: l.hours?.checkedAt ? `، وقُرئت آخر مرة ${readDate(l.hours.checkedAt)}` : '',
                  })}
                </p>
              </>
            ) : (
              <p className="note">{hours.source === 'published' ? t('place.hours.liveNote') : t('place.hours.selfNote')}</p>
            )}
          </>
        ) : (
          <p className="note">{t('place.hours.none')}</p>
        )}
      </section>

      <div className="clinic-grid stack">
        <section className="result-card">
          <h2>{t('place.facts.title')}</h2>
          <p>
            <strong>{t('place.facts.kind')}</strong> {KIND_AR[l.kind] ?? t('place.facts.place')}
          </p>
          <p>
            <strong>{t('place.facts.specialty')}</strong> {l.specialtyAr}
          </p>
          <p>
            <strong>{t('place.facts.village')}</strong> {l.villageNameAr}
          </p>
          <p>
            <strong>{t('place.facts.address')}</strong> {l.addressText ?? t('place.facts.noAddress')}
          </p>
          <p>
            <strong>{t('place.facts.phone')}</strong> {l.phone ? <span dir="ltr">{shownPhone(l.phone)}</span> : t('place.facts.noPhone')}
          </p>
          {unverified && <p className="note">{t('place.facts.unverified')}</p>}
        </section>

        <section className="result-card">
          <h2>{t('place.steps.title')}</h2>
          <ol className="steps-list">
            <li>
              {l.phone ? (
                <>
                  {t('place.steps.call')}{' '}
                  <a href={telHref(l.phone)} dir="ltr">
                    {shownPhone(l.phone)}
                  </a>{' '}
                  {t('place.steps.ask')}
                </>
              ) : (
                t('place.steps.noPhone')
              )}
            </li>
            <li>
              {booking?.linked && booking.services.some((sv) => ['BOOKABLE', 'REQUEST'].includes(bookingState(sv))) ? (
                t('place.steps.online')
              ) : (
                <>
                  {t('place.steps.offline')}{' '}
                  <a href={`/search?q=${encodeURIComponent(l.specialtyAr)}`}>
                    {fill(t('place.steps.offlineLink'), { specialty: l.specialtyAr })}
                  </a>
                  .
                </>
              )}
            </li>
            <li>{openState === 'OPEN' ? t('place.now.open') : openState === 'CLOSED' ? t('place.now.closed') : t('place.now.unknown')}</li>
          </ol>
        </section>
      </div>

      <DoctorProfileLinks doctors={booking?.doctors ?? []} label={t('place.doctors.label')} />

      <section className="result-card stack-card">
        <h2>{t('place.map.title')}</h2>
        {hasPoint ? (
          <>
            <MapOnTap
              latitude={lat as number}
              longitude={lng as number}
              name={l.nameAr}
              address={[l.addressText, l.villageNameAr].filter(Boolean).join('، ')}
            />
            {/* The map at the bottom says the same thing as the buttons at the top: a rough point is not the door. */}
            {approximate && (
              <p className="note place-approx" data-map-approx>
                {fill(t('place.map.approx'), { basis: basisAr })}
              </p>
            )}
            <p className="note">
              {t('place.map.source')}{' '}
              <a href={mapLink(lat as number, lng as number)} target="_blank" rel="noopener noreferrer">
                {t('place.map.open')}
              </a>
            </p>
          </>
        ) : (
          <>
            <p className="note">{t('place.map.noPoint')}</p>
            <p>
              <a
                className="btn btn-ghost"
                href={addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('place.map.search')}
              </a>
            </p>
          </>
        )}
      </section>

      {/* A place that already belongs to a clinic has its own page, so there is nothing to claim. */}
      {!booking?.linked && (
        <section className="result-card stack-card" id="claim">
          <h2>{t('place.claim.title')}</h2>
          <ClaimOwnerForm listingId={l.id} listingName={l.nameAr} />
        </section>
      )}

      {/* The phone's one action, always in reach: call the place, or book it when it takes bookings. A desk draws nothing
          here, because the same action is already on the screen beside the name. */}
      {/* The bar carries the same action the page already shows beside the name, so it is named apart for a screen
          reader and for anything counting taps: one action, two places, never two different actions. */}
      <StickyCtaBar>
        {l.phone ? (
          <a
            className="btn btn-accent"
            href={telHref(l.phone)}
            aria-label={`${t('place.call')} — شريط سفلي`}
            onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id })}
          >
            {t('place.call')}
          </a>
        ) : (
          <a
            className="btn btn-accent"
            href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
            aria-label={`${approximate ? t('place.directionsApprox') : t('place.directions')} — شريط سفلي`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {approximate ? t('place.directionsApprox') : t('place.directions')}
          </a>
        )}
      </StickyCtaBar>
    </main>
  );
}
