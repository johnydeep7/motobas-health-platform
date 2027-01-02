'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { track } from '../_lib/track';
import { addressMapLink, blockLabel, cairoWeekday, hoursForDay, mapLink } from '../_lib/clinic';
import { bookingCta, bookingState, facilityWord, servicePrice } from '../_lib/facility';
import SiteHeader from '../_components/SiteHeader';
import { doctorName } from '../_lib/names';

type HourBlock = { weekday: number; opensAt: string; closesAt: string };
type Detail = {
  id: string;
  bookingMode: string;
  /** BOOKABLE, REQUEST, CONTACT_ONLY or NO_SLOTS, as the API works it out for the patient. */
  bookingState?: string;
  durationMinutes: number | null;
  homeCollectionAvailable: boolean;
  preparationInstructions: string | null;
  onlinePaymentAvailable?: boolean;
  price: string | number | null;
  currency: string | null;
  priceVerifiedAt?: string | null;
  nextSlotAt: string | null;
  medicalService: { nameAr: string; category: string; description: string | null };
  branch: {
    id: string;
    name: string;
    addressLine: string;
    phone: string | null;
    directions: string | null;
    organizationId: string;
    latitude: number | null;
    longitude: number | null;
    photoUrls: string[];
    hours: HourBlock[];
    village: { nameAr: string; district: { nameAr: string } };
    organization: { name: string; type: string; description: string | null; logoUrl: string | null };
  };
  doctor: { fullName: string; professionalBio: string | null; specialties: { specialty: { nameAr: string } }[] } | null;
};
const fmt = new Intl.DateTimeFormat('ar-EG', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Africa/Cairo',
});

export default function ProviderPage() {
  const [d, setD] = useState<Detail | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [href, setHref] = useState('');
  const [today] = useState(() => cairoWeekday());
  // A laboratory's service page must not say «العيادة». A clinic's word is «العيادة», so its page is unchanged.
  const word = d ? facilityWord(d.branch.organization.type) : 'العيادة';
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    setHref(window.location.href);
    if (!id) {
      setState('missing');
      return;
    }
    void fetch(`${apiBase}/directory/services/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async (r) => {
        if (r.ok) {
          const data = (await r.json()) as Detail;
          setD(data);
          setState('ok');
          track({ type: 'PROVIDER_VIEW', organizationId: data.branch.organizationId });
        } else setState('missing');
      })
      .catch(() => setState('missing'));
  }, []);
  const todayHours = d ? hoursForDay(d.branch.hours, today) : [];
  return (
    <main className="shell manage-page">
      <SiteHeader />
      {state === 'loading' && <p className="loading-note">لحظة، بنجيب بيانات الخدمة...</p>}
      {state === 'missing' && (
        <div className="empty-state" role="status">
          <h2>الخدمة دي مش موجودة أو مش متاحة دلوقتي</h2>
          <p>قد يكون الرابط قديمًا أو أُزيلت الخدمة.</p>
          <p>
            <a className="btn btn-brand" href="/search">
              ارجع للبحث
            </a>
          </p>
        </div>
      )}
      {d && (
        <section className="manage-panel service-page">
          <p className="eyebrow">{d.branch.organization.name} · موثّق من الإدارة</p>
          <h1 className="page-title">{d.medicalService.nameAr}</h1>
          {d.doctor && (
            <p>
              <strong>د. {doctorName(d.doctor.fullName)}</strong> · {d.doctor.specialties.map((x) => x.specialty.nameAr).join('، ')}
            </p>
          )}
          {d.doctor?.professionalBio && <p>{d.doctor.professionalBio}</p>}
          {d.medicalService.description && <p>{d.medicalService.description}</p>}
          <div className="booking-summary">
            <p>
              <strong>المكان:</strong> {d.branch.name}، {d.branch.addressLine}، {d.branch.village.nameAr} (مركز{' '}
              {d.branch.village.district.nameAr})
            </p>
            <p>
              <strong>سعر الكشف:</strong> {servicePrice(d.price, d.currency, Boolean(d.priceVerifiedAt))}
            </p>
            <p>
              <strong>الدفع:</strong> كاش في {word}
              {d.onlinePaymentAvailable ? '، أو أونلاين وقت الحجز' : ''}. الحجز نفسه مجاني.
            </p>
            {d.durationMinutes && (
              <p>
                <strong>مدة الكشف:</strong> حوالي {d.durationMinutes} دقيقة
              </p>
            )}
            {d.preparationInstructions && (
              <p>
                <strong>قبل الزيارة:</strong> {d.preparationInstructions}
              </p>
            )}
            {d.homeCollectionAvailable && (
              <p>
                <strong>سحب العينات في البيت:</strong> متاح
              </p>
            )}
            {d.bookingMode === 'DIRECT' && (
              <p>
                <strong>أقرب ميعاد:</strong> {d.nextSlotAt ? fmt.format(new Date(d.nextSlotAt)) : 'مفيش مواعيد فاضية دلوقتي'}
              </p>
            )}
          </div>
          {/* Booking is the one action on this page; the phone and WhatsApp sit beside it. The button is the shared one:
              a direct service with no published time sends the patient to a request, not to a phone call. */}
          <div className="place-actions">
            {(() => {
              const cta = bookingCta(bookingState(d), d.id);
              return cta.href ? (
                <a className="btn btn-accent" href={cta.href}>
                  {cta.label}
                </a>
              ) : null;
            })()}
            {d.branch.phone && (
              <a className="btn btn-ghost" href={`tel:${d.branch.phone}`}>
                اتصل ب{word}
              </a>
            )}
            <a
              className="btn btn-ghost"
              href={`https://wa.me/?text=${encodeURIComponent(`${d.medicalService.nameAr} - ${d.branch.name}، ${d.branch.village.nameAr}\n${href}`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              ابعت على واتساب
            </a>
          </div>
          <div className="booking-summary">
            <h2>{word}</h2>
            <p>
              <strong>مواعيد العمل النهاردة:</strong>{' '}
              {todayHours.length ? todayHours.map(blockLabel).join('، ') : `مش مسجلة. كلم ${word} قبل ما تروح.`}
            </p>
            {d.branch.directions && (
              <p>
                <strong>إزاي توصل:</strong> {d.branch.directions}
              </p>
            )}
            {d.branch.photoUrls.length > 0 && (
              <div className="clinic-gallery">
                {d.branch.photoUrls.slice(0, 3).map((url) => (
                  <img key={url} src={url} alt={`صورة من ${d.branch.organization.name}`} loading="lazy" />
                ))}
              </div>
            )}
            <div className="place-actions">
              {d.branch.latitude !== null && d.branch.longitude !== null ? (
                <a
                  className="btn btn-ghost"
                  href={mapLink(d.branch.latitude, d.branch.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {word} على الخريطة
                </a>
              ) : (
                <a
                  className="btn btn-ghost"
                  href={addressMapLink(d.branch.organization.name, d.branch.addressLine, d.branch.village.nameAr)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  دوّر على العنوان في الخرايط
                </a>
              )}
              <a className="btn btn-ghost" href={`/clinic/${d.branch.id}`}>
                {word === 'العيادة' ? 'كل بيانات العيادة ومواعيدها' : `كل بيانات ${word} ومواعيد العمل`}
              </a>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
