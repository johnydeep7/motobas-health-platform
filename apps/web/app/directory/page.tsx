import type { Metadata } from 'next';
import { apiBase } from '../_lib/api-base';
import TrackLink from '../_components/TrackLink';
import SiteFooter from '../_components/SiteFooter';
import { getSiteContact } from '../_lib/site-contact';
import DirectoryFilters from '../_components/DirectoryFilters';
import FacilityCard from '../_components/FacilityCard';
import SpecialtyIndex from '../_components/SpecialtyIndex';
import type { SpecialtyItem } from '../_components/SpecialtyIndex';
import AdBanner from '../_components/AdBanner';
import { getFeatures } from '../_lib/features';
import { getAd } from '../_lib/ads';
import { phoneIsMobile, phoneLocal, phoneTel, phoneWa } from '../_lib/clinic';
import { openNowLabel } from '../_lib/kinds';
import { directoryJsonLd, directoryMetadata, jsonLdScript } from '../_lib/seo';
import type { SeoPlace } from '../_lib/seo';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ specialty?: string; village?: string; kind?: string; q?: string; open?: string; group?: string }>;
type Listing = {
  id: string; kind: string; nameAr: string; specialtyAr: string; villageNameAr: string; addressText: string | null; phone: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED'; openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  /** The card's own fields. The API sends them only while the owner's switches are on. */
  photoUrl?: string | null; photoThumbUrl?: string | null; nextSlotAt?: string | null;
  bookingServiceId?: string | null; bookingMode?: string | null; isFeatured?: boolean;
  /** The speciality the place was sorted under. The API sends these only while the speciality switch is on. */
  specialtyGroupKey?: string; specialtyGroupNameAr?: string;
};
type Listings = { items: Listing[]; verified: number; unverified: number; groups?: SpecialtyItem[] };

const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** The public directory stays off until the owner turns it on. Confirmed places are marked; the rest carry a visible note. */
const isEnabled = () => process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

export async function generateMetadata(): Promise<Metadata> {
  const on = isEnabled();
  return { ...directoryMetadata(), robots: { index: on, follow: on } };
}

async function getListings(group?: string): Promise<Listings> {
  const base = apiBase;
  try {
    const qs = group ? `?group=${encodeURIComponent(group)}` : '';
    const response = await fetch(`${base}/directory/listings${qs}`, { cache: 'no-store' });
    if (!response.ok) return { items: [], verified: 0, unverified: 0 };
    const data = (await response.json()) as { bySpecialty: Record<string, Listing[]>; verified?: number; unverified?: number; groups?: SpecialtyItem[] };
    const items = Object.values(data.bySpecialty ?? {}).flat();
    return { items, verified: data.verified ?? 0, unverified: data.unverified ?? 0, groups: data.groups };
  } catch { return { items: [], verified: 0, unverified: 0 }; }
}

