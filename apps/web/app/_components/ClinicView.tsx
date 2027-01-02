'use client';

import { useEffect, useMemo, useState } from 'react';
import { mediaBase } from '../_lib/media-base';
import { doctorProfileHref } from '../_lib/doctor-profile-model';
import { doctorName } from '../_lib/names';
import { track } from '../_lib/track';
import {
  WEEKDAYS_AR,
  addressMapLink,
  blockLabel,
  hoursForDay,
  joinAddress,
  mapLink,
  phoneDisplay,
  whatsappShareLink,
} from '../_lib/clinic';
import {
  FACILITY_TYPE_AR,
  arabicDigits,
  bookingCta,
  bookingState,
  catalogHeading,
  cairoWeekdayToday,
  facilityShape,
  facilityWord,
  formatPrice,
  groupItems,
  hoursToShow,
  offerValidity,
  servicePrice,
  servicesHeading,
} from '../_lib/facility';
import type { ClinicPageData } from '../_lib/facility-data';
import { BOOKING_MODE_AR } from '../_lib/labels';
import SiteHeader from './SiteHeader';
import Breadcrumbs from './Breadcrumbs';
import MapOnTap from './MapOnTap';
import { PlaceName } from '../_lib/place-name';
import LabRequestForm from './LabRequestForm';
import { sampleLabel, turnaroundLabel } from '@motobas/contracts';
import { WHATSAPP_TEMPLATE_DEFAULTS, renderWhatsappMessage, whatsappLink } from '@motobas/contracts';
import type { WhatsappTemplates } from '../_lib/whatsapp';

const CATEGORY_AR: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
const slotFmt = new Intl.DateTimeFormat('ar-EG', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Africa/Cairo',
});

/**
 * One facility's public page. The data arrives already rendered by the server, so the page is complete
 * for a visitor (and for Google) before any JavaScript runs; this component only adds the live touches:
 * the view counter and the share link.
 */
