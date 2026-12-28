import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { apiBase } from '../_lib/api-base';
import SiteFooter from '../_components/SiteFooter';
import { getSiteContact } from '../_lib/site-contact';
import { memoRead } from '../_lib/ttl-cache';
import DirectoryBrowser from '../_components/DirectoryBrowser';
import type { BrowserPlace } from '../_components/DirectoryBrowser';
import SpecialtyIndex from '../_components/SpecialtyIndex';
import type { SpecialtyItem } from '../_components/SpecialtyIndex';
import AdBanner from '../_components/AdBanner';
import { getFeatures } from '../_lib/features';
import { getAd } from '../_lib/ads';
import { directoryJsonLd, directoryMetadata, directoryPageMetadata as laterDirectoryPageMetadata, jsonLdScript } from '../_lib/seo';
import type { SeoPlace } from '../_lib/seo';
import { KIND_AR } from '../_lib/kinds';
import SiteHeader from '../_components/SiteHeader';
import Breadcrumbs from '../_components/Breadcrumbs';

type SearchParams = { specialty?: string; village?: string; kind?: string; q?: string; open?: string; group?: string; day?: string };
type Listing = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** How good that coordinate is, from the record: exact, approximate, or unknown. */
  coordinatePrecision?: 'exact' | 'approximate' | 'unknown';
  coordinateBasisAr?: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  /** The card's own fields. The API sends them only while the owner's switches are on. */
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  nextSlotAt?: string | null;
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  isFeatured?: boolean;
  nextSlots?:
    | { id: string; startsAt: string; serviceId: string; serviceNameAr?: string | null; price?: number | null; currency?: string | null }[]
    | null;
  /** The nearest open time of any kind, with its service and the clinic's verified price when it has one. */
  nearestSlot?: {
    id: string;
    startsAt: string;
    serviceId: string;
    serviceNameAr?: string;
    price?: number | null;
    currency?: string | null;
  } | null;
  /** The days this place has a real open time on, as Cairo day keys. */
  openDays?: string[] | null;
  /** The speciality the place was sorted under. The API sends these only while the speciality switch is on. */
  specialtyGroupKey?: string;
  specialtyGroupNameAr?: string;
};
type Listings = {
  items: Listing[];
  count: number;
  verified: number;
  unverified: number;
  groups?: SpecialtyItem[];
  needsSpecialty?: number;
};

/**
 * How many places one page of the directory draws. The directory holds every place the town has, and drawing all of
 * them at once made the page the slowest thing on the site; a page of them is what a visitor reads in one sitting, and
 * the next page is one link away.
 */
export const DIRECTORY_PAGE_SIZE = 24;

/** The public directory stays off until the owner turns it on. Confirmed places are marked; the rest carry a visible note. */
const isEnabled = () => process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

async function getListings(group?: string): Promise<Listings> {
  try {
    const qs = group ? `?group=${encodeURIComponent(group)}` : '';
    const response = await fetch(`${apiBase}/directory/listings${qs}`, { cache: 'no-store' });
    if (!response.ok) return { items: [], count: 0, verified: 0, unverified: 0 };
    const data = (await response.json()) as {
      count?: number;
      bySpecialty: Record<string, Listing[]>;
      unsorted?: Listing[];
      verified?: number;
      unverified?: number;
      groups?: SpecialtyItem[];
      needsSpecialtyCount?: number;
    };
    // A place whose speciality nobody set has no section, but it is still a real place in the town and it is listed here
    // like any other. Its speciality is set from the panel; the page never invents one for it.
    const items = [...Object.values(data.bySpecialty ?? {}).flat(), ...(data.unsorted ?? [])];
    return {
      items,
      count: data.count ?? items.length,
      verified: data.verified ?? 0,
      unverified: data.unverified ?? 0,
      groups: data.groups,
      needsSpecialty: data.needsSpecialtyCount,
    };
  } catch {
    return { items: [], count: 0, verified: 0, unverified: 0 };
  }
}

