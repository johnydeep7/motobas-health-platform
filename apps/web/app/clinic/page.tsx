'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { track } from '../_lib/track';
import { WEEKDAYS_AR, addressMapLink, blockLabel, hoursForDay, mapLink, osmEmbedUrl, whatsappShareLink } from '../_lib/clinic';
import { FACILITY_TYPE_AR, catalogHeading, cairoWeekdayToday, facilityShape, formatPrice, groupItems, hoursToShow, offerValidity, servicesHeading } from '../_lib/facility';

type HourBlock = { weekday: number; opensAt: string; closesAt: string };
type ClinicService = {
  id: string; bookingMode: string; durationMinutes: number | null; price: string | number | null; currency: string | null;
  nextSlotAt: string | null; onlinePaymentAvailable: boolean;
  medicalService: { nameAr: string; category: string; description: string | null };
  doctor: { id: string; fullName: string } | null;
};
type FacilityItem = { id: string; nameAr: string; description: string | null; categoryAr: string | null; price: number | null; currency: string; isAvailable: boolean };
type FacilityOffer = { id: string; titleAr: string; details: string | null; startsOn: string | null; endsOn: string | null };
type Facility = {
  shape: string;
  photos: { id: string; url: string }[];
  items: FacilityItem[];
  offers: FacilityOffer[];
  publishedHours: HourBlock[];
  hasPublishedSchedule: boolean;
};
type Clinic = {
  id: string; name: string; addressLine: string; phone: string | null; directions: string | null;
  latitude: number | null; longitude: number | null; photoUrls: string[];
  village: { nameAr: string; district: { nameAr: string; governorate: { nameAr: string } } };
  organization: { id: string; name: string; type: string; description: string | null; logoUrl: string | null; verifiedAt: string | null };
  hours: HourBlock[];
  doctors: { id: string; fullName: string; professionalBio: string | null; specialties: string[] }[];
  services: ClinicService[];
  facility?: Facility;
};

const CATEGORY_AR: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
const MODE_AR: Record<string, string> = { DIRECT: 'حجز مباشر بميعاد', REQUEST: 'طلب حجز يأكده الاستقبال', CONTACT_ONLY: 'تواصل مع العيادة' };
const slotFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

