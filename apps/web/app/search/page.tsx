import type { Metadata } from 'next';
import { apiBase } from '../_lib/api-base';
import { mediaBase } from '../_lib/media-base';
import { memoRead } from '../_lib/ttl-cache';
import TrackLink from '../_components/TrackLink';
import LiveSearchBox from '../_components/LiveSearchBox';
import SearchTracker from '../_components/SearchTracker';
import FacilityCard from '../_components/FacilityCard';
import AdBanner from '../_components/AdBanner';
import { getFeatures } from '../_lib/features';
import { getAd } from '../_lib/ads';
import { bookingCta, bookingState } from '../_lib/facility';
import { KIND_AR, openNowLabel, placeMapsHref } from '../_lib/kinds';
import { phoneDisplay, phoneIsMobile, phoneTel, phoneWa } from '../_lib/clinic';
import SiteHeader from '../_components/SiteHeader';
import SectionHeader from '../_components/SectionHeader';

import DoctorProfileLinks from '../_components/DoctorProfileLinks';
import { findDoctors } from '../_lib/doctor-profile';
import { doctorProfileHref } from '../_lib/doctor-profile-model';
import { doctorName } from '../_lib/names';

/**
 * A results page is not a page Google should keep: what it holds is whatever the visitor typed, it repeats the
 * directory and the place pages it links to, and it has no address of its own to canonicalise. `follow` stays on so
 * the links it carries to real places are still crawled, and robots.txt still allows it — a Disallow would stop
 * Google from ever reading this noindex.
 */
export const metadata: Metadata = { robots: { index: false, follow: true } };

type SearchParams = Promise<{ q?: string; villageId?: string; category?: string; price?: string }>;
type DirectoryItem = {
  id: string;
  nextSlotAt?: string | null;
  bookingMode: string;
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  isFeatured?: boolean;
  nextSlots?: { startsAt: string; serviceId?: string }[] | null;
  medicalService: { nameAr: string; category: string; description: string | null };
  /** The clinic's own price, sent only once the clinic confirmed it. Null means the price is not published. */
  price?: number | null;
  currency?: string;
  branch: {
    id: string;
    name: string;
    addressLine: string;
    phone: string | null;
    organizationId: string;
    village: { nameAr: string; district: { nameAr: string } };
    organization: { name: string; type: string };
  };
  doctor: {
    id: string;
    fullName: string;
    publicProfileEnabled?: boolean;
    hasVideo?: boolean;
    specialties: { specialty: { nameAr: string } }[];
  } | null;
};

/** A place the directory holds, whether or not anyone can book it online yet. */
type PlaceItem = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  openNow: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  nextSlotAt?: string | null;
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  isFeatured?: boolean;
  verification?: string;
};

type Village = { id: string; nameAr: string; districtNameAr: string; serviceCount: number };
/** The read itself, so a failure is not what the memo keeps. */
async function readVillages(): Promise<Village[]> {
  const r = await fetch(`${apiBase}/directory/villages`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`villages ${r.status}`);
  return ((await r.json()) as { items: Village[] }).items;
}

/** The villages with something bookable. A minute of memory: this changes when a place opens, not between two visits. */
async function getVillages(): Promise<Village[]> {
  try {
    return await memoRead('villages', readVillages);
  } catch {
    return [];
  }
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
    const data = (await response.json()) as { items: DirectoryItem[] };
    return data.items;
  } catch {
    return [] as DirectoryItem[];
  }
}

/**
 * Places from the directory that match the same words: «صيدلية» and «معمل» and «أسنان» find the places themselves,
 * not only the clinics that happen to have a bookable service. Asked for only when the visitor has actually searched
 * or picked a village, so the plain search page stays the short list of what can be booked now.
 */
/** An item a pharmacy or a lab lists in its own catalog: the medicine or the test, and where it is. */
type CatalogHit = {
  id: string;
  nameAr: string;
  categoryAr: string | null;
  price: number | null;
  currency: string;
  isAvailable: boolean;
  place: { listingId: string; nameAr: string; kind: string; villageNameAr: string; href: string };
};