/** The speciality index, only while the owner's switch is on: off, the page never asks for it. */
async function readSpecialties(): Promise<SpecialtyItem[]> {
  const response = await fetch(`${apiBase}/directory/specialties`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`specialties ${response.status}`);
  const data = (await response.json()) as { enabled?: boolean; items?: SpecialtyItem[] };
  return data.enabled ? (data.items ?? []) : [];
}

/** The speciality index. A minute of memory: it changes when he edits the taxonomy, not between two visits. */
async function getSpecialties(on: boolean): Promise<SpecialtyItem[]> {
  if (!on) return [];
  try {
    return await memoRead('specialties', readSpecialties);
  } catch {
    return [];
  }
}

/** One page of the directory: its own title and canonical link, so a crawler reads each page as a page. */
export async function directoryPageMetadata(page: number): Promise<Metadata> {
  const on = isEnabled();
  const meta = page <= 1 ? directoryMetadata() : laterDirectoryPageMetadata(page);
  return { ...meta, robots: { index: on, follow: on } };
}

/** The number of pages the directory runs to, for the links between them and the sitemap. */
export function directoryPageCount(totalPlaces: number): number {
  return Math.max(1, Math.ceil(totalPlaces / DIRECTORY_PAGE_SIZE));
}

/** Every page of the directory as a link, page 1 first. Page 1 is the directory itself, so its address stays short. */
export function directoryPageHrefs(totalPlaces: number, groupKey = ''): string[] {
  const query = groupKey ? `?group=${encodeURIComponent(groupKey)}` : '';
  return Array.from({ length: directoryPageCount(totalPlaces) }, (_, i) =>
    i === 0 ? `/directory${query}` : `/directory/page/${i + 1}${query}`,
  );
}

