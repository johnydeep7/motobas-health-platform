'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { track } from '../_lib/track';
import { WEEKDAYS_AR, addressMapLink, blockLabel, hoursForDay, joinAddress, mapLink, osmEmbedUrl, whatsappShareLink } from '../_lib/clinic';
import { FACILITY_TYPE_AR, bookingCta, bookingState, catalogHeading, cairoWeekdayToday, facilityShape, formatPrice, groupItems, hoursToShow, offerValidity, servicesHeading } from '../_lib/facility';
import type { ClinicPageData } from '../_lib/facility-data';

const CATEGORY_AR: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
const MODE_AR: Record<string, string> = { DIRECT: 'حجز مباشر بميعاد', REQUEST: 'طلب حجز يأكده الاستقبال', CONTACT_ONLY: 'تواصل مع العيادة' };
const slotFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

/**
 * One facility's public page. The data arrives already rendered by the server, so the page is complete
 * for a visitor (and for Google) before any JavaScript runs; this component only adds the live touches:
 * the view counter and the share link.
 */
export default function ClinicView({ clinic: c, pageUrl }: { clinic: ClinicPageData; pageUrl: string }) {
  const [today] = useState(() => cairoWeekdayToday());

  useEffect(() => {
    track({ type: 'PROVIDER_VIEW', organizationId: c.organization.id });
  }, [c.organization.id]);

  const facility = c.facility;
  const shape = facilityShape(c.organization.type);
  const shown = useMemo(() => hoursToShow(facility?.publishedHours, c.hours), [facility, c]);
  const todayHours = useMemo(() => hoursForDay(shown.rows, today), [shown, today]);
  const gallery = useMemo(() => {
    const uploaded = (c.facility?.photos ?? []).map((p) => ({ key: p.id, src: `${apiBase}${p.url}` }));
    const linked = c.photoUrls.map((url) => ({ key: url, src: url }));
    return [...uploaded, ...linked];
  }, [c]);
  const items = facility?.items ?? [];
  const offers = facility?.offers ?? [];
  const shareText = `${c.organization.name} - ${c.name}، ${c.village.nameAr}\n${pageUrl}`;
  const typeLabel = FACILITY_TYPE_AR[c.organization.type] ?? 'منشأة صحية';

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
      {c.services.length ? c.services.map((s) => {
        // What the patient can do here, not what the facility meant to set up: a direct service with no published
        // slot is a phone call, never a booking form that cannot be sent.
        const state = bookingState(s);
        const cta = bookingCta(state, s.id);
        return <article className="result-card" key={s.id}>
        <span className="result-type">{CATEGORY_AR[s.medicalService.category] ?? 'خدمة'}</span>
        <h2>{s.medicalService.nameAr}{s.doctor ? ` · د. ${s.doctor.fullName}` : ''}</h2>
        {s.medicalService.description && <p>{s.medicalService.description}</p>}
        <p><strong>السعر:</strong> {s.price !== null ? `${s.price} جنيه (اتأكدنا منه مع العيادة)` : 'مش مؤكد عندنا. اسأل العيادة قبل ما تروح.'}</p>
        <p><strong>طريقة الحجز:</strong> {MODE_AR[s.bookingMode] ?? s.bookingMode}{s.durationMinutes ? ` · الكشف حوالي ${s.durationMinutes} دقيقة` : ''}</p>
        {state === 'BOOKABLE' && s.nextSlotAt ? <p><strong>أقرب ميعاد:</strong> {slotFmt.format(new Date(s.nextSlotAt))}</p> : <p className="note">{cta.note}</p>}
        <div className="result-meta">
          <span>{s.onlinePaymentAvailable ? 'الحجز مجاني، والدفع كاش أو أونلاين' : 'الحجز مجاني، والدفع كاش في العيادة'}</span>
          <div className="result-links">
            {cta.href ? <a href={cta.href}>{cta.label}</a> : c.phone ? <a href={`tel:${c.phone}`}>{cta.label}</a> : null}
            <a href={`/provider?id=${s.id}`}>تفاصيل الخدمة</a>
          </div>
        </div>
      </article>; }) : <div className="empty-state"><h2>مفيش خدمات متاحة للحجز دلوقتي</h2><p>المكان موجود في الدليل، لكن لسه ما ضافش خدمات أو الإدارة ما فعّلتهمش.</p></div>}
    </div>
  </section>;

  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">دليل الأماكن</a><a href="/trust">التوثيق والتقييمات</a></nav></header>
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
        {c.services.some((s) => ['BOOKABLE', 'REQUEST'].includes(bookingState(s))) && <a className="chip on" href="#services">احجز</a>}
        {items.length > 0 && <a className="chip" href="#catalog">{shape === 'PRODUCTS' ? 'المنتجات' : 'الأقسام'}</a>}
        {c.phone && <a className="chip" href={`tel:${c.phone}`}>اتصل</a>}
        {/* A share sheet with no recipient is "share", not "message this clinic": the call and WhatsApp chips do that. */}
        <a className="chip" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">شارك</a>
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
        <p><strong>العنوان:</strong> {joinAddress([c.addressLine, c.village.nameAr, `مركز ${c.village.district.nameAr}`, c.village.district.governorate.nameAr])}</p>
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

    {/* The clinic's own page is where its staff land, so the door back to the staff screens lives here too. */}
    <p className="note staff-door"><a href="/staff">دخول الموظفين</a></p>
  </main>;
}
