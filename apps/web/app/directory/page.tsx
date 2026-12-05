import type { Metadata } from 'next';
import { apiBase } from '../_lib/api-base';
import TrackLink from '../_components/TrackLink';
import DirectoryLiveFilter from '../_components/DirectoryLiveFilter';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ specialty?: string; village?: string; kind?: string }>;
type Listing = { id: string; kind: string; nameAr: string; specialtyAr: string; villageNameAr: string; addressText: string | null; phone: string | null; verification: 'VERIFIED' | 'UNVERIFIED' };
type Listings = { items: Listing[]; verified: number; unverified: number };

const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** The public directory stays off until the owner turns it on. Confirmed places are marked; the rest carry a visible note. */
const isEnabled = () => process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

export async function generateMetadata(): Promise<Metadata> {
  const on = isEnabled();
  return {
    title: 'دليل الأماكن الطبية في مطوبس',
    description: 'أطباء وعيادات وصيدليات ومعامل تحاليل ومراكز أشعة في مدينة مطوبس وقرى المركز.',
    robots: { index: on, follow: on },
  };
}

async function getListings(): Promise<Listings> {
  const base = apiBase;
  try {
    const response = await fetch(`${base}/directory/listings`, { cache: 'no-store' });
    if (!response.ok) return { items: [], verified: 0, unverified: 0 };
    const data = (await response.json()) as { bySpecialty: Record<string, Listing[]>; verified?: number; unverified?: number };
    const items = Object.values(data.bySpecialty ?? {}).flat();
    return { items, verified: data.verified ?? 0, unverified: data.unverified ?? 0 };
  } catch { return { items: [], verified: 0, unverified: 0 }; }
}

/** Local Egyptian numbers (01xxxxxxxxx) become +201xxxxxxxxx for the dialer; the number shown is the stored one. */
const telHref = (phone: string) => {
  const digits = phone.replace(/[^\d+]/g, '');
  return 'tel:' + (digits.startsWith('0') ? '+20' + digits.slice(1) : digits);
};

/** Mobile lines (010/011/012/015) can be reached on WhatsApp; landlines cannot. */
const isMobile = (phone: string) => /^01[0125]\d{8}$/.test(phone.replace(/\D/g, ''));
const waHref = (phone: string) => 'https://wa.me/20' + phone.replace(/\D/g, '').slice(1);