export default function ClinicPage() {
  const [c, setC] = useState<Clinic | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [href, setHref] = useState('');
  const [today] = useState(() => cairoWeekdayToday());

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    setHref(window.location.href);
    if (!id) { setState('missing'); return; }
    void fetch(`${apiBase}/directory/clinics/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) { setState('missing'); return; }
        const data = (await r.json()) as Clinic;
        setC(data); setState('ok');
        track({ type: 'PROVIDER_VIEW', organizationId: data.organization.id });
      })
      .catch(() => setState('missing'));
  }, []);

  const facility = c?.facility;
  const shape = facilityShape(c?.organization.type);
  const shown = useMemo(() => hoursToShow(facility?.publishedHours, c?.hours), [facility, c]);
  const todayHours = useMemo(() => hoursForDay(shown.rows, today), [shown, today]);
  const gallery = useMemo(() => {
    if (!c) return [] as { key: string; src: string }[];
    const uploaded = (c.facility?.photos ?? []).map((p) => ({ key: p.id, src: `${apiBase}${p.url}` }));
    const linked = c.photoUrls.map((url) => ({ key: url, src: url }));
    return [...uploaded, ...linked];
  }, [c]);
  const items = facility?.items ?? [];
  const offers = facility?.offers ?? [];
  const shareText = c ? `${c.organization.name} - ${c.name}، ${c.village.nameAr}\n${href}` : '';
  const typeLabel = c ? (FACILITY_TYPE_AR[c.organization.type] ?? 'منشأة صحية') : '';

  const jsonLd = c ? JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'MedicalClinic',
    name: c.organization.name,
    ...(c.organization.logoUrl ? { logo: c.organization.logoUrl } : {}),
    ...(c.organization.description ? { description: c.organization.description } : {}),
    ...(c.phone ? { telephone: c.phone } : {}),
    address: { '@type': 'PostalAddress', streetAddress: c.addressLine, addressLocality: c.village.nameAr, addressRegion: c.village.district.nameAr, addressCountry: 'EG' },
    ...(c.latitude !== null && c.longitude !== null ? { geo: { '@type': 'GeoCoordinates', latitude: c.latitude, longitude: c.longitude } } : {}),
    ...(shown.rows.length ? { openingHoursSpecification: shown.rows.map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][h.weekday]}`, opens: h.opensAt, closes: h.closesAt })) } : {}),
  }) : '';

  const catalog = items.length > 0 ? <section id="catalog" className="result-card" style={{ marginTop: 16 }} key="catalog">
    <h2>{catalogHeading(shape).title}</h2>
    <p className="note">{catalogHeading(shape).hint}</p>
    {groupItems(items).map((group) => <div key={group.category ?? 'other'} className="catalog-group">
      {group.category && <h3>{group.category}</h3>}
      <div className="catalog-list">{group.items.map((item) => <article className="catalog-item" key={item.id}>
        <div className="catalog-main">
          <strong>{item.nameAr}</strong>
          {item.description && <p>{item.description}</p>}
        </div>
        <div className="catalog-side">
          <span className="catalog-price">{formatPrice(item.price, item.currency)}</span>
          <span className={`facility-badge${item.isAvailable ? ' ok' : ' off'}`}>{item.isAvailable ? 'متوفر' : 'غير متوفر'}</span>
        </div>
      </article>)}</div>
    </div>)}
  </section> : null;

  const services = <section id="services" style={{ marginTop: 16 }} key="services">
    <h2 style={{ fontSize: 24 }}>{servicesHeading(shape).title}</h2>
    <p className="note">{servicesHeading(shape).hint}</p>
    <div className="results-list" style={{ marginTop: 10 }}>
      {c && c.services.length ? c.services.map((s) => <article className="result-card" key={s.id}>
        <span className="result-type">{CATEGORY_AR[s.medicalService.category] ?? 'خدمة'}</span>
        <h2>{s.medicalService.nameAr}{s.doctor ? ` · د. ${s.doctor.fullName}` : ''}</h2>
        {s.medicalService.description && <p>{s.medicalService.description}</p>}
        <p><strong>السعر:</strong> {s.price !== null ? `${s.price} جنيه (اتأكدنا منه مع العيادة)` : 'مش مؤكد عندنا. اسأل العيادة قبل ما تروح.'}</p>
        <p><strong>طريقة الحجز:</strong> {MODE_AR[s.bookingMode] ?? s.bookingMode}{s.durationMinutes ? ` · الكشف حوالي ${s.durationMinutes} دقيقة` : ''}</p>
        {s.bookingMode === 'DIRECT' && <p><strong>أقرب ميعاد:</strong> {s.nextSlotAt ? slotFmt.format(new Date(s.nextSlotAt)) : 'مفيش مواعيد فاضية دلوقتي'}</p>}
        <div className="result-meta">
          <span>{s.onlinePaymentAvailable ? 'الحجز مجاني، والدفع كاش أو أونلاين' : 'الحجز مجاني، والدفع كاش في العيادة'}</span>
          <div className="result-links">
            {s.bookingMode !== 'CONTACT_ONLY' && <a href={`/book?service=${s.id}&mode=${s.bookingMode}`}>احجز</a>}
            <a href={`/provider?id=${s.id}`}>تفاصيل الخدمة</a>
          </div>
        </div>
      </article>) : <div className="empty-state"><h2>مفيش خدمات متاحة للحجز دلوقتي</h2><p>المكان موجود في الدليل، لكن لسه ما ضافش خدمات أو الإدارة ما فعّلتهمش.</p></div>}
    </div>
  </section>;

  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">دليل الأماكن</a><a href="/trust">التوثيق والتقييمات</a></nav></header>
    {state === 'loading' && <p className="manage-message" style={{ marginTop: 24 }}>جاري التحميل...</p>}
    {state === 'missing' && <section className="manage-panel"><p className="eyebrow">بيانات المكان</p><h1>الصفحة دي مش متاحة</h1><p className="intro">المكان ده مش موجود أو مش منشور دلوقتي. جرّب تدور عليه من البحث.</p><a className="cta cta-brand" style={{ color: '#fff' }} href="/search">ابحث في الخدمات المتاحة</a></section>}
    {c && <>
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} /> : null}
      <section className="clinic-head">
        {c.organization.logoUrl
          ? <img className="clinic-logo" src={c.organization.logoUrl} alt={`شعار ${c.organization.name}`} width={76} height={76} />
          : null}
        <div style={{ flex: 1, minWidth: 220 }}>
          <p className="eyebrow">{typeLabel} · موثّق من الإدارة</p>
          <h1 style={{ margin: '2px 0 4px' }}>{c.organization.name}</h1>
          <p style={{ margin: 0, color: 'var(--muted)' }}>{c.name} · {c.village.nameAr}، مركز {c.village.district.nameAr}</p>
          {todayHours.length
            ? <p style={{ margin: '6px 0 0', fontWeight: 700, color: 'var(--brand)' }}>النهاردة: {todayHours.map(blockLabel).join('، ')}</p>
            : shown.source === 'none'
              ? <p style={{ margin: '6px 0 0', color: 'var(--muted)' }}>مواعيد العمل النهاردة مش مسجلة. كلم المكان قبل ما تروح.</p>
              : <p style={{ margin: '6px 0 0', color: 'var(--muted)' }}>النهاردة مش من ضمن أيام العمل المسجلة. كلم المكان قبل ما تروح.</p>}
        </div>
        <div className="chips" style={{ margin: 0 }}>
          {c.services.some((s) => s.bookingMode !== 'CONTACT_ONLY') && <a className="chip on" href="#services">احجز</a>}
          {items.length > 0 && <a className="chip" href="#catalog">{shape === 'PRODUCTS' ? 'المنتجات' : 'الأقسام'}</a>}
          {c.phone && <a className="chip" href={`tel:${c.phone}`}>اتصل</a>}
          <a className="chip" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">ابعت على واتساب</a>
        </div>
      </section>

      {gallery.length > 0 && <section className="clinic-gallery" aria-label="صور المكان">
        {gallery.map((p) => <img key={p.key} src={p.src} alt={`صورة من ${c.organization.name}`} loading="lazy" />)}
      </section>}

      {offers.length > 0 && <section className="offer-strip" aria-label="عروض المكان">
        {offers.map((offer) => <article className="offer-card" key={offer.id}>
          <span className="offer-badge">عرض</span>
          <strong>{offer.titleAr}</strong>
          {offer.details && <p>{offer.details}</p>}
          {offerValidity(offer) && <span className="note">{offerValidity(offer)}</span>}
        </article>)}
      </section>}

      <div className="clinic-grid" style={{ marginTop: 16 }}>
        <section className="result-card">
          <h2>عن المكان</h2>
          {c.organization.description
            ? <p style={{ whiteSpace: 'pre-line' }}>{c.organization.description}</p>
            : <p className="note">المكان لسه ما كتبش تعريف بنفسه. البيانات اللي فوق مسجلة من الإدارة.</p>}
          <p><strong>العنوان:</strong> {c.addressLine}، {c.village.nameAr}، مركز {c.village.district.nameAr}، {c.village.district.governorate.nameAr}</p>
          {c.directions && <p><strong>إزاي توصل:</strong> {c.directions}</p>}
          {c.phone && <p dir="ltr" style={{ textAlign: 'right' }}><strong>التليفون:</strong> {c.phone}</p>}
        </section>

        <section className="result-card">
          <h2>مواعيد العمل</h2>
          {shown.rows.length ? <>
            <table className="clinic-hours"><tbody>
              {WEEKDAYS_AR.map((day, idx) => {
                const blocks = hoursForDay(shown.rows, idx);
                return <tr key={day} className={idx === today ? 'today' : undefined}>
                  <th scope="row">{day}</th>
                  <td>{blocks.length ? blocks.map(blockLabel).join('، ') : 'مش مسجل'}</td>
                </tr>;
              })}
            </tbody></table>
            <p className="note">{shown.source === 'published'
              ? 'المواعيد دي هي المواعيد المنشورة للحجز، وبتتحدّث لوحدها لما المكان يغيّر جدول العمل.'
              : 'المواعيد دي سجلها المكان. لو حصل تغيير في يوم عطلة أو عيد، كلمهم قبل ما تروح.'}</p>
          </> : <p className="note">المكان لسه ما سجلش مواعيد العمل. كلمه تعرف الميعاد.</p>}
        </section>
      </div>

      {shape === 'PRODUCTS' || shape === 'DEPARTMENTS' ? <>{catalog}{services}</> : <>{services}{catalog}</>}

      <section className="result-card" style={{ marginTop: 16 }}>
        <h2>مكان {typeLabel === 'عيادة' || typeLabel === 'عيادة فردية' ? 'العيادة' : 'المكان'}</h2>
        {c.latitude !== null && c.longitude !== null ? <>
          <iframe className="clinic-map" title={`خريطة ${c.organization.name}`} src={osmEmbedUrl(c.latitude, c.longitude)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          <p className="note">الخريطة من OpenStreetMap. <a href={mapLink(c.latitude, c.longitude)} target="_blank" rel="noopener noreferrer">افتح الموقع في تطبيق الخرايط</a></p>
        </> : <>
          <p className="note">المكان لسه ما حددش موقعه على الخريطة بدقة.</p>
          <p><a className="chip" href={addressMapLink(c.organization.name, c.addressLine, c.village.nameAr)} target="_blank" rel="noopener noreferrer">دوّر على العنوان في الخرايط</a></p>
        </>}
      </section>

      {c.doctors.length > 0 && <section style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: 24 }}>الأطباء</h2>
        <div className="results-list">
          {c.doctors.map((d) => <article className="result-card" key={d.id}>
            <h2 style={{ marginTop: 0 }}>د. {d.fullName}</h2>
            {d.specialties.length > 0 && <p className="result-type">{d.specialties.join('، ')}</p>}
            {d.professionalBio ? <p>{d.professionalBio}</p> : <p className="note">الطبيب لسه ما كتبش نبذة عنه.</p>}
          </article>)}
        </div>
      </section>}
    </>}
  </main>;
}
