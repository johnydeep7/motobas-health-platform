'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../../_lib/api-base';
import { track } from '../../_lib/track';
import { WEEKDAYS_AR, addressMapLink, cairoWeekday, formatClock, mapLink, osmEmbedUrl, phoneIsMobile, phoneLocal, phoneTel, phoneWa, whatsappShareLink } from '../../_lib/clinic';

type BookSlot = { id: string; startsAt: string; remaining: number };
type BookService = { id: string; name: string; doctor: string | null; branch: string; bookingMode: string; price: number | null; currency: string; durationMinutes: number | null; slots: BookSlot[] };
type Booking = { linked: boolean; organization?: { id: string; name: string; verification: string }; services: BookService[] };

type HoursWindow = { opensAt: string; closesAt: string; endsNextDay?: boolean };
type DayHours = { weekday: number; closed: boolean; windows: HoursWindow[] };
/** checkedAt is the day the hours were last read at their published source; null when nobody published any. */
type Hours = { note: string | null; checkedAt: string | null; days: DayHours[] } | null;

type Listing = { id: string; kind: string; nameAr: string; specialtyAr: string; villageNameAr: string; addressText: string | null; latitude?: number | null; longitude?: number | null; phone: string | null; verification: 'VERIFIED' | 'UNVERIFIED'; hours?: Hours };