/**
 * The catalog behind the places: «عند مين الدوا ده؟». Asked for only when the visitor typed something, because a
 * one-letter query matches half the catalog and the API answers nothing below two letters.
 */
async function getCatalog(q?: string) {
  const query = (q ?? '').trim();
  if (query.length < 2) return { items: [] as CatalogHit[], count: 0 };
  const base = apiBase;
  try {
    const response = await fetch(`${base}/directory/catalog?q=${encodeURIComponent(query)}`, { cache: 'no-store' });
    if (!response.ok) return { items: [] as CatalogHit[], count: 0 };
    const data = (await response.json()) as { items?: CatalogHit[]; count?: number };
    return { items: data.items ?? [], count: data.count ?? data.items?.length ?? 0 };
  } catch {
    return { items: [] as CatalogHit[], count: 0 };
  }
}

async function getPlaces(params: { q?: string; villageNameAr?: string }) {
  if (!params.q && !params.villageNameAr) return { items: [] as PlaceItem[], count: 0 };
  const base = apiBase;
  const url = new URL(`${base}/directory/listings`);
  if (params.q) url.searchParams.set('q', params.q);
  if (params.villageNameAr) url.searchParams.set('village', params.villageNameAr);
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return { items: [] as PlaceItem[], count: 0 };
    const data = (await response.json()) as { bySpecialty?: Record<string, PlaceItem[]>; count?: number };
    const items = Object.values(data.bySpecialty ?? {}).flat();
    return { items, count: data.count ?? items.length };
  } catch {
    return { items: [] as PlaceItem[], count: 0 };
  }
}

/** The price bands a patient can pick: the same ones the chips show, and nothing the page has to compute. */
const PRICE_BANDS: Array<{ key: string; label: string; test: (price: number) => boolean }> = [
  { key: '0-100', label: 'حتى ١٠٠ جنيه', test: (p) => p <= 100 },
  { key: '100-200', label: '١٠٠ – ٢٠٠ جنيه', test: (p) => p > 100 && p <= 200 },
  { key: '200+', label: 'أكثر من ٢٠٠ جنيه', test: (p) => p > 200 },
];
const bandOf = (key?: string) => PRICE_BANDS.find((band) => band.key === key) ?? null;