export default function ClinicView({
  clinic: c,
  pageUrl,
  whatsapp = WHATSAPP_TEMPLATE_DEFAULTS,
}: {
  clinic: ClinicPageData;
  pageUrl: string;
  /** «واتساب مباشر»: the words the button opens with, from the panel. */
  whatsapp?: WhatsappTemplates;
}) {
  const [today] = useState(() => cairoWeekdayToday());

  useEffect(() => {
    track({ type: 'PROVIDER_VIEW', organizationId: c.organization.id });
  }, [c.organization.id]);

  const facility = c.facility;
  // A suspended facility keeps its page and loses only the booking. An older API answer carries no field at all, and a
  // page that treated a missing field as "closed" would close every facility the moment this shipped.
  const acceptsBookings = c.acceptsBookings !== false;
  const shape = facilityShape(c.organization.type);
  // The word the page uses for the place itself. A laboratory's page must not tell a patient to "contact the clinic";
  // a clinic's own word is «العيادة», so its page reads exactly as it did before.
  const placeWord = facilityWord(c.organization.type);
  const shown = useMemo(() => hoursToShow(facility?.publishedHours, c.hours), [facility, c]);
  const todayHours = useMemo(() => hoursForDay(shown.rows, today), [shown, today]);
  const gallery = useMemo(() => {
    const uploaded = (c.facility?.photos ?? []).map((p) => ({ key: p.id, src: `${mediaBase}${p.url}` }));
    const linked = c.photoUrls.map((url) => ({ key: url, src: url }));
    return [...uploaded, ...linked];
  }, [c]);
  const items = facility?.items ?? [];
  const offers = facility?.offers ?? [];
  const shareText = `${c.organization.name} - ${c.name}، ${c.village.nameAr}\n${pageUrl}`;
  // «واتساب»: one tap opens a chat with this clinic, the message already naming the place, its section and its village —
  // so a clinic that answers WhatsApp gets a patient who does not have to explain where they found it. The number comes
  // from the branch's own record; a branch that named none, or switched the buttons off, gets no button.
  const specialtyAr = c.doctors.flatMap((d) => d.specialties)[0] ?? c.services[0]?.medicalService.category ?? '';
  const introMessage = renderWhatsappMessage(whatsapp.clinicIntro, {
    clinic: c.organization.name,
    branch: c.name,
    specialty: specialtyAr,
    village: c.village.nameAr,
    link: pageUrl,
  });
  const typeLabel = FACILITY_TYPE_AR[c.organization.type] ?? 'منشأة صحية';

  const catalog =
    items.length > 0 ? (
      <section id="catalog" className="result-card stack-card" key="catalog">
        <h2>{catalogHeading(shape).title}</h2>
        <p className="note">{catalogHeading(shape).hint}</p>
        {shape === 'TESTS' && (
          <LabRequestForm branchId={c.id} labName={c.organization.name} tests={items.filter((item) => item.isAvailable !== false)} />
        )}
        {groupItems(items).map((group) => (
          <div key={group.category ?? 'other'} className="catalog-group">
            {group.category && <h3>{group.category}</h3>}
            <div className="catalog-list">
              {group.items.map((item) => (
                <article className="catalog-item" key={item.id}>
                  <div className="catalog-main">
                    <strong>{item.nameAr}</strong>
                    {item.description && <p>{item.description}</p>}
                  </div>
                  <div className="catalog-side">
                    <span className="catalog-price">{formatPrice(item.price, item.currency)}</span>
                    <span className={`facility-badge${item.isAvailable ? ' ok' : ' off'}`}>
                      {item.isAvailable ? (shape === 'TESTS' ? 'متاح' : 'متوفر') : shape === 'TESTS' ? 'مش متاح' : 'غير متوفر'}
                    </span>
                    {/* «المعمل»: a test's sample and how long its result takes are the two things a patient asks before
                        he comes, so they are on the card and not in a note at the bottom of the page. */}
                    {shape === 'TESTS' && (
                      <span className="catalog-lab-facts">
                        {sampleLabel(item.sampleType)} · {turnaroundLabel(item.turnaroundHours)}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
      </section>
    ) : null;

  const services = (
    <section id="services" className="stack-card" key="services">
      <h2 className="clinic-section-title">{servicesHeading(shape).title}</h2>
      <p className="note">{servicesHeading(shape).hint}</p>
      <div className="results-list clinic-section-list">
        {c.services.length ? (
          c.services.map((s) => {
            // What the patient can do here, not what the facility meant to set up: a direct service with no published
            // slot is a phone call, never a booking form that cannot be sent.
            const state = bookingState(s);
            const cta = bookingCta(state, s.id);
            return (
              <article className="result-card" key={s.id}>
                <span className="result-type">{CATEGORY_AR[s.medicalService.category] ?? 'خدمة'}</span>
                <h2>
                  {s.medicalService.nameAr}
                  {s.doctor ? ` · د. ${doctorName(s.doctor.fullName)}` : ''}
                </h2>
                {s.medicalService.description && <p>{s.medicalService.description}</p>}
                <p>
                  <strong>السعر:</strong> {servicePrice(s.price, s.currency, Boolean(s.priceVerifiedAt))}
                </p>
                <p>
                  <strong>طريقة الحجز:</strong>{' '}
                  {s.bookingMode === 'CONTACT_ONLY' ? `تواصل مع ${placeWord}` : (BOOKING_MODE_AR[s.bookingMode] ?? s.bookingMode)}
                  {s.durationMinutes ? ` · مدة الكشف نحو ${arabicDigits(s.durationMinutes)} دقيقة` : ''}
                </p>
                {state === 'BOOKABLE' && s.nextSlotAt ? (
                  <p>
                    <strong>أقرب موعد:</strong> {slotFmt.format(new Date(s.nextSlotAt))}
                  </p>
                ) : (
                  <p className="note">{cta.note}</p>
                )}
                <div className="result-meta">
                  <span>
                    {s.onlinePaymentAvailable ? 'الحجز مجاني، والدفع نقدًا أو إلكترونيًا' : `الحجز مجاني، والدفع نقدًا في ${placeWord}`}
                  </span>
                  <div className="result-links">
                    {cta.href ? <a href={cta.href}>{cta.label}</a> : c.phone ? <a href={`tel:${c.phone}`}>{cta.label}</a> : null}
                    <a href={`/provider?id=${s.id}`}>تفاصيل الخدمة</a>
                  </div>
                </div>
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <h2>لا توجد خدمات متاحة للحجز الآن</h2>
            <p>المكان موجود في ميعاد، لكنه لم يُضف خدمات بعد أو لم تُفعّلها الإدارة.</p>
          </div>
        )}
      </div>
    </section>
  );

  // A day with no hours means two different things: the place published a schedule and is closed that day, or nobody
  // has recorded its hours at all. The design language names both («مقفول» / «مش معروف») and forbids a blank cell.
  const dayHours = (blocks: Array<{ opensAt: string; closesAt: string }>) =>
    blocks.length ? blocks.map(blockLabel).join('، ') : shown.source === 'published' ? 'مقفول' : 'مش معروف';

  return (
    <main className="shell search-page facility-page">
      <SiteHeader back={false} />
      <div data-clinic-breadcrumb>
        <Breadcrumbs
          items={[
            { label: 'الرئيسية', href: '/' },
            { label: 'ميعادك', href: '/directory' },
            { label: c.village.nameAr, href: `/directory/village/${encodeURIComponent(c.village.nameAr)}` },
            { label: c.organization.name },
          ]}
        />
      </div>
      <section className="clinic-head clinic-hero">
        {c.organization.logoUrl ? (
          <img className="clinic-logo" src={c.organization.logoUrl} alt={`شعار ${c.organization.name}`} width={76} height={76} />
        ) : null}
        <div className="place-head-main">
          <p className="eyebrow">{typeLabel} · موثّق من الإدارة</p>
          <h1 className="page-title">
            <PlaceName name={c.organization.name} />
          </h1>
          <p className="place-head-address">
            {c.name} · {c.village.nameAr}، مركز {c.village.district.nameAr}
          </p>
          {!acceptsBookings && <p className="place-head-status">المكان مش بيستقبل حجز إلكتروني حاليًا. كلمه على التليفون أو واتساب.</p>}
          {todayHours.length ? (
            <p className="place-head-status is-open">اليوم: {todayHours.map(blockLabel).join('، ')}</p>
          ) : shown.source === 'none' ? (
            <p className="place-head-status">مواعيد العمل اليوم: مش معروف. اتصل بالمكان قبل الذهاب.</p>
          ) : (
            <p className="place-head-status">مقفول اليوم. اتصل بالمكان قبل الذهاب.</p>
          )}
        </div>
        {/* The facility's page keeps the same one-lead-action shape as the place page: booking first, the rest quiet. */}
        <div className="place-actions">
          {/* A suspended facility keeps its page and loses only the booking: the lead action becomes the phone, and the
              line above it says why, so nobody thinks the place is closed or gone. */}
          {acceptsBookings && c.services.some((s) => ['BOOKABLE', 'REQUEST'].includes(bookingState(s))) && (
            <a className="btn btn-accent" href="#services">
              احجز
            </a>
          )}
          {!acceptsBookings &&
            (c.phone ? (
              <a className="btn btn-accent" href={`tel:${c.phone}`}>
                تواصل مع المكان
              </a>
            ) : c.whatsapp ? (
              <a className="btn btn-accent" href={whatsappLink(c.whatsapp, introMessage)} target="_blank" rel="noopener noreferrer">
                تواصل مع المكان
              </a>
            ) : null)}
          {items.length > 0 && (
            <a className="btn btn-ghost" href="#catalog">
              {shape === 'PRODUCTS' ? 'المنتجات' : 'الأقسام'}
            </a>
          )}
          {c.phone && (
            <a className="btn btn-ghost" href={`tel:${c.phone}`}>
              اتصل
            </a>
          )}
          {c.whatsapp && (
            <a
              className="btn btn-ghost"
              href={whatsappLink(c.whatsapp, introMessage)}
              target="_blank"
              rel="noopener noreferrer"
              data-clinic-whatsapp
            >
              واتساب
            </a>
          )}
          {/* A share sheet with no recipient is "share", not "message this clinic": the call and WhatsApp chips do that. */}
          <a className="btn btn-ghost" href={whatsappShareLink(shareText)} target="_blank" rel="noopener noreferrer">
            شارك
          </a>
        </div>
      </section>

      {gallery.length > 0 && (
        <section className="clinic-gallery" aria-label="صور المكان">
          {gallery.map((p) => (
            <img key={p.key} src={p.src} alt={`صورة من ${c.organization.name}`} loading="lazy" />
          ))}
        </section>
      )}

      {offers.length > 0 && (
        <section className="offer-strip" aria-label="عروض المكان">
          {offers.map((offer) => (
            <article className="offer-card" key={offer.id}>
              <span className="offer-badge">عرض</span>
              <strong>{offer.titleAr}</strong>
              {offer.details && <p>{offer.details}</p>}
              {offerValidity(offer) && <span className="note">{offerValidity(offer)}</span>}
            </article>
          ))}
        </section>
      )}

      {/* The design language's rhythm for a page: the title, then the thing the visitor came for (the services and
        their booking), then the secondary detail (hours and the address). The grid used to come first, so a
        patient had to scroll past the address to reach a bookable service. */}
      {shape === 'PRODUCTS' || shape === 'DEPARTMENTS' ? (
        <>
          {catalog}
          {services}
        </>
      ) : (
        <>
          {services}
          {catalog}
        </>
      )}

      <div className="clinic-grid stack">
        <section className="result-card">
          <h2>عن المكان</h2>
          {c.organization.description ? (
            <p className="pre-line">{c.organization.description}</p>
          ) : (
            <p className="note">لم يكتب المكان تعريفًا بنفسه بعد. والبيانات أعلاه مسجّلة من الإدارة.</p>
          )}
          <p>
            <strong>العنوان:</strong>{' '}
            {joinAddress([c.addressLine, c.village.nameAr, `مركز ${c.village.district.nameAr}`, c.village.district.governorate.nameAr])}
          </p>
          {c.directions && (
            <p>
              <strong>كيف تصل:</strong> {c.directions}
            </p>
          )}
          {c.phone && (
            <p className="ltr-inline">
              <strong>التليفون:</strong> <span dir="ltr">{phoneDisplay(c.phone)}</span>
            </p>
          )}
        </section>

        <section className="result-card">
          <h2>مواعيد العمل</h2>
          {shown.rows.length ? (
            <>
              <table className="clinic-hours">
                <tbody>
                  {WEEKDAYS_AR.map((day, idx) => {
                    const blocks = hoursForDay(shown.rows, idx);
                    return (
                      <tr key={day} className={idx === today ? 'today' : undefined}>
                        <th scope="row">{day}</th>
                        <td>{dayHours(blocks)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="note">
                {shown.source === 'published'
                  ? 'هذه المواعيد منشورة للحجز، وتُحدَّث تلقائيًا عند تغيير المكان لجدول عمله.'
                  : 'هذه المواعيد سجّلها المكان. وإذا تغيّر الموعد في يوم عطلة أو عيد، فاتصل به قبل الذهاب.'}
              </p>
            </>
          ) : (
            <p className="note">لم يسجّل المكان مواعيد عمله بعد. اتصل به لمعرفة الموعد.</p>
          )}
        </section>
      </div>

      <section className="result-card stack-card">
        <h2>مكان {typeLabel === 'عيادة' || typeLabel === 'عيادة فردية' ? 'العيادة' : 'المكان'}</h2>
        {c.latitude !== null && c.longitude !== null ? (
          <>
            <MapOnTap
              latitude={c.latitude}
              longitude={c.longitude}
              name={c.organization.name}
              address={[c.addressLine, c.village.nameAr].filter(Boolean).join('، ')}
            />
            <p className="note">
              الخريطة من خرائط الشارع المفتوح.{' '}
              <a href={mapLink(c.latitude, c.longitude)} target="_blank" rel="noopener noreferrer">
                افتح الموقع في تطبيق الخرائط
              </a>
            </p>
          </>
        ) : (
          <>
            <p className="note">لم يحدد المكان موقعه على الخريطة بدقة بعد.</p>
            <p>
              <a
                className="chip"
                href={addressMapLink(c.organization.name, c.addressLine, c.village.nameAr)}
                target="_blank"
                rel="noopener noreferrer"
              >
                ابحث عن العنوان في الخرائط
              </a>
            </p>
          </>
        )}
      </section>

      {c.doctors.length > 0 && (
        <section className="stack-card">
          <h2 className="clinic-section-title">الأطباء</h2>
          <div className="results-list">
            {c.doctors.map((d) => (
              <article className="result-card" key={d.id}>
                <h2 className="clinic-doctor-name">د. {doctorName(d.fullName)}</h2>
                {d.publicProfileEnabled && (
                  <a className="btn btn-ghost" href={doctorProfileHref(d.id)}>
                    صفحة د. {doctorName(d.fullName)}
                  </a>
                )}
                {d.specialties.length > 0 && <p className="result-type">{d.specialties.join('، ')}</p>}
                {d.professionalBio ? <p>{d.professionalBio}</p> : <p className="note">لم يكتب الطبيب نبذة عنه بعد.</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* The clinic's own page is where its staff land, so the door back to the staff screens lives here too. */}
      <p className="note staff-door">
        <a href="/staff">دخول الموظفين</a>
      </p>
    </main>
  );
}
