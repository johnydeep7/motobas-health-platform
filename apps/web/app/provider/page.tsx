'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { track } from '../_lib/track';
import { addressMapLink, cairoWeekday, formatClock, hoursForDay, mapLink } from '../_lib/clinic';

type HourBlock = { weekday: number; opensAt: string; closesAt: string };
type Detail = {
  id: string; bookingMode: string; durationMinutes: number | null; homeCollectionAvailable: boolean; preparationInstructions: string | null;
  onlinePaymentAvailable?: boolean; price: string | number | null; currency: string | null; nextSlotAt: string | null;
  medicalService: { nameAr: string; category: string; description: string | null };
  branch: {
    id: string; name: string; addressLine: string; phone: string | null; directions: string | null; organizationId: string;
    latitude: number | null; longitude: number | null; photoUrls: string[]; hours: HourBlock[];
    village: { nameAr: string; district: { nameAr: string } };
    organization: { name: string; type: string; description: string | null; logoUrl: string | null };
  };
  doctor: { fullName: string; professionalBio: string | null; specialties: { specialty: { nameAr: string } }[] } | null;
};
const fmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

export default function ProviderPage() {
  const [d, setD] = useState<Detail | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [href, setHref] = useState('');
  const [today] = useState(() => cairoWeekday());
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id'); setHref(window.location.href);
    if (!id) { setState('missing'); return; }
    void fetch(`${apiBase}/directory/services/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async (r) => { if (r.ok) { const data = (await r.json()) as Detail; setD(data); setState('ok'); track({ type: 'PROVIDER_VIEW', organizationId: data.branch.organizationId }); } else setState('missing'); })
      .catch(() => setState('missing'));
  }, []);
  const todayHours = d ? hoursForDay(d.branch.hours, today) : [];
  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a><a href="/trust">التوثيق والتقييمات</a></nav></header>
    {state === 'loading' && <p className="manage-message">جاري التحميل...</p>}
    {state === 'missing' && <p className="manage-message">الخدمة دي مش موجودة أو مش متاحة دلوقتي. <a href="/search">ارجع للبحث</a></p>}
    {d && <section className="manage-panel">
      <p className="eyebrow">{d.branch.organization.name} · موثّق من الإدارة</p>
      <h1>{d.medicalService.nameAr}</h1>
      {d.doctor && <p><strong>د. {d.doctor.fullName}</strong> · {d.doctor.specialties.map((x) => x.specialty.nameAr).join('، ')}</p>}
      {d.doctor?.professionalBio && <p>{d.doctor.professionalBio}</p>}
      {d.medicalService.description && <p>{d.medicalService.description}</p>}
      <div className="booking-summary">
        <p><strong>المكان:</strong> {d.branch.name}، {d.branch.addressLine}، {d.branch.village.nameAr} (مركز {d.branch.village.district.nameAr})</p>
        <p><strong>سعر الكشف:</strong> {d.price !== null ? `${d.price} جنيه (اتأكدنا منه مع العيادة)` : 'السعر مش مؤكد عندنا. اسأل العيادة قبل ما تروح.'}</p>
        <p><strong>الدفع:</strong> كاش في العيادة{d.onlinePaymentAvailable ? '، أو أونلاين وقت الحجز' : ''}. الحجز نفسه مجاني.</p>
        {d.durationMinutes && <p><strong>مدة الكشف:</strong> حوالي {d.durationMinutes} دقيقة</p>}
        {d.preparationInstructions && <p><strong>قبل الزيارة:</strong> {d.preparationInstructions}</p>}
        {d.homeCollectionAvailable && <p><strong>سحب العينات في البيت:</strong> متاح</p>}
        {d.bookingMode === 'DIRECT' && <p><strong>أقرب ميعاد:</strong> {d.nextSlotAt ? fmt.format(new Date(d.nextSlotAt)) : 'مفيش مواعيد فاضية دلوقتي'}</p>}
      </div>
      <p className="chips">
        {d.bookingMode !== 'CONTACT_ONLY' && <a className="chip on" href={`/book?service=${d.id}&mode=${d.bookingMode}`}>احجز</a>}
        {d.branch.phone && <a className="chip" href={`tel:${d.branch.phone}`}>اتصل بالعيادة</a>}
        <a className="chip" href={`https://wa.me/?text=${encodeURIComponent(`${d.medicalService.nameAr} - ${d.branch.name}، ${d.branch.village.nameAr}\n${href}`)}`} target="_blank" rel="noopener noreferrer">ابعت على واتساب</a>
      </p>
      <div className="booking-summary">
        <h2>العيادة</h2>
        <p><strong>مواعيد العمل النهاردة:</strong> {todayHours.length ? todayHours.map((h) => `${formatClock(h.opensAt)} - ${formatClock(h.closesAt)}`).join('، ') : 'مش مسجلة. كلم العيادة قبل ما تروح.'}</p>
        {d.branch.directions && <p><strong>إزاي توصل:</strong> {d.branch.directions}</p>}
        {d.branch.photoUrls.length > 0 && <div className="clinic-gallery">
          {d.branch.photoUrls.slice(0, 3).map((url) => <img key={url} src={url} alt={`صورة من ${d.branch.organization.name}`} loading="lazy" />)}
        </div>}
        <p>
          {d.branch.latitude !== null && d.branch.longitude !== null
            ? <a href={mapLink(d.branch.latitude, d.branch.longitude)} target="_blank" rel="noopener noreferrer">العيادة على الخريطة</a>
            : <a href={addressMapLink(d.branch.organization.name, d.branch.addressLine, d.branch.village.nameAr)} target="_blank" rel="noopener noreferrer">دوّر على العنوان في الخرايط</a>}
          {' · '}
          <a href={`/clinic?id=${d.branch.id}`}>كل بيانات العيادة ومواعيدها</a>
        </p>
      </div>
    </section>}
  </main>;
}
