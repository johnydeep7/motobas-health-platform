import { apiBase } from '../_lib/api-base';
import TrackLink from '../_components/TrackLink';
import LiveSearchBox from '../_components/LiveSearchBox';
import { bookingCta, bookingState } from '../_lib/facility';
type SearchParams = Promise<{ q?: string; villageId?: string; category?: string }>;
type DirectoryItem = {
  id: string;
  nextSlotAt?: string | null;
  bookingMode: string;
  medicalService: { nameAr: string; category: string; description: string | null };
  branch: { id: string; name: string; addressLine: string; phone: string | null; organizationId: string; village: { nameAr: string; district: { nameAr: string } }; organization: { name: string; type: string } };
  doctor: { fullName: string; specialties: { specialty: { nameAr: string } }[] } | null;
};

type Village = { id: string; nameAr: string; districtNameAr: string; serviceCount: number };
async function getVillages() {
  const base = apiBase;
  try { const r = await fetch(`${base}/directory/villages`, { cache: 'no-store' }); return r.ok ? ((await r.json()) as { items: Village[] }).items : []; } catch { return [] as Village[]; }
}
const nextFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

async function getResults(params: { q?: string; villageId?: string; category?: string }) {
  const base = apiBase;
  const url = new URL(`${base}/directory/services`);
  if (params.q) url.searchParams.set('q', params.q);
  if (params.villageId) url.searchParams.set('villageId', params.villageId);
  if (params.category) url.searchParams.set('category', params.category);
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return [] as DirectoryItem[];
    const data = await response.json() as { items: DirectoryItem[] };
    return data.items;
  } catch { return [] as DirectoryItem[]; }
}

const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const [results, villages] = await Promise.all([getResults(params), getVillages()]);
  const keep = (extra: Record<string, string>) => { const u = new URLSearchParams(); if (params.q) u.set('q', params.q); if (params.villageId) u.set('villageId', params.villageId); for (const [k, v] of Object.entries(extra)) { if (v) u.set(k, v); else u.delete(k); } const s = u.toString(); return s ? `/search?${s}` : '/search'; };
  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links">{directoryOn && <a href="/directory">دليل الأماكن</a>}<a href="/manage-booking">إدارة الحجز</a><a href="/trust">التوثيق والتقييمات</a><span>نتائج البحث</span></nav></header>
    <section className="results-head"><p className="eyebrow">دليل الخدمات الصحية المحلي</p><h1>نتائج البحث</h1><p>عبارة البحث: {params.q?.trim() || 'كل الخدمات المتاحة'}</p>
      <LiveSearchBox initial={params.q ?? ''} villageId={params.villageId} />
      <nav className="chips" aria-label="تخصصات سريعة">{['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'عيون', 'تحاليل', 'أشعة'].map((k) => <a key={k} className={`chip${params.q === k ? ' on' : ''}`} href={keep({ q: params.q === k ? '' : k })}>{k}</a>)}</nav>
      {villages.length > 0 && <nav className="chips" aria-label="القرية أو البلد"><a className={`chip${!params.villageId ? ' on' : ''}`} href={keep({ villageId: '' })}>كل مطوبس وضواحيها</a>{villages.map((v) => <a key={v.id} className={`chip${params.villageId === v.id ? ' on' : ''}`} href={keep({ villageId: v.id })}>{v.nameAr}</a>)}</nav>}
    </section>
    <section className="results-list" aria-live="polite">
      {results.length ? results.map((item) => {
        // A result is a booking link only when the API would accept that booking: a direct service with no published
        // slot says so instead, so nobody lands on a form they cannot send.
        const state = bookingState(item);
        const cta = bookingCta(state, item.id);
        return <article className="result-card" key={item.id}>
        <div><span className="result-type">{({ CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' } as Record<string, string>)[item.medicalService.category] ?? 'خدمة'} · موثّق</span><h2>{item.medicalService.nameAr}</h2><p>{item.branch.organization.name} · {item.branch.name}</p><p>{item.branch.village.nameAr}، مركز {item.branch.village.district.nameAr}</p>{item.doctor && <p>د. {item.doctor.fullName} · {item.doctor.specialties.map(x => x.specialty.nameAr).join('، ')}</p>}{item.medicalService.description && <p>{item.medicalService.description}</p>}</div>
        <div className="result-meta"><span>{state === 'BOOKABLE' ? 'حجز مباشر حسب المواعيد المتاحة' : state === 'REQUEST' ? 'طلب حجز يحتاج تأكيد المنشأة' : state === 'NO_SLOTS' ? 'الحجز بمواعيد مش متاح دلوقتي' : 'تواصل مع مقدم الخدمة'}</span>{cta.href && <a href={cta.href}>{cta.label}</a>}{item.branch.phone && <TrackLink href={`tel:${item.branch.phone}`} event={{ type: 'CONTACT_TAP', contactKind: 'CALL', organizationId: item.branch.organizationId }}>اتصال</TrackLink>}<a href={`/provider?id=${item.id}`}>التفاصيل</a><a href={`/clinic/${item.branch.id}`}>صفحة المكان</a>{state === 'BOOKABLE' && item.nextSlotAt && <span>{`أقرب ميعاد: ${nextFmt.format(new Date(item.nextSlotAt))}`}</span>}</div>
      </article>; }) : <div className="empty-state"><h2>لا توجد نتائج منشورة حاليًا</h2><p>قد لا تكون بيانات مقدمي الخدمة قد أُضيفت أو تم اعتمادها بعد.</p></div>}
    </section>
  </main>;
}