/** The speciality index, only while the owner's switch is on: off, the page never asks for it. */
async function getSpecialties(on: boolean): Promise<SpecialtyItem[]> {
  if (!on) return [];
  try {
    const response = await fetch(`${apiBase}/directory/specialties`, { cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as { enabled?: boolean; items?: SpecialtyItem[] };
    return data.enabled ? (data.items ?? []) : [];
  } catch { return []; }
}

/** Local and international Egyptian numbers both dial and match WhatsApp; the number shown is the stored one. */
const telHref = phoneTel;
const isMobile = phoneIsMobile;
const waHref = phoneWa;

/** A maps search built from the place name and village, so the visitor can get directions in one tap. */
const mapsHref = (name: string, village: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name} ${village} مطوبس`);

export default async function DirectoryPage({ searchParams }: { searchParams: SearchParams }) {
  const header = <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/search">بحث الخدمات</a><a href="/manage-booking">إدارة الحجز</a><span>دليل الأماكن</span></nav></header>;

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
  // The owner's switches: with them off this page is byte for byte what it was before the cards existed.
  const [features, searchAd] = await Promise.all([getFeatures(), getAd('SEARCH_TOP')]);
  const cards = features.FACILITY_CARD;
  // The speciality layer: one speciality at a time, chosen from an index built from the places that really exist.
  const browse = features.SPECIALTY_BROWSE;
  const groupKey = browse ? (params.group ?? '') : '';
  const [all, specialties] = await Promise.all([getListings(groupKey || undefined), getSpecialties(browse)]);
  const sectionOf = (l: Listing) => (browse ? (l.specialtyGroupNameAr ?? l.specialtyAr) : l.specialtyAr);
  const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : '');
  const initial = {
    kind: pick(params.kind, [...new Set(all.items.map((l) => l.kind))]),
    specialty: pick(params.specialty, [...new Set(all.items.map(sectionOf))]),
    village: pick(params.village, [...new Set(all.items.map((l) => l.villageNameAr))]),
    q: (params.q ?? '').slice(0, 60),
    openNow: params.open === '1',
  };
  const filterItems = all.items.map((l) => ({
    id: l.id, kind: l.kind, specialtyAr: sectionOf(l), villageNameAr: l.villageNameAr, openNow: l.openNow,
    search: `${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`,
  }));
  const groups = new Map<string, Listing[]>();
  for (const l of all.items) { const key = sectionOf(l); const list = groups.get(key) ?? []; list.push(l); groups.set(key, list); }
  // The sections in the order the API put them (the order a family looks for them), and anything the index does not
  // name, like a place whose speciality is still «غير محدد», after them rather than dropped.
  const order = browse
    ? [...(all.groups ?? []).map((g) => g.nameAr), ...groups.keys()].filter((name, i, list) => groups.has(name) && list.indexOf(name) === i)
    : [...groups.keys()];
  const activeNameAr = groupKey ? (specialties.find((s) => s.key === groupKey)?.nameAr ?? '') : '';

  return <main className="shell search-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(directoryJsonLd(all.items as unknown as SeoPlace[])) }} />
    {header}
    <section className="results-head">
      <p className="eyebrow">دليل الخدمات الصحية المحلي</p>
      <h1>دليل الأماكن الطبية</h1>
      <p data-dir-summary>{!all.items.length
        ? 'مفيش أماكن منشورة لحد الآن'
        : `${activeNameAr ? `${activeNameAr} · ` : ''}${all.items.length} مكان في مطوبس وقراها${all.unverified ? (all.verified ? ` · منهم ${all.verified} اتأكدوا و${all.unverified} لسه بيتأكدوا` : ` · منهم ${all.unverified} لسه بيتأكدوا`) : ''}`}</p>
      {all.unverified > 0 && <p className="note">الأماكن دي اتجمعت من صفحات ومصادر عامة. الأماكن اللي مكتوب عليها «لسه بيتأكد» بياناتها من المصدر زي ما هي ولسه حدش أكدها بالتليفون، فالأفضل تتصل وتتأكد قبل ما تروح. أي تصحيح بيتراجع من الإدارة قبل النشر.</p>}
      {specialties.length > 0 && <SpecialtyIndex items={specialties} active={groupKey} activeNameAr={activeNameAr} />}
      {all.items.length > 0 && <DirectoryFilters items={filterItems} kindLabels={KIND_AR} initial={initial} hideSpecialty={specialties.length > 0} />}
      {searchAd && <AdBanner ad={searchAd} space="search" />}
    </section>
    <section className="results-list" aria-live="polite">
      {groups.size ? order.map((specialty) => [specialty, groups.get(specialty) ?? []] as const).map(([specialty, items]) => <section key={specialty} data-dir-group>
        <div className="section-heading"><h2>{specialty}</h2><span data-dir-count>{items.length} مكان</span></div>
        <div className="directory-grid">{items.map((l) => cards
          ? <FacilityCard key={l.id} place={l} showPhoto={features.FACILITY_CARD_PHOTO} />
          : <article className="result-card" key={l.id} data-dir-card data-dir-id={l.id} data-kind={l.kind} data-specialty={l.specialtyAr} data-village={l.villageNameAr} data-search={`${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`}>
          <div>
            <span className="result-type">{KIND_AR[l.kind] ?? l.kind}</span>
            {openNowLabel(l.openNow) && <span className={`open-now ${openNowLabel(l.openNow)!.tone}`} data-open-now={l.openNow}>{openNowLabel(l.openNow)!.text}</span>}
            {l.verification !== 'VERIFIED' && <span className="badge-unverified">لسه بيتأكد</span>}
            <h2><a href={`/directory/place/${l.id}`} style={{ color: 'inherit' }}>{l.nameAr}</a></h2>
            <p>{l.villageNameAr}{l.addressText ? ` · ${l.addressText}` : ''}</p>
            {l.verification !== 'VERIFIED' && <p className="note">بيانات من مصدر عام، اتصل وأكد قبل ما تروح.</p>}
          </div>
          <div className="result-meta">
            <span>{l.phone ? <>تليفون: <span dir="ltr">{phoneLocal(l.phone)}</span></> : 'مفيش تليفون منشور'}</span>
            <span className="result-links">
              {l.phone && <TrackLink href={telHref(l.phone)} event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id }}>اتصال</TrackLink>}
              {l.phone && isMobile(l.phone) && <TrackLink href={waHref(l.phone)} event={{ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id }} rel="nofollow noopener" target="_blank">واتساب</TrackLink>}
              <a href={`/directory/place/${l.id}`}>التفاصيل</a>
              <a href={mapsHref(l.nameAr, l.villageNameAr)} rel="nofollow noopener" target="_blank">الخريطة</a>
            </span>
          </div>
        </article>)}</div>
      </section>) : groupKey ? <div className="empty-state" data-specialty-empty>
        <h2>مفيش أماكن في التخصص ده</h2>
        <p>مفيش مكان منشور في التخصص ده دلوقتي. جرّب تخصص تاني من اللي فوق.</p>
        <a className="cta cta-brand" style={{ color: '#fff' }} href="/directory">شوف كل التخصصات</a>
      </div> : <div className="empty-state">
        <h2>الدليل لسه بيتجهز</h2>
        <p>الأماكن بتتجمع وتتراجع واحدة واحدة. الخدمات المتاحة للحجز موجودة في البحث.</p>
        <a className="cta cta-brand" style={{ color: '#fff' }} href="/search">ابحث في الخدمات المتاحة</a>
      </div>}
      <div className="empty-state" data-dir-empty hidden>
        <h2>مفيش نتائج للفلتر ده</h2>
        <p>جرّب تخصص تاني أو تشيل فلتر القرية.</p>
      </div>
    </section>
    <SiteFooter contact={await getSiteContact()} />
  </main>;
}