export default async function directoryScreen(params: SearchParams, page: number) {
  const header = <SiteHeader back={false} />;

  if (!isEnabled()) {
    return (
      <main className="shell search-page">
        {header}
        <section className="manage-panel">
          <p className="eyebrow">ميعادك</p>
          <h1>هذه الصفحة غير منشورة بعد</h1>
          <p className="intro">
            نُجمع أسماء الأطباء والعيادات والصيدليات والمعامل في مطوبس وقُراها من مصادر عامة. عند نشر الصفحة تظهر الأماكن الموثَّقة، ويظهر غيرها
            موسومًا بأنه قيد التوثيق. والصفحة غير متاحة للجمهور حتى الآن.
          </p>
          <p className="note">للبحث عن خدمة متاحة للحجز الآن، استخدم البحث.</p>
          <a className="btn btn-brand" href="/search">
            ابحث في الخدمات المتاحة
          </a>
        </section>
      </main>
    );
  }

  // The owner's switches: with them off this page is byte for byte what it was before the cards existed.
  // The switches, the ad and the footer's contact details are independent of the places, so they are asked for in one
  // wait instead of one after another.
  const [features, searchAd, contact] = await Promise.all([getFeatures(), getAd('SEARCH_TOP'), getSiteContact()]);
  const cards = features.FACILITY_CARD;
  // The speciality layer: one speciality at a time, chosen from an index built from the places that really exist.
  const browse = features.SPECIALTY_BROWSE;
  const groupKey = browse ? (params.group ?? '') : '';
  const [all, specialties] = await Promise.all([getListings(groupKey || undefined), getSpecialties(browse)]);
  // A page that does not exist is a 404, not an empty directory.
  if (page < 1 || page > directoryPageCount(all.items.length)) notFound();
  const sectionOf = (l: Listing) => (browse ? (l.specialtyGroupNameAr ?? l.specialtyAr) : l.specialtyAr);
  const pick = (value: string | undefined, allowed: string[]) => (value && allowed.includes(value) ? value : '');
  const initial = {
    kind: pick(params.kind, [...new Set(all.items.map((l) => l.kind))]),
    specialty: pick(params.specialty, [...new Set(all.items.map(sectionOf))]),
    village: pick(params.village, [...new Set(all.items.map((l) => l.villageNameAr))]),
    q: (params.q ?? '').slice(0, 60),
    openNow: params.open === '1',
    // A day in the address is kept only when the directory really holds that day, so a stale link shows the list
    // rather than an empty page claiming nothing is available.
    day: (params.day ?? '').match(/^\d{4}-\d{2}-\d{2}$/) ? (params.day as string) : '',
  };
  // Everything the list and its filters need about one place, and nothing else: the page hands the browser the places
  // themselves rather than a copy of their markup, which is what a filter over the whole directory needs.
  const places: BrowserPlace[] = all.items.map((l) => ({
    id: l.id,
    kind: l.kind,
    nameAr: l.nameAr,
    specialtyAr: l.specialtyAr,
    villageNameAr: l.villageNameAr,
    addressText: l.addressText,
    phone: l.phone,
    verification: l.verification,
    openNow: l.openNow ?? null,
    sectionAr: sectionOf(l),
    search: `${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`,
    photoUrl: l.photoUrl ?? null,
    photoThumbUrl: l.photoThumbUrl ?? null,
    nextSlotAt: l.nextSlotAt ?? null,
    bookingServiceId: l.bookingServiceId ?? null,
    bookingMode: l.bookingMode ?? null,
    isFeatured: l.isFeatured ?? false,
    nextSlots: l.nextSlots ?? null,
    // The nearest time and the days the place has times on: what the card's sheet opens on and what the day filter
    // counts. Both come from the API's own slot lookup, so a day the filter offers is a day a patient can book.
    nearestSlot: l.nearestSlot ?? null,
    slotDays: l.openDays ?? [],
    latitude: l.latitude ?? null,
    longitude: l.longitude ?? null,
    coordinatePrecision: l.coordinatePrecision ?? 'unknown',
    coordinateBasisAr: l.coordinateBasisAr ?? null,
  }));
  // The sections in the order the API put them (the order a family looks for them), and anything the index does not
  // name, like a place whose speciality is still «غير محدد», after them rather than dropped.
  const sectionOrder = browse
    ? [...(all.groups ?? []).map((g) => g.nameAr), ...[...new Set(places.map((p) => p.sectionAr))]]
    : [...new Set(places.map((p) => p.sectionAr))];
  // The count, the confirmed count and the rest are read off the very places this page draws, not from separate
  // numbers in the response: a visitor must never read «62 مكان · منها 0 موثَّق» beside a list of confirmed places.
  const totalPlaces = places.length;
  const verifiedPlaces = places.filter((p) => p.verification === 'VERIFIED').length;
  const unverifiedPlaces = totalPlaces - verifiedPlaces;
  const activeNameAr = groupKey ? (specialties.find((s) => s.key === groupKey)?.nameAr ?? '') : '';
  // The nearest section that actually holds a place, in the owner's own order, for a section that has none yet.
  const nearest = specialties.find((item) => item.key !== groupKey && item.count > 0);
  const pageHrefs = directoryPageHrefs(all.items.length, groupKey);

  return (
    <main className="shell search-page">
      {/* The list Google reads: the places this page draws, numbered from where the page starts, and the directory's own
        count, so page 3 is the third stretch of one list rather than a list of its own. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            directoryJsonLd(
              (all.items as unknown as SeoPlace[]).slice((page - 1) * DIRECTORY_PAGE_SIZE, page * DIRECTORY_PAGE_SIZE),
              all.items.length,
              (page - 1) * DIRECTORY_PAGE_SIZE,
            ),
          ),
        }}
      />
      {header}
      <section className="results-head page-head">
        {/* The page's own name, which is also the title Google reads (set in _lib/seo.ts). It used to be the home page's
          subline, so the directory opened with the home slogan instead of saying what the page is. */}
        <Breadcrumbs items={[{ label: 'الرئيسية', href: '/' }, { label: 'ميعادك' }]} />
        <p className="eyebrow">الدليل</p>
        <h1 className="page-title">دكاترة وعيادات مطوبس وقُراها</h1>
        {/* The count, and the way back to every speciality, in one breath: «كل التخصصات» used to have a row of its own
          above the index, and that row cost 37px of the first screen to say what this line already has room for. */}
        <p data-dir-summary>
          {!all.items.length ? (
            'لا توجد أماكن منشورة حتى الآن'
          ) : (
            <>
              {`${activeNameAr ? `${activeNameAr} · ` : ''}${totalPlaces} مكانًا في مطوبس وقُراها${unverifiedPlaces ? (verifiedPlaces ? ` · منها ${verifiedPlaces} موثَّقًا و${unverifiedPlaces} قيد التوثيق` : ` · منها ${unverifiedPlaces} قيد التوثيق`) : ''}`}
              {specialties.length > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <a className="index-all" href="/directory" data-specialty-link="all">
                    كل التخصصات
                  </a>
                </>
              )}
            </>
          )}
        </p>
        {unverifiedPlaces > 0 && (
          <p className="note">
            جُمعت هذه الأماكن من صفحات ومصادر عامة. الأماكن الموسومة «قيد التوثيق» بياناتها من المصدر كما هي ولم يتحقق منها أحد بالهاتف،
            فيُستحسن الاتصال والتأكد قبل الذهاب. وكل تصحيح تراجعه الإدارة قبل النشر.
          </p>
        )}
        {specialties.length > 0 && <SpecialtyIndex items={specialties} active={groupKey} activeNameAr={activeNameAr} />}
        {searchAd && <AdBanner ad={searchAd} space="search" />}
      </section>
      {all.items.length ? (
        <DirectoryBrowser
          places={places}
          sectionOrder={sectionOrder}
          kindLabels={KIND_AR}
          initial={initial}
          page={page}
          pageHrefs={pageHrefs}
          pageSize={DIRECTORY_PAGE_SIZE}
          showPhoto={features.FACILITY_CARD_PHOTO}
          facilityCards={cards}
          hideSpecialty={specialties.length > 0}
          hideKind={specialties.length > 0}
          showDayFilter={features.DIRECTORY_FILTER_DAY}
          bookSheet={features.DIRECTORY_BOOK_SHEET}
          mapEnabled={features.DIRECTORY_MAP}
          group={groupKey}
        />
      ) : (
        <section className="results-list">
          {groupKey ? (
            <div className="empty-state" data-specialty-empty>
              {/* A section the owner keeps but nothing is listed in yet. It says so plainly, names the section, and hands the
            visitor the nearest section that does have places instead of a dead end. */}
              <h2>لسه مفيش حاجة منشورة في «{activeNameAr || 'هذا التخصص'}»</h2>
              <p>القسم موجود، لكن مفيش مكان منشور فيه لحد الآن. أقرب قسم فيه أماكن:</p>
              {nearest && (
                <p>
                  <a className="btn btn-brand" href={`/directory?group=${encodeURIComponent(nearest.key)}`}>
                    {nearest.nameAr}
                    {nearest.count > 0 ? ` · ${nearest.count.toLocaleString('ar-EG')} مكانًا` : ''}
                  </a>
                </p>
              )}
              <p>
                <a href="/directory">اعرض كل التخصصات</a> · <a href="/search">ابحث في الخدمات المتاحة</a>
              </p>
            </div>
          ) : (
            <div className="empty-state">
              <h2>الأماكن قيد التجهيز</h2>
              <p>تُجمع الأماكن وتُراجع واحدة واحدة، والخدمات المتاحة للحجز متوفرة في البحث.</p>
              <a className="btn btn-brand" href="/search">
                ابحث في الخدمات المتاحة
              </a>
            </div>
          )}
        </section>
      )}
      <SiteFooter contact={contact} />
    </main>
  );
}