/** A maps search built from the place name and village, so the visitor can get directions in one tap. */
const mapsHref = (name: string, village: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name} ${village} مطوبس`);

export default async function DirectoryPage({ searchParams }: { searchParams: SearchParams }) {
  const header = <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">بحث الخدمات</a><a href="/manage-booking">إدارة الحجز</a><span>دليل الأماكن</span></nav></header>;

  if (!isEnabled()) {
    return <main className="shell search-page">
      {header}
      <section className="manage-panel">
        <p className="eyebrow">دليل الأماكن</p>
        <h1>الصفحة دي لسه مش منشورة</h1>
        <p className="intro">بنجمع أسماء الأطباء والعيادات والصيدليات والمعامل في مطوبس وقراها من مصادر عامة. لما الصفحة تتفتح، الأماكن اللي اتأكدت بتظهر عادي، والباقي بيظهر وعليه علامة إنه لسه بيتأكد. لحد دلوقتي الصفحة مش متاحة للجمهور.</p>
        <p className="note">لو بتدور على خدمة متاحة للحجز دلوقتي، استخدم البحث.</p>
        <a className="cta cta-brand" style={{ color: '#fff' }} href="/search">ابحث في الخدمات المتاحة</a>
      </section>
    </main>;
  }

  const params = await searchParams;
  const all = await getListings();
  const specialties = [...new Set(all.items.map((l) => l.specialtyAr))].sort((a, b) => a.localeCompare(b, 'ar'));
  const villages = [...new Set(all.items.map((l) => l.villageNameAr))].sort((a, b) => a.localeCompare(b, 'ar'));
  const kinds = [...new Set(all.items.map((l) => l.kind))];
  const shown = all.items.filter((l) => (!params.specialty || l.specialtyAr === params.specialty)
    && (!params.village || l.villageNameAr === params.village)
    && (!params.kind || l.kind === params.kind));
  const groups = new Map<string, Listing[]>();
  for (const l of shown) { const list = groups.get(l.specialtyAr) ?? []; list.push(l); groups.set(l.specialtyAr, list); }
  const keep = (extra: Record<string, string>) => {
    const u = new URLSearchParams();
    if (params.specialty) u.set('specialty', params.specialty);
    if (params.village) u.set('village', params.village);
    if (params.kind) u.set('kind', params.kind);
    for (const [k, v] of Object.entries(extra)) { if (v) u.set(k, v); else u.delete(k); }
    const s = u.toString(); return s ? `/directory?${s}` : '/directory';
  };

  return <main className="shell search-page">
    {header}
    <section className="results-head">
      <p className="eyebrow">دليل الخدمات الصحية المحلي</p>
      <h1>دليل الأماكن الطبية</h1>
      <p>{!all.items.length
        ? 'مفيش أماكن منشورة لحد الآن'
        : (params.specialty || params.village || params.kind)
          ? `${shown.length} مكان بالفلتر ده من ${all.items.length} مكان`
          : `${all.items.length} مكان في مطوبس وقراها${all.unverified ? (all.verified ? ` · منهم ${all.verified} اتأكدوا و${all.unverified} لسه بيتأكدوا` : ` · منهم ${all.unverified} لسه بيتأكدوا`) : ''}`}</p>
      <p className="note">الأماكن دي اتجمعت من صفحات ومصادر عامة. الأماكن اللي مكتوب عليها «لسه بيتأكد» بياناتها من المصدر زي ما هي ولسه حدش أكدها بالتليفون، فالأفضل تتصل وتتأكد قبل ما تروح. أي تصحيح بيتراجع من الإدارة قبل النشر.</p>
      {all.items.length > 0 && <DirectoryLiveFilter />}
      {specialties.length > 0 && <nav className="chips" aria-label="التخصص">
        <a className={`chip${!params.specialty ? ' on' : ''}`} href={keep({ specialty: '' })}>كل التخصصات</a>
        {specialties.map((s) => <a key={s} className={`chip${params.specialty === s ? ' on' : ''}`} href={keep({ specialty: params.specialty === s ? '' : s })}>{s}</a>)}
      </nav>}
      {kinds.length > 1 && <nav className="chips" aria-label="نوع المكان">
        <a className={`chip${!params.kind ? ' on' : ''}`} href={keep({ kind: '' })}>كل الأنواع</a>
        {kinds.map((k) => <a key={k} className={`chip${params.kind === k ? ' on' : ''}`} href={keep({ kind: params.kind === k ? '' : k })}>{KIND_AR[k] ?? k}</a>)}
      </nav>}
      {villages.length > 1 && <nav className="chips" aria-label="القرية أو البلد">
        <a className={`chip${!params.village ? ' on' : ''}`} href={keep({ village: '' })}>كل الأماكن</a>
        {villages.map((v) => <a key={v} className={`chip${params.village === v ? ' on' : ''}`} href={keep({ village: params.village === v ? '' : v })}>{v}</a>)}
      </nav>}
    </section>
    <section className="results-list" aria-live="polite">
      {groups.size ? [...groups.entries()].map(([specialty, items]) => <section key={specialty} data-dir-group>
        <div className="section-heading"><h2>{specialty}</h2><span data-dir-count>{items.length} مكان</span></div>
        <div className="directory-grid">{items.map((l) => <article className="result-card" key={l.id} data-dir-card data-search={`${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`}>
          <div>
            <span className="result-type">{KIND_AR[l.kind] ?? l.kind}</span>
            {l.verification !== 'VERIFIED' && <span className="badge-unverified">لسه بيتأكد</span>}
            <h2>{l.nameAr}</h2>
            <p>{l.villageNameAr}{l.addressText ? ` · ${l.addressText}` : ''}</p>
            {l.verification !== 'VERIFIED' && <p className="note">بيانات من مصدر عام، اتصل وأكد قبل ما تروح.</p>}
          </div>
          <div className="result-meta">
            <span>{l.phone ? `تليفون: ${l.phone}` : 'مفيش تليفون منشور'}</span>
            <span className="result-links">
              {l.phone && <TrackLink href={telHref(l.phone)} event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id }}>اتصال</TrackLink>}
              {l.phone && isMobile(l.phone) && <TrackLink href={waHref(l.phone)} event={{ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id }} rel="nofollow noopener" target="_blank">واتساب</TrackLink>}
              <a href={mapsHref(l.nameAr, l.villageNameAr)} rel="nofollow noopener" target="_blank">الخريطة</a>
            </span>
          </div>
        </article>)}</div>
      </section>) : <div className="empty-state">
        <h2>{all.items.length ? 'مفيش نتائج للفلتر ده' : 'الدليل لسه بيتجهز'}</h2>
        <p>{all.items.length ? 'جرّب تخصص تاني أو تشيل فلتر القرية.' : 'الأماكن بتتجمع وتتراجع واحدة واحدة. الخدمات المتاحة للحجز موجودة في البحث.'}</p>
        <a className="cta cta-brand" style={{ color: '#fff' }} href="/search">ابحث في الخدمات المتاحة</a>
      </div>}
    </section>
    <footer>المعلومات دي للاسترشاد فقط ومش بديل عن استشارة طبيب. المواعيد والأسعار بتتأكد من المكان نفسه.</footer>
  </main>;
}