const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
const telHref = phoneTel;
const isMobile = phoneIsMobile;
const waHref = phoneWa;
/** Egyptian numbers are shown in the local 01xxxxxxxxx form people actually dial. */
const shownPhone = phoneLocal;
const slotFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** A period that closes after midnight (a pharmacy open 08:00-01:00) is said out loud, so nobody reads it as a typo. */
const hoursLabel = (w: HoursWindow) => `${formatClock(w.opensAt)} إلى ${formatClock(w.closesAt)}${w.endsNextDay ? ' (بعد نص الليل)' : ''}`;
const readDate = (iso: string) => new Date(`${iso}T12:00:00+02:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

/** One page per directory place: everything we know, how to reach it, and what the visitor can do next. */
export default function PlacePage() {
  const [l, setL] = useState<Listing | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [href, setHref] = useState('');

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    setHref(window.location.href);
    if (!id) { setState('missing'); return; }
    void fetch(`${apiBase}/directory/listings`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) { setState('missing'); return; }
        const data = (await r.json()) as { bySpecialty: Record<string, Listing[]> };
        const found = Object.values(data.bySpecialty ?? {}).flat().find((x) => x.id === id);
        if (!found) { setState('missing'); return; }
        setL(found); setState('ok');
        void fetch(`${apiBase}/directory/listings/${encodeURIComponent(id)}/booking`, { cache: 'no-store' })
          .then(async (r) => { if (r.ok) setBooking((await r.json()) as Booking); }).catch(() => undefined);
      })
      .catch(() => setState('missing'));
  }, []);

  const hasPoint = !!l && typeof l.latitude === 'number' && typeof l.longitude === 'number';
  const unverified = !!l && l.verification !== 'VERIFIED';
  const today = cairoWeekday();
  const shareText = l ? `${l.nameAr} - ${l.villageNameAr}${l.phone ? `\nتليفون: ${shownPhone(l.phone)}` : ''}\n${href}` : '';

  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">دليل الأماكن</a><span>تفاصيل المكان</span></nav></header>
    {state === 'loading' && <p className="manage-message" style={{ marginTop: 24 }}>جاري التحميل...</p>}
    {state === 'missing' && <section className="manage-panel"><p className="eyebrow">تفاصيل المكان</p><h1>الصفحة دي مش متاحة</h1><p className="intro">المكان ده مش موجود في الدليل أو اتشال.</p><a className="cta cta-brand" style={{ color: '#fff' }} href="/directory">ارجع لدليل الأماكن</a></section>}
    {l && <>
      <section className="clinic-head">
        <div style={{ flex: 1, minWidth: 220 }}>
          <p className="eyebrow">{KIND_AR[l.kind] ?? 'مكان طبي'} · {l.specialtyAr}</p>
          <h1 style={{ margin: '2px 0 4px' }}>{l.nameAr}</h1>
          <p style={{ margin: 0, color: 'var(--muted)' }}>{l.villageNameAr}{l.addressText ? ` · ${l.addressText}` : ''}</p>
          {unverified && <p style={{ margin: '8px 0 0' }}><span className="badge-unverified">لسه بيتأكد</span></p>}
        </div>
        <div className="chips" style={{ margin: 0 }}>
          {l.phone && <a className="chip on" href={telHref(l.phone)} onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id })}>اتصل</a>}
          {l.phone && isMobile(l.phone) && <a className="chip" href={waHref(l.phone)} target="_blank" rel="noopener noreferrer" onClick={() => track({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id })}>واتساب</a>}
          <a className="chip" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">شارك</a>
        </div>
      </section>

      <div className="clinic-grid" style={{ marginTop: 16 }}>
        <section className="result-card">
          <h2>البيانات</h2>
          <p><strong>النوع:</strong> {KIND_AR[l.kind] ?? l.kind}</p>
          <p><strong>التخصص:</strong> {l.specialtyAr}</p>
          <p><strong>القرية أو البلد:</strong> {l.villageNameAr}</p>
          <p><strong>العنوان:</strong> {l.addressText ?? 'مفيش عنوان منشور لحد دلوقتي'}</p>
          <p><strong>التليفون:</strong> {l.phone ? <span dir="ltr">{shownPhone(l.phone)}</span> : 'مفيش تليفون منشور'}</p>
          {unverified && <p className="note">البيانات دي اتجمعت من مصدر عام ولسه حدش أكدها بالتليفون. اتصل وأكد قبل ما تروح.</p>}
        </section>

        <section className="result-card">
          <h2>تعمل إيه لو محتاج خدمة أو ميعاد؟</h2>
          <ol style={{ paddingInlineStart: 20, lineHeight: 1.9 }}>
            <li>{l.phone ? <>اتصل على <a href={telHref(l.phone)} dir="ltr">{shownPhone(l.phone)}</a> واسأل عن المواعيد والسعر.</> : 'مفيش رقم منشور للمكان ده. اسأل في المنطقة أو دوّر على العنوان في الخريطة.'}</li>
            <li>{booking?.linked && booking.services.some((sv) => sv.slots.length)
              ? 'الحجز أونلاين متاح تحت في «الخدمات المتاحة للحجز»: اختار الميعاد وكمّل بياناتك.'
              : <>الحجز أونلاين مش متاح للمكان ده لسه. لو عايز حجز بميعاد، شوف <a href={`/search?q=${encodeURIComponent(l.specialtyAr)}`}>الخدمات المتاحة للحجز في {l.specialtyAr}</a>.</>}</li>
            <li>قبل ما تروح تأكد إنه فاتح النهاردة، وخد معاك أي تحاليل أو أشعة قديمة.</li>
          </ol>
        </section>
      </div>

      <section className="result-card" style={{ marginTop: 16 }}>
        <h2>مواعيد العمل</h2>
        {l.hours ? <>
          <table className="clinic-hours"><tbody>
            {WEEKDAYS_AR.map((day, idx) => {
              const d = l.hours?.days.find((x) => x.weekday === idx);
              const label = !d || (!d.closed && !d.windows.length) ? 'مش معروف' : d.closed ? 'مقفول' : d.windows.map(hoursLabel).join('، ');
              return <tr key={day} className={idx === today ? 'today' : undefined}>
                <th scope="row">{day}</th>
                <td>{label}</td>
              </tr>;
            })}
          </tbody></table>
          {l.hours.note && <p className="note">{l.hours.note}</p>}
          <p className="note">المواعيد دي منشورة في مصدر عام{l.hours.checkedAt ? `، اتقرت آخر مرة ${readDate(l.hours.checkedAt)}` : ''}، وممكن تتغير في الأعياد أو الطوارئ. كلم المكان قبل ما تروح.</p>
        </> : <p className="note">مواعيد العمل مش منشورة للمكان ده. اتصل واسأل قبل ما تروح.</p>}
      </section>

      {booking?.linked && booking.services.length > 0 && <section className="result-card" style={{ marginTop: 16 }}>
        <h2>الخدمات المتاحة للحجز</h2>
        <p className="note">الحجز بيتم مع {booking.organization?.name} نفسها، ولو الميعاد متاح بيتأكد على طول.</p>
        {booking.services.map((sv) => <div key={sv.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
          <p><strong>{sv.name}</strong>{sv.doctor ? ` · د. ${sv.doctor}` : ''}{sv.price !== null ? ` · ${sv.price} ${sv.currency}` : ''}{sv.durationMinutes ? ` · ${sv.durationMinutes} دقيقة` : ''}</p>
          {sv.slots.length
            ? <div className="chips">{sv.slots.map((slot) => <a key={slot.id} className="chip" href={`/book?service=${sv.id}&mode=${sv.bookingMode === 'DIRECT' ? 'DIRECT' : 'REQUEST'}`}>{slotFmt.format(new Date(slot.startsAt))}</a>)}</div>
            : <p className="note">{sv.bookingMode === 'DIRECT' ? 'مفيش مواعيد فاضية في الـ14 يوم الجاية.' : 'طلب حجز: العيادة هتتصل بيك تأكد الميعاد.'}</p>}
          {sv.bookingMode !== 'DIRECT' && <p><a className="chip" href={`/book?service=${sv.id}&mode=REQUEST`}>اطلب حجز</a></p>}
        </div>)}
      </section>}

      <section className="result-card" style={{ marginTop: 16 }}>
        <h2>المكان على الخريطة</h2>
        {hasPoint ? <>
          <iframe className="clinic-map" title={`خريطة ${l.nameAr}`} src={osmEmbedUrl(l.latitude as number, l.longitude as number)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          <p className="note">الخريطة من OpenStreetMap. <a href={mapLink(l.latitude as number, l.longitude as number)} target="_blank" rel="noopener noreferrer">افتح الموقع في تطبيق الخرايط</a></p>
        </> : <>
          <p className="note">الموقع بالظبط لسه ما اتسجلش. ده بحث عن الاسم والقرية في الخرايط.</p>
          <p><a className="chip" href={addressMapLink(l.nameAr, l.addressText ?? '', l.villageNameAr)} target="_blank" rel="noopener noreferrer">دوّر على المكان في الخرايط</a></p>
        </>}
      </section>
    </>}
  </main>;
}
