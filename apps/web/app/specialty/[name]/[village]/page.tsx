import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteFooter from '../../../_components/SiteFooter';
import SiteHeader from '../../../_components/SiteHeader';
import FacilityCard from '../../../_components/FacilityCard';
import ResultCard from '../../../_components/ResultCard';
import { getSiteContact } from '../../../_lib/site-contact';
import { findSpecialtyGroupBySlug, getSpecialtyPlaces, listVillagePages } from '../../../_lib/facility-data';
import { getFeatures } from '../../../_lib/features';
import { KIND_AR } from '../../../_lib/kinds';
import { jsonLdScript } from '../../../_lib/seo';
import {
  collectionJsonLd,
  collectionMetadata,
  getSeoPageOverrides,
  placeWord,
  specialtyCopy,
  specialtyCrumbs,
  specialtyPath,
  specialtySlug,
  specialtyVillageCopy,
  specialtyVillageKey,
  specialtyVillagePath,
  type SpecialtyFacts,
} from '../../../_lib/seo-pages';

export const dynamic = 'force-dynamic';

type Params = Promise<{ name: string; village: string }>;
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

/**
 * The village a page is about, matched by the same slug the address carries.
 *
 * The list is the directory's own village pages, so a village with no place in it has no address here either: a page
 * for «أسنان في قرية مفيهاش أسنان» would be a page Google reads as a thin duplicate, not a door to anything.
 */
async function villageFromSlug(slug: string): Promise<string | null> {
  const villages = await listVillagePages();
  const wanted = slug.trim();
  return villages.find((village) => specialtySlug(village.nameAr) === wanted)?.nameAr ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { name, village } = await params;
  const slug = decodeURIComponent(name).trim();
  if (!isEnabled() || !slug) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const group = await findSpecialtyGroupBySlug(slug);
  const villageNameAr = await villageFromSlug(decodeURIComponent(village));
  if (!group || !villageNameAr) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const places = (await getSpecialtyPlaces(group.key, villageNameAr)) as unknown as Listing[];
  const facts: SpecialtyFacts = {
    group: { key: group.key, nameAr: group.nameAr, kind: group.kind, count: places.length },
    count: places.length,
    villages: [],
    nextSlotLabel: nextSlotLabel(places),
  };
  const overrides = await getSeoPageOverrides();
  const copy = specialtyVillageCopy(facts, villageNameAr, overrides[specialtyVillageKey(group.key, villageNameAr)]);
  return collectionMetadata(copy, specialtyVillagePath(group, villageNameAr));
}

export default async function SpecialtyVillagePage({ params }: { params: Params }) {
  const { name, village } = await params;
  const slug = decodeURIComponent(name).trim();
  const villageNameAr = await villageFromSlug(decodeURIComponent(village));
  if (!isEnabled() || !slug || !villageNameAr) notFound();
  const group = await findSpecialtyGroupBySlug(slug);
  if (!group) notFound();

  const [places, features, overrides, contact] = await Promise.all([
    getSpecialtyPlaces(group.key, villageNameAr),
    getFeatures(),
    getSeoPageOverrides(),
    getSiteContact(),
  ]);
  // A village that holds nothing in this specialty has no page: the specialty page lists the villages that do, and a
  // link to an empty page is a link Google follows once and then ignores.
  if (!places.length) notFound();

  const items = places as unknown as Listing[];
  const facts: SpecialtyFacts = {
    group: { key: group.key, nameAr: group.nameAr, kind: group.kind, count: items.length },
    count: items.length,
    villages: [],
    nextSlotLabel: nextSlotLabel(items),
  };
  const copy = specialtyVillageCopy(facts, villageNameAr, overrides[specialtyVillageKey(group.key, villageNameAr)]);
  const crumbs = specialtyCrumbs(group, villageNameAr);
  const cards = features.FACILITY_CARD;
  const search = (l: Listing) =>
    `${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`;

  return (
    <main className="shell search-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            collectionJsonLd({
              copy,
              path: specialtyVillagePath(group, villageNameAr),
              crumbs,
              places,
              villageNameAr,
            }),
          ),
        }}
      />
      <SiteHeader />
      <section className="results-head page-head">
        <nav className="note" aria-label="مسار الصفحة" data-specialty-village-breadcrumb>
          {crumbs.map((crumb, index) => (
            <span key={crumb.path}>
              {index > 0 && ' · '}
              {index === crumbs.length - 1 ? <span>{crumb.name}</span> : <a href={crumb.path}>{crumb.name}</a>}
            </span>
          ))}
        </nav>
        <p className="eyebrow">{villageNameAr}</p>
        <h1 className="page-title">{copy.heading}</h1>
        <p data-specialty-village-intro>{copy.intro}</p>
      </section>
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
      <section className="manage-panel" aria-label="روابط تانية" data-specialty-village-links>
        <p className="note">
          <a href={specialtyPath(group)}>كل {group.nameAr} في مطوبس وقُراها</a> ·{' '}
          <a href={`/directory/village/${encodeURIComponent(villageNameAr)}`}>كل الأماكن في {villageNameAr}</a> ·{' '}
          <a href="/directory">دليل الأماكن الطبية</a>
        </p>
      </section>
      <SiteFooter contact={contact} />
    </main>
  );
}
