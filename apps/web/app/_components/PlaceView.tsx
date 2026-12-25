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
import { PlaceName } from '../_lib/place-name';
import { doctorName } from '../_lib/names';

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
export default function PlaceView({ listing: l, booking, pageUrl }: { listing: SeoPlace; booking: PlaceBooking | null; pageUrl: string }) {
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
  const basisAr = l.coordinateBasisAr ?? 'موقع تقريبي';
  // The eyebrow names the place twice when the kind and the speciality are the same word («صيدلية · صيدلية»), which
  // tells a visitor nothing. The repeat is dropped only when the two are the same; where they differ
  // («معمل تحاليل · تحاليل طبية») both stay, because the second is what the visitor searched for.
  const kindLabel = KIND_AR[l.kind] ?? 'مكان طبي';
  const specialty = (l.specialtyAr ?? '').trim();
  const eyebrow = !specialty || specialty === kindLabel ? kindLabel : `${kindLabel} · ${specialty}`;
  const shareText = `${l.nameAr} - ${l.villageNameAr}${l.phone ? `\nتليفون: ${shownPhone(l.phone)}` : ''}\n${pageUrl}`;

  return (
    <main className="shell search-page facility-page">
      <SiteHeader />
      <section className="clinic-head place-head clinic-hero">
        <div className="place-head-main">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="page-title">
            <PlaceName name={l.nameAr} />
          </h1>
          <p className="place-head-address">{joinAddress([l.villageNameAr, l.addressText])}</p>
          {/* Where the coordinate is only approximate, the patient is told before the buttons, not after: a pin on the
            village centre must never read like a pin on the clinic's door. */}
          {approximate && (
            <p className="note place-approx" data-place-approx>
              إحداثيات المكان تقريبية: {basisAr}. الاتجاهات بتوصل للنقطة التقريبية دي، مش لباب المكان.
            </p>
          )}
          <p className="place-head-status">
            {openNow && (
              <span className={`open-now ${openNow.tone}`} data-open-now={l.openNow}>
                {openNow.text}
              </span>
            )}
            {unverified && <span className="badge-unverified">قيد التوثيق</span>}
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
              اتصل
            </a>
          ) : (
            <a
              className="btn btn-accent"
              href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {approximate ? 'الاتجاهات للنقطة التقريبية' : 'الاتجاهات'}
            </a>
          )}
          {l.phone && isMobile(l.phone) && (
            <a
              className="btn btn-ghost"
              href={waHref(l.phone)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id })}
            >
              واتساب
            </a>
          )}
          {l.phone && (
            <a
              className="btn btn-ghost"
              href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
              target="_blank"
              rel="noopener noreferrer"
              title={approximate ? `الاتجاهات للنقطة التقريبية: ${basisAr}` : undefined}
            >
              {approximate ? 'الاتجاهات للنقطة التقريبية' : 'الاتجاهات'}
            </a>
          )}
          <a className="btn btn-ghost" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">
            شارك على واتساب
          </a>
        </div>
      </section>

      {/* A linked place has a page of its own on each branch; one chip for one branch, one per branch when there are more. */}
      {booking?.linked && (booking.branches?.length ?? 0) > 0 && (
        <section className="result-card stack-card" aria-label="صفحة المكان">
          <h2>صفحة المكان</h2>
          <p className="note">هذه الصفحة يديرها المكان بنفسه: خدماته أو منتجاته بأسعارها، والصور، والمواعيد المتاحة.</p>
          <div className="place-actions">
            {(booking.branches ?? []).length === 1 ? (
              <a className="btn btn-brand" href={`/clinic/${booking.branches![0].id}`}>
                افتح صفحة المكان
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
          <h2>الخدمات المتاحة للحجز</h2>
          <p className="note">يتم الحجز مع {booking.organization?.name} نفسها، وإذا كان الموعد متاحًا يتأكد فورًا.</p>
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
                        كل المواعيد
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
        <h2>مواعيد العمل</h2>
        {hours ? (
          <>
            <table className="clinic-hours">
              <tbody>
                {WEEKDAYS_AR.map((day, idx) => {
                  const d = hours.days.find((x) => x.weekday === idx);
                  const label =
                    !d || (!d.closed && !d.windows.length) ? 'مش معروف' : d.closed ? 'مقفول' : d.windows.map(hoursLabel).join('، ');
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
                  هذه المواعيد منشورة في مصدر عام{l.hours?.checkedAt ? `، وقُرئت آخر مرة ${readDate(l.hours.checkedAt)}` : ''}، وقد تتغير في
                  الأعياد أو الطوارئ. اتصل بالمكان قبل الذهاب.
                </p>
              </>
            ) : (
              <p className="note">
                {hours.source === 'published'
                  ? 'هذه المواعيد منشورة للحجز، وتُحدَّث تلقائيًا عند تغيير المكان لجدول عمله.'
                  : 'هذه المواعيد سجّلها المكان نفسه. وإذا تغيّر الموعد في يوم عطلة أو عيد، فاتصل به قبل الذهاب.'}
              </p>
            )}
          </>
        ) : (
          <p className="note">مواعيد العمل غير منشورة لهذا المكان. اتصل واسأل قبل الذهاب.</p>
        )}
      </section>

      <div className="clinic-grid stack">
        <section className="result-card">
          <h2>البيانات</h2>
          <p>
            <strong>النوع:</strong> {KIND_AR[l.kind] ?? 'مكان'}
          </p>
          <p>
            <strong>التخصص:</strong> {l.specialtyAr}
          </p>
          <p>
            <strong>القرية أو المدينة:</strong> {l.villageNameAr}
          </p>
          <p>
            <strong>العنوان:</strong> {l.addressText ?? 'لا يوجد عنوان منشور حتى الآن'}
          </p>
          <p>
            <strong>التليفون:</strong> {l.phone ? <span dir="ltr">{shownPhone(l.phone)}</span> : 'لا يوجد رقم هاتف منشور'}
          </p>
          {unverified && <p className="note">جُمعت هذه البيانات من مصدر عام ولم يتحقق منها أحد بالهاتف. اتصل وتأكد قبل الذهاب.</p>}
        </section>

        <section className="result-card">
          <h2>ما الخطوات عند الحاجة إلى خدمة أو موعد؟</h2>
          <ol className="steps-list">
            <li>
              {l.phone ? (
                <>
                  اتصل على{' '}
                  <a href={telHref(l.phone)} dir="ltr">
                    {shownPhone(l.phone)}
                  </a>{' '}
                  واسأل عن المواعيد والسعر.
                </>
              ) : (
                'لا يوجد رقم منشور لهذا المكان. اسأل في المنطقة أو ابحث عن العنوان في الخريطة.'
              )}
            </li>
            <li>
              {booking?.linked && booking.services.some((sv) => ['BOOKABLE', 'REQUEST'].includes(bookingState(sv))) ? (
                'الحجز الإلكتروني متاح أدناه في «الخدمات المتاحة للحجز»: اختر الموعد وأكمل بياناتك.'
              ) : (
                <>
                  الحجز الإلكتروني غير متاح لهذا المكان بعد. للحجز بموعد، اعرض{' '}
                  <a href={`/search?q=${encodeURIComponent(l.specialtyAr)}`}>الخدمات المتاحة للحجز في {l.specialtyAr}</a>.
                </>
              )}
            </li>
            <li>
              {openState === 'OPEN'
                ? 'المكان مفتوح الآن حسب المواعيد المنشورة. خذ معك أي تحاليل أو أشعة قديمة.'
                : openState === 'CLOSED'
                  ? 'المكان مغلق الآن حسب المواعيد المنشورة. اتصل لمعرفة أقرب وقت للفتح.'
                  : 'تأكد من أنه مفتوح اليوم قبل الذهاب، وخذ معك أي تحاليل أو أشعة قديمة.'}
            </li>
          </ol>
        </section>
      </div>

      <DoctorProfileLinks doctors={booking?.doctors ?? []} label="الأطباء في المكان" />

      <section className="result-card stack-card">
        <h2>المكان على الخريطة</h2>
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
                الخريطة بتوريك النقطة التقريبية: {basisAr}. مش باب المكان بالظبط.
              </p>
            )}
            <p className="note">
              الخريطة من خرائط الشارع المفتوح.{' '}
              <a href={mapLink(lat as number, lng as number)} target="_blank" rel="noopener noreferrer">
                افتح الموقع في تطبيق الخرائط
              </a>
            </p>
          </>
        ) : (
          <>
            <p className="note">لم يُسجَّل الموقع الدقيق بعد. هذا بحث بالاسم والقرية في الخرائط.</p>
            <p>
              <a
                className="btn btn-ghost"
                href={addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)}
                target="_blank"
                rel="noopener noreferrer"
              >
                ابحث عن المكان في الخرائط
              </a>
            </p>
          </>
        )}
      </section>

      {/* A place that already belongs to a clinic has its own page, so there is nothing to claim. */}
      {!booking?.linked && (
        <section className="result-card stack-card" id="claim">
          <h2>هل هذا المكان ملكك؟</h2>
          <ClaimOwnerForm listingId={l.id} listingName={l.nameAr} />
        </section>
      )}
    </main>
  );
}
