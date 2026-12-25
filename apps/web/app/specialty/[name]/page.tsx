import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteFooter from '../../_components/SiteFooter';
import SiteHeader from '../../_components/SiteHeader';
import FacilityCard from '../../_components/FacilityCard';
import ResultCard from '../../_components/ResultCard';
import { getSiteContact } from '../../_lib/site-contact';
import { findSpecialtyGroupBySlug, getSpecialtyPlaces, listSpecialtyGroups } from '../../_lib/facility-data';
import { getFeatures } from '../../_lib/features';
import { KIND_AR } from '../../_lib/kinds';
import { jsonLdScript } from '../../_lib/seo';
import {
  collectionJsonLd,
  collectionMetadata,
  getSeoPageOverrides,
  placeWord,
  specialtyCopy,
  specialtyCrumbs,
  specialtyKey,
  specialtyPath,
  specialtyVillagePath,
  type SpecialtyFacts,
} from '../../_lib/seo-pages';

export const dynamic = 'force-dynamic';

type Params = Promise<{ name: string }>;
type Listing = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  nextSlotAt?: string | null;
  specialtyGroupNameAr?: string;
};

/** The public directory stays off until the owner turns it on, and so do the specialty pages that come from it. */
const isEnabled = () => process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

/** The earliest appointment anyone can book here, as «النهاردة ٦:٣٠ م». Null when nobody has a free slot. */
function nextSlotLabel(places: Listing[]): string | null {
  const times = places
    .map((place) => (place.nextSlotAt ? new Date(place.nextSlotAt) : null))
    .filter((date): date is Date => !!date && !Number.isNaN(date.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  if (!times.length) return null;
  const first = times[0];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(new Date());
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(first);
  const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(first);
  if (day === today) return `النهاردة ${clock}`;
  const date = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(first);
  return `${date} ${clock}`;
}

/** What the page knows: the section, how many places, the villages that hold them, and the nearest free slot. */
async function factsOf(
  groupKey: string,
  nameAr: string,
  kind: 'SPECIALITY' | 'PLACE_TYPE',
  count: number,
  places: Listing[],
): Promise<SpecialtyFacts> {
  const villages = new Map<string, number>();
  for (const place of places) villages.set(place.villageNameAr, (villages.get(place.villageNameAr) ?? 0) + 1);
  return {
    group: { key: groupKey, nameAr, kind, count },
    count,
    villages: [...villages.entries()].map(([village, n]) => ({ nameAr: village, count: n })).sort((a, b) => b.count - a.count),
    nextSlotLabel: nextSlotLabel(places),
  };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).name).trim();
  if (!isEnabled() || !slug) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const group = await findSpecialtyGroupBySlug(slug);
  if (!group) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const places = (await getSpecialtyPlaces(group.key)) as unknown as Listing[];
  const facts = await factsOf(group.key, group.nameAr, group.kind, places.length, places);
  const overrides = await getSeoPageOverrides();
  const copy = specialtyCopy(facts, overrides[specialtyKey(group.key)]);
  return collectionMetadata(copy, specialtyPath(group));
}

export default async function SpecialtyPage({ params }: { params: Params }) {
  const slug = decodeURIComponent((await params).name).trim();
  if (!isEnabled() || !slug) notFound();
  const group = await findSpecialtyGroupBySlug(slug);
  if (!group) notFound();

  const [places, features, groups, overrides, contact] = await Promise.all([
    getSpecialtyPlaces(group.key),
    getFeatures(),
    listSpecialtyGroups(),
    getSeoPageOverrides(),
    getSiteContact(),
  ]);
  const items = places as unknown as Listing[];
  const facts = await factsOf(group.key, group.nameAr, group.kind, items.length, items);
  const copy = specialtyCopy(facts, overrides[specialtyKey(group.key)]);
  const crumbs = specialtyCrumbs(group);
  const cards = features.FACILITY_CARD;
  const search = (l: Listing) =>
    `${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`;
  // The other sections, so the page is a door to the rest of the directory: the busiest first, and the one this page is
  // about left out of its own list.
  const others = groups
    .filter((row) => row.key !== group.key && row.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return (
    <main className="shell search-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(collectionJsonLd({ copy, path: specialtyPath(group), crumbs, places })) }}
      />
      <SiteHeader />
      <section className="results-head page-head">
        <nav className="note" aria-label="مسار الصفحة" data-specialty-breadcrumb>
          {crumbs.map((crumb, index) => (
            <span key={crumb.path}>
              {index > 0 && ' · '}
              {index === crumbs.length - 1 ? <span>{crumb.name}</span> : <a href={crumb.path}>{crumb.name}</a>}
            </span>
          ))}
        </nav>
        <p className="eyebrow">مطوبس وقراها</p>
        <h1 className="page-title">{copy.heading}</h1>
        <p data-specialty-intro>{copy.intro}</p>
      </section>

      {items.length > 0 ? (
        <>
          <section className="results-list" aria-live="polite">
            <div className="section-heading">
              <h2>{group.nameAr}</h2>
              <span data-dir-count>
                {items.length} {placeWord(items.length)}
              </span>
            </div>
            <div className="directory-grid">
              {items.map((l) =>
                cards ? (
                  <FacilityCard key={l.id} place={l} showPhoto={features.FACILITY_CARD_PHOTO} />
                ) : (
                  <ResultCard key={l.id} place={l} kindLabel={KIND_AR[l.kind] ?? l.kind} search={search(l)} />
                ),
              )}
            </div>
          </section>

          {facts.villages.length > 0 && (
            <section className="manage-panel" aria-label="التخصص في القرى" data-specialty-villages>
              <h2>{group.nameAr} في قرى مطوبس</h2>
              <div className="dir-filter-row">
                {facts.villages.map((village) => (
                  <a key={village.nameAr} className="dir-filter-tab" href={specialtyVillagePath(group, village.nameAr)}>
                    {village.nameAr}
                    <span className="n">{village.count}</span>
                  </a>
                ))}
              </div>
              <p className="note">
                <a href="/directory">شوف كل الأماكن</a> · <a href="/register-clinic">سجّل مكانك</a>
              </p>
            </section>
          )}
        </>
      ) : (
        // A section nobody has listed a place in yet still has a page: a patient who looks for it learns the truth in one
        // glance, and the page is where the first place in it will appear. Google is told not to index it.
        <section className="manage-panel" data-specialty-empty>
          <h2>لسه مفيش {group.nameAr} مسجّلين في مطوبس</h2>
          <p>
            الصفحة دي جزء من دليل مطوبس الطبي، وأول ما يتضاف مكان في {group.nameAr} هيظهر هنا على طول. في نفس الوقت تقدر تدور على التخصصات
            اللي فيها أماكن دلوقتي.
          </p>
          <p className="note">
            <a href="/directory">دليل الأماكن الطبية</a> · <a href="/search">ابحث بالاسم</a> ·{' '}
            <a href="/register-clinic">سجّل مكانك على ميعاد</a>
          </p>
        </section>
      )}

      {others.length > 0 && (
        <section className="manage-panel" aria-label="تخصصات تانية" data-specialty-others>
          <h2>تخصصات تانية</h2>
          <div className="dir-filter-row">
            {others.map((row) => (
              <a key={row.key} className="dir-filter-tab" href={specialtyPath(row)}>
                {row.nameAr}
                <span className="n">{row.count}</span>
              </a>
            ))}
          </div>
        </section>
      )}
      <SiteFooter contact={contact} />
    </main>
  );
}