/** How many places the search page shows before it hands over to the directory with the same words. */
const PLACES_SHOWN = 12;

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  // Read per request, like the directory page, so the server's setting applies without a rebuild.
  const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';
  // The owner's switches and the ad in this space do not depend on the results, so they are asked for in the same
  // wait rather than in one of their own: this page used to make three round trips one after the other.
  const [allResults, villages, matchingDoctors, features, searchAd] = await Promise.all([
    getResults(params),
    getVillages(),
    params.category ? [] : findDoctors(params.q, params.villageId),
    getFeatures(),
    getAd('SEARCH_TOP'),
  ]);
  // A price band keeps only the services whose clinic published a price inside it: a service with no published price is
  // not «cheap», it is unknown, and showing it under «حتى ١٠٠ جنيه» would be a claim the clinic never made.
  const band = bandOf(params.price);
  const results = (band ? allResults.filter((item) => typeof item.price === 'number' && band.test(item.price)) : allResults).filter(
    // A service whose booking mode is «تواصل فقط» is not a bookable result: it is the default service the directory
    // conversion gives every place, and the place itself is already a card below. Leaving them in showed the same
    // pharmacy twice — «طلب من الصيدلية» and then its place — and counted it twice in «نتيجة».
    (item) => item.bookingMode !== 'CONTACT_ONLY',
  );
  const doctorsWithResults = new Set(results.filter((item) => item.doctor?.publicProfileEnabled).map((item) => item.doctor?.id));
  const doctors = matchingDoctors.filter((doctor) => !doctorsWithResults.has(doctor.id));
  const villageNameAr = params.villageId ? villages.find((v) => v.id === params.villageId)?.nameAr : undefined;
  const [places, catalog] = directoryOn
    ? await Promise.all([getPlaces({ q: params.q, villageNameAr }), getCatalog(params.q)])
    : [
        { items: [] as PlaceItem[], count: 0 },
        { items: [] as CatalogHit[], count: 0 },
      ];
  const cards = features.FACILITY_CARD;
  // A pinned place leads the list, the same way it leads the directory, and only while the owner's switch is on.
  const shownPlaces = features.FEATURED_PLACEMENT
    ? [...places.items].sort((a, b) => Number(b.isFeatured ?? false) - Number(a.isFeatured ?? false))
    : places.items;
  const keep = (extra: Record<string, string>) => {
    const u = new URLSearchParams();
    if (params.q) u.set('q', params.q);
    if (params.villageId) u.set('villageId', params.villageId);
    if (params.price) u.set('price', params.price);
    for (const [k, v] of Object.entries(extra)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    const s = u.toString();
    return s ? `/search?${s}` : '/search';
  };
  const directoryHref = (() => {
    const u = new URLSearchParams();
    if (params.q) u.set('q', params.q);
    if (villageNameAr) u.set('village', villageNameAr);
    const s = u.toString();
    return s ? `/directory?${s}` : '/directory';
  })();
  return (
    <main className="shell search-page">
      <SearchTracker query={params.q ?? ''} />
      <SiteHeader />
      <section className="results-head page-head">
        <p className="eyebrow">مطوبس وقراها</p>
        <h1 className="page-title">نتائج البحث</h1>
        <p className="page-head-sub">
          {params.q?.trim() ? `البحث عن «${params.q.trim()}»` : 'كل الخدمات المتاحة'}
          {results.length + places.count + doctors.length > 0 && ` · ${results.length + places.count + doctors.length} نتيجة`}
        </p>
        <LiveSearchBox initial={params.q ?? ''} villageId={params.villageId} />
        <p className="chip-row-label">التخصص</p>
        <nav className="chips" aria-label="تخصصات سريعة">
          {['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'عيون', 'تحاليل', 'أشعة'].map((k) => (
            <a key={k} className={`chip${params.q === k ? ' on' : ''}`} href={keep({ q: params.q === k ? '' : k })}>
              {k}
            </a>
          ))}
        </nav>
        <p className="chip-row-label">السعر</p>
        <nav className="chips" aria-label="فلتر السعر">
          <a className={`chip${!band ? ' on' : ''}`} href={keep({ price: '' })}>
            أي سعر
          </a>
          {PRICE_BANDS.map((row) => (
            <a
              key={row.key}
              className={`chip${band?.key === row.key ? ' on' : ''}`}
              href={keep({ price: band?.key === row.key ? '' : row.key })}
            >
              {row.label}
            </a>
          ))}
        </nav>
        {villages.length > 0 && (
          <>
            <p className="chip-row-label">القرية أو المدينة</p>
            <nav className="chips" aria-label="القرية أو المدينة">
              <a className={`chip${!params.villageId ? ' on' : ''}`} href={keep({ villageId: '' })}>
                كل مطوبس وقُراها
              </a>
              {villages.map((v) => (
                <a key={v.id} className={`chip${params.villageId === v.id ? ' on' : ''}`} href={keep({ villageId: v.id })}>
                  {v.nameAr}
                </a>
              ))}
            </nav>
          </>
        )}
        {searchAd && <AdBanner ad={searchAd} space="search" />}
      </section>
      <DoctorProfileLinks doctors={doctors} label="أطباء مطابقون للبحث" />
      <section className="results-list" aria-live="polite">
        {results.length
          ? results.map((item) => {
              // A result is a booking link only when the API would accept that booking: a direct service with no published
              // slot says so instead, so nobody lands on a form they cannot send.
              const state = bookingState(item);
              const cta = bookingCta(state, item.id);
              return (
                <article
                  className={features.FACILITY_CARD_PHOTO && item.photoThumbUrl ? 'result-card result-card-photo' : 'result-card'}
                  key={item.id}
                >
                  {features.FACILITY_CARD_PHOTO && item.photoThumbUrl && (
                    <a className="result-card-media" href={`/clinic/${item.branch.id}`} tabIndex={-1} aria-hidden="true">
                      <img src={`${mediaBase}${item.photoThumbUrl}`} alt="" width={480} height={270} loading="lazy" decoding="async" />
                    </a>
                  )}
                  <div>
                    {features.FEATURED_PLACEMENT && item.isFeatured && <span className="ad-mark">إعلان</span>}
                    <span className="result-type">
                      {({ CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' } as Record<string, string>)[
                        item.medicalService.category
                      ] ?? 'خدمة'}{' '}
                      · موثّق
                    </span>
                    <h2>{item.medicalService.nameAr}</h2>
                    <p>
                      {item.branch.organization.name}
                      {/* Same rule as the booking summary: the branch line is only drawn when it names a branch the
                          organisation's own name does not — otherwise the card read «صيدلية د. رائف شمس · صيدلية د. رائف شمس». */}
                      {item.branch.name.trim() !== item.branch.organization.name.trim() ? ` · ${item.branch.name}` : ''}
                    </p>
                    <p>
                      {item.branch.village.nameAr}، مركز {item.branch.village.district.nameAr}
                    </p>
                    {item.doctor && (
                      <p>
                        {item.doctor.publicProfileEnabled ? (
                          <a className="result-link" href={doctorProfileHref(item.doctor.id)}>
                            د. {doctorName(item.doctor.fullName)}
                          </a>
                        ) : (
                          `د. ${doctorName(item.doctor.fullName)}`
                        )}
                        {item.doctor.specialties.length > 0 && ` · ${item.doctor.specialties.map((x) => x.specialty.nameAr).join('، ')}`}
                        {features.DOCTOR_VIDEOS && item.doctor.hasVideo && <span className="result-type">فيه فيديو</span>}
                      </p>
                    )}
                    {item.medicalService.description && <p>{item.medicalService.description}</p>}
                  </div>
                  <div className="result-meta">
                    {typeof item.price === 'number' && (
                      <span data-result-price>{`${item.price} ${item.currency === 'EGP' || !item.currency ? 'جنيه' : item.currency}`}</span>
                    )}
                    <span>
                      {state === 'BOOKABLE'
                        ? 'حجز مباشر على المواعيد المتاحة'
                        : state === 'REQUEST'
                          ? 'طلب حجز تؤكده المنشأة'
                          : state === 'NO_SLOTS'
                            ? 'مفيش مواعيد منشورة — اطلب حجز'
                            : 'اتصل بالمكان'}
                    </span>
                    {state === 'BOOKABLE' && item.nextSlotAt && <span>{`أقرب موعد: ${nextFmt.format(new Date(item.nextSlotAt))}`}</span>}
                  </div>
                  <div className="result-actions">
                    {cta.href && (
                      <a className="btn btn-accent" href={cta.href}>
                        {cta.label}
                      </a>
                    )}
                    {item.branch.phone && (
                      <TrackLink
                        className="result-link"
                        href={`tel:${item.branch.phone}`}
                        event={{ type: 'CONTACT_TAP', contactKind: 'CALL', organizationId: item.branch.organizationId }}
                      >
                        اتصال
                      </TrackLink>
                    )}
                    <a className="result-link" href={`/provider?id=${item.id}`}>
                      التفاصيل
                    </a>
                    <a className="result-link" href={`/clinic/${item.branch.id}`}>
                      صفحة المكان
                    </a>
                  </div>
                </article>
              );
            })
          : null}

        {/* The directory's own places: a pharmacy or a lab with no online booking is still an answer, and the visitor
          can call it, message it or open its location right here. */}
        {places.items.length > 0 && (
          <section data-places-section aria-label="أماكن">
            <SectionHeader
              title="أماكن في الدليل"
              meta={
                <span className="section-head__meta" data-places-count>
                  {places.count} مكان
                </span>
              }
            />
            {cards ? (
              <div className="directory-grid">
                {shownPlaces.slice(0, PLACES_SHOWN).map((p) => (
                  <FacilityCard key={p.id} place={p} showPhoto={features.FACILITY_CARD_PHOTO} />
                ))}
              </div>
            ) : (
              <div className="results-list">
                {shownPlaces.slice(0, PLACES_SHOWN).map((p) => {
                  const open = openNowLabel(p.openNow);
                  return (
                    <article className="result-card" key={p.id} data-place-card>
                      <div>
                        <span className="result-type">
                          {KIND_AR[p.kind] ?? p.kind} · {p.specialtyAr}
                        </span>
                        {open && <span className={`open-now ${open.tone}`}>{open.text}</span>}
                        <h2>
                          <a className="card-title-link" href={`/directory/place/${p.id}`}>
                            {p.nameAr}
                          </a>
                        </h2>
                        <p>
                          {p.villageNameAr}
                          {p.addressText ? ` · ${p.addressText}` : ''}
                        </p>
                        <p className="note">
                          {p.phone ? (
                            <>
                              تليفون: <span dir="ltr">{phoneDisplay(p.phone)}</span>
                            </>
                          ) : (
                            'لا يوجد رقم هاتف منشور'
                          )}
                        </p>
                      </div>
                      <div className="result-actions">
                        <a className="btn btn-brand" href={`/directory/place/${p.id}`}>
                          التفاصيل
                        </a>
                        {p.phone && (
                          <TrackLink
                            className="btn btn-ghost"
                            href={phoneTel(p.phone)}
                            event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: p.id }}
                          >
                            اتصال
                          </TrackLink>
                        )}
                        {p.phone && phoneIsMobile(p.phone) && (
                          <TrackLink
                            className="btn btn-ghost"
                            href={phoneWa(p.phone)}
                            event={{ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: p.id }}
                            rel="nofollow noopener"
                            target="_blank"
                          >
                            واتساب
                          </TrackLink>
                        )}
                        <a
                          className="btn btn-ghost"
                          href={placeMapsHref(p.nameAr, p.villageNameAr)}
                          rel="nofollow noopener"
                          target="_blank"
                        >
                          الخريطة
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {places.count > PLACES_SHOWN && (
              <p className="note">
                <a href={directoryHref}>اعرض كل الأماكن ({places.count})</a>
              </p>
            )}
          </section>
        )}

        {/* «عند مين الدوا ده؟»: the pharmacy and lab catalogs, so a patient looking for a medicine or a test sees the
          places that actually list it instead of only the places whose name happens to match. */}
        {catalog.items.length > 0 && (
          <section data-catalog-section aria-label="دوا أو تحليل">
            <SectionHeader
              title="دوا أو تحليل عند مين"
              meta={
                <span className="section-head__meta" data-catalog-count>
                  {catalog.count} نتيجة
                </span>
              }
            />
            <div className="results-list">
              {catalog.items.map((item) => (
                <article className="result-card" key={item.id} data-catalog-card>
                  <div>
                    <span className="result-type">
                      {KIND_AR[item.place.kind] ?? item.place.kind}
                      {item.categoryAr ? ` · ${item.categoryAr}` : ''}
                    </span>
                    <h2>
                      <a className="card-title-link" href={item.place.href}>
                        {item.nameAr}
                      </a>
                    </h2>
                    <p>
                      {item.place.nameAr} · {item.place.villageNameAr}
                    </p>
                    <p className="note">
                      {item.price === null ? 'السعر مش منشور' : `${item.price} ${item.currency === 'EGP' ? 'جنيه' : item.currency}`} ·{' '}
                      {item.isAvailable ? 'متوفر دلوقتي' : 'غير متوفر دلوقتي'}
                    </p>
                  </div>
                  <div className="result-actions">
                    <a className="btn btn-brand" href={item.place.href}>
                      صفحة المكان
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {!results.length && !places.items.length && !doctors.length && !catalog.items.length && (
          <div className="empty-state">
            <h2>لا توجد نتائج لهذا البحث</h2>
            <p>{band ? 'مفيش خدمة بسعر في الفئة دي. جرّب «أي سعر» أو فئة تانية.' : 'جرّب كلمة أخرى، أو اعرض كل الأماكن في الدليل.'}</p>
            {directoryOn && (
              <p>
                <a className="btn btn-brand" href="/directory">
                  اعرض دليل الأماكن
                </a>
              </p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
