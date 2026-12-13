'use client';

import { useEffect, useState } from 'react';
import ClaimOwnerForm from './ClaimOwnerForm';
import { track } from '../_lib/track';
import { bookingCta, bookingState } from '../_lib/facility';
import { WEEKDAYS_AR, addressMapLink, cairoWeekday, formatClock, joinAddress, mapLink, osmEmbedUrl, phoneIsMobile, phoneLocal, phoneTel, phoneWa, whatsappShareLink } from '../_lib/clinic';
import type { PlaceBooking, PlaceHourWindow, SeoPlace } from '../_lib/seo';
import { openNowLabel } from '../_lib/kinds';
import { KIND_AR } from '../_lib/kinds';

type HoursWindow = PlaceHourWindow;

const telHref = phoneTel;
const isMobile = phoneIsMobile;
const waHref = phoneWa;
/** Egyptian numbers are shown in the local 01xxxxxxxxx form people actually dial. */
const shownPhone = phoneLocal;
const slotFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** A period that closes after midnight (a pharmacy open 08:00-01:00) is said out loud, so nobody reads it as a typo. */
const hoursLabel = (w: HoursWindow) => `${formatClock(w.opensAt)} إلى ${formatClock(w.closesAt)}${w.endsNextDay ? ' (بعد نص الليل)' : ''}`;
const readDate = (iso: string) => new Date(`${iso}T12:00:00+02:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * One page per directory place: everything we know, how to reach it, and what the visitor can do next.
 * The place and its bookable prices are rendered by the server, so Google reads them without JavaScript.
 */
export default function PlaceView({ listing: l, booking, pageUrl }: { listing: SeoPlace; booking: PlaceBooking | null; pageUrl: string }) {
  const [today] = useState(() => cairoWeekday());
  // A place page view is a funnel step of its own: the visitor searched, then opened a place.
  useEffect(() => { track({ type: 'PLACE_VIEW', directoryListingId: l.id }); }, [l.id]);
  // A Decimal can arrive as a string, so the point is read as a number either way.
  const lat = l.latitude === null || l.latitude === undefined ? null : Number(l.latitude);
  const lng = l.longitude === null || l.longitude === undefined ? null : Number(l.longitude);
  const hasPoint = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const unverified = l.verification !== 'VERIFIED';
  const openNow = openNowLabel(l.openNow);
  const shareText = `${l.nameAr} - ${l.villageNameAr}${l.phone ? `\nتليفون: ${shownPhone(l.phone)}` : ''}\n${pageUrl}`;

  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">ميعادك</a><span>تفاصيل المكان</span></nav></header>
    <section className="clinic-head">
      <div style={{ flex: 1, minWidth: 220 }}>
        <p className="eyebrow">{KIND_AR[l.kind] ?? 'مكان طبي'} · {l.specialtyAr}</p>
        <h1 style={{ margin: '2px 0 4px' }}>{l.nameAr}</h1>
        <p style={{ margin: 0, color: 'var(--muted)' }}>{joinAddress([l.villageNameAr, l.addressText])}</p>
        {openNow && <p style={{ margin: '6px 0 0', fontWeight: 700, color: openNow.tone === 'open' ? 'var(--brand)' : 'var(--muted)' }}><span className={`open-now ${openNow.tone}`} data-open-now={l.openNow}>{openNow.text}</span></p>}
        {unverified && <p style={{ margin: '8px 0 0' }}><span className="badge-unverified">قيد التوثيق</span></p>}
      </div>
      <div className="chips" style={{ margin: 0 }}>
        {l.phone && <a className="chip on" href={telHref(l.phone)} onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id })}>اتصل</a>}
        {l.phone && isMobile(l.phone) && <a className="chip" href={waHref(l.phone)} target="_blank" rel="noopener noreferrer" onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id })}>واتساب</a>}
        {/* Directions and sharing sit with the phone, where a visitor already has their thumb: one tap to the map,
            one tap to hand the place to someone on WhatsApp. */}
        <a className="chip" href={hasPoint ? mapLink(lat as number, lng as number) : addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)} target="_blank" rel="noopener noreferrer">الاتجاهات</a>
        <a className="chip" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">شارك على واتساب</a>
      </div>
    </section>

    {/* A linked place has a page of its own on each branch; one chip for one branch, one per branch when there are more. */}
    {booking?.linked && (booking.branches?.length ?? 0) > 0 && <section className="result-card" style={{ marginTop: 16 }} aria-label="صفحة المكان">
      <h2>صفحة المكان</h2>
      <p className="note">هذه الصفحة يديرها المكان بنفسه: خدماته أو منتجاته بأسعارها، والصور، والمواعيد المتاحة.</p>
      <div className="chips" style={{ margin: 0 }}>
        {(booking.branches ?? []).length === 1
          ? <a className="chip on" href={`/clinic/${booking.branches![0].id}`}>افتح صفحة المكان</a>
          : (booking.branches ?? []).map((b) => <a key={b.id} className="chip on" href={`/clinic/${b.id}`}>{b.name}</a>)}
      </div>
    </section>}

    <div className="clinic-grid" style={{ marginTop: 16 }}>
      <section className="result-card">
        <h2>البيانات</h2>
        <p><strong>النوع:</strong> {KIND_AR[l.kind] ?? l.kind}</p>
        <p><strong>التخصص:</strong> {l.specialtyAr}</p>
        <p><strong>القرية أو المدينة:</strong> {l.villageNameAr}</p>
        <p><strong>العنوان:</strong> {l.addressText ?? 'لا يوجد عنوان منشور حتى الآن'}</p>
        <p><strong>التليفون:</strong> {l.phone ? <span dir="ltr">{shownPhone(l.phone)}</span> : 'لا يوجد رقم هاتف منشور'}</p>
        {unverified && <p className="note">جُمعت هذه البيانات من مصدر عام ولم يتحقق منها أحد بالهاتف. اتصل وتأكد قبل الذهاب.</p>}
      </section>

      <section className="result-card">
        <h2>ما الخطوات عند الحاجة إلى خدمة أو موعد؟</h2>
        <ol style={{ paddingInlineStart: 20, lineHeight: 1.9 }}>
          <li>{l.phone ? <>اتصل على <a href={telHref(l.phone)} dir="ltr">{shownPhone(l.phone)}</a> واسأل عن المواعيد والسعر.</> : 'لا يوجد رقم منشور لهذا المكان. اسأل في المنطقة أو ابحث عن العنوان في الخريطة.'}</li>
          <li>{booking?.linked && booking.services.some((sv) => ['BOOKABLE', 'REQUEST'].includes(bookingState(sv)))
            ? 'الحجز الإلكتروني متاح أدناه في «الخدمات المتاحة للحجز»: اختر الموعد وأكمل بياناتك.'
            : <>الحجز الإلكتروني غير متاح لهذا المكان بعد. للحجز بموعد، اعرض <a href={`/search?q=${encodeURIComponent(l.specialtyAr)}`}>الخدمات المتاحة للحجز في {l.specialtyAr}</a>.</>}</li>
          <li>{l.openNow === 'OPEN'
            ? 'المكان مفتوح الآن حسب المواعيد المنشورة. خذ معك أي تحاليل أو أشعة قديمة.'
            : l.openNow === 'CLOSED'
              ? 'المكان مغلق الآن حسب المواعيد المنشورة. اتصل لمعرفة أقرب وقت للفتح.'
              : 'تأكد من أنه مفتوح اليوم قبل الذهاب، وخذ معك أي تحاليل أو أشعة قديمة.'}</li>
        </ol>
      </section>
    </div>

    <section className="result-card" style={{ marginTop: 16 }}>
      <h2>مواعيد العمل</h2>
      {l.hours ? <>
        <table className="clinic-hours"><tbody>
          {WEEKDAYS_AR.map((day, idx) => {
            const d = l.hours?.days.find((x) => x.weekday === idx);
            const label = !d || (!d.closed && !d.windows.length) ? 'غير معروف' : d.closed ? 'مغلق' : d.windows.map(hoursLabel).join('، ');
            return <tr key={day} className={idx === today ? 'today' : undefined}>
              <th scope="row">{day}</th>
              <td>{label}</td>
            </tr>;
          })}
        </tbody></table>
        {l.hours.note && <p className="note">{l.hours.note}</p>}
        <p className="note">هذه المواعيد منشورة في مصدر عام{l.hours.checkedAt ? `، وقُرئت آخر مرة ${readDate(l.hours.checkedAt)}` : ''}، وقد تتغير في الأعياد أو الطوارئ. اتصل بالمكان قبل الذهاب.</p>
      </> : <p className="note">مواعيد العمل غير منشورة لهذا المكان. اتصل واسأل قبل الذهاب.</p>}
    </section>

    {booking?.linked && booking.services.length > 0 && <section className="result-card" style={{ marginTop: 16 }}>
      <h2>الخدمات المتاحة للحجز</h2>
      <p className="note">يتم الحجز مع {booking.organization?.name} نفسها، وإذا كان الموعد متاحًا يتأكد فورًا.</p>
      {booking.services.map((sv) => {
        // The same state the facility's own page shows: a slot, a request, or a phone call. A contact-only service
        // never gets a booking link, because the API would refuse it.
        const state = bookingState(sv);
        const cta = bookingCta(state, sv.id);
        return <div key={sv.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
          <p><strong>{sv.name}</strong>{sv.doctor ? ` · د. ${sv.doctor}` : ''}{sv.price !== null ? ` · ${sv.price} ${sv.currency}` : ''}{sv.durationMinutes ? ` · ${sv.durationMinutes} دقيقة` : ''}</p>
          {state === 'BOOKABLE'
            ? <div className="chips">{(sv.slots ?? []).slice(0, 3).map((slot) => <a key={slot.id} className="chip" href={`/book?service=${sv.id}&mode=DIRECT`}>{slotFmt.format(new Date(slot.startsAt))}</a>)}
              {(sv.slots ?? []).length > 3 && <a className="chip" href={`/book?service=${sv.id}&mode=DIRECT`}>كل المواعيد</a>}</div>
            : <p className="note">{cta.note}</p>}
          {cta.href
            ? <p><a className="chip" href={cta.href}>{cta.label}</a></p>
            : state !== 'BOOKABLE' && l.phone ? <p><a className="chip" href={telHref(l.phone)}>{cta.label}</a></p> : null}
        </div>;
      })}
    </section>}

    <section className="result-card" style={{ marginTop: 16 }}>
      <h2>المكان على الخريطة</h2>
      {hasPoint ? <>
        <iframe className="clinic-map" title={`خريطة ${l.nameAr}`} src={osmEmbedUrl(lat as number, lng as number)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        <p className="note">الخريطة من OpenStreetMap. <a href={mapLink(lat as number, lng as number)} target="_blank" rel="noopener noreferrer">افتح الموقع في تطبيق الخرائط</a></p>
      </> : <>
        <p className="note">لم يُسجَّل الموقع الدقيق بعد. هذا بحث بالاسم والقرية في الخرائط.</p>
        <p><a className="chip" href={addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)} target="_blank" rel="noopener noreferrer">ابحث عن المكان في الخرائط</a></p>
      </>}
    </section>

    {/* A place that already belongs to a clinic has its own page, so there is nothing to claim. */}
    {!booking?.linked && <section className="result-card" id="claim" style={{ marginTop: 16 }}>
      <h2>هل هذا المكان ملكك؟</h2>
      <ClaimOwnerForm listingId={l.id} listingName={l.nameAr} />
    </section>}
  </main>;
}
