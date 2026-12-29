import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteFooter from '../../../_components/SiteFooter';
import DirectoryFilters from '../../../_components/DirectoryFilters';
import FacilityCard from '../../../_components/FacilityCard';
import ResultCard from '../../../_components/ResultCard';
import { getSiteContact } from '../../../_lib/site-contact';
import { getVillagePlaces, listSpecialtyGroups, listVillagePages } from '../../../_lib/facility-data';
import { getFeatures } from '../../../_lib/features';
import { KIND_AR } from '../../../_lib/kinds';
import { jsonLdScript, villageJsonLd, villageMetadata } from '../../../_lib/seo';
import { nextSlotLabel, specialtyVillagePath } from '../../../_lib/seo-pages';
import SiteHeader from '../../../_components/SiteHeader';
import Breadcrumbs from '../../../_components/Breadcrumbs';
import VillageBlock from '../../../_components/VillageBlock';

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
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  nextSlotAt?: string | null;
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  isFeatured?: boolean;
  nextSlots?: { startsAt: string; serviceId?: string }[] | null;
  specialtyGroupNameAr?: string;
};

/** The public directory stays off until the owner turns it on, and so do the village pages that come from it. */
const isEnabled = () => process.env.PUBLIC_DIRECTORY_ENABLED === 'true';
const villageName = (raw: string) => decodeURIComponent(raw).trim();

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const nameAr = villageName((await params).name);
  if (!isEnabled() || !nameAr) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const places = await getVillagePlaces(nameAr);
  if (!places.length) return { title: 'ميعادك', robots: { index: false, follow: true } };
  const items = places as unknown as Listing[];
  // The sections this village actually holds, so its description names them instead of promising the whole taxonomy.
  const sections = [...new Set(items.map((l) => l.specialtyGroupNameAr ?? l.specialtyAr).filter(Boolean))];
  return villageMetadata(nameAr, places.length, {
    specialties: sections,
    nextSlot: nextSlotLabel(items.map((l) => l.nextSlotAt ?? null)),
  });
}

export default async function VillagePage({ params }: { params: Params }) {
  const nameAr = villageName((await params).name);
  // The breadcrumb is the way up this page, so the lone «رجوع» row is not drawn here.
  const header = <SiteHeader back={false} />;

  if (!isEnabled() || !nameAr) notFound();
  const [places, villages, features, groups] = await Promise.all([
    getVillagePlaces(nameAr),
    listVillagePages(),
    getFeatures(),
    listSpecialtyGroups(),
  ]);
  if (!places.length) notFound();

  const items = places as unknown as Listing[];
  const cards = features.FACILITY_CARD;
  const search = (l: Listing) =>
    `${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`;
  const filterItems = items.map((l) => ({
    id: l.id,
    kind: l.kind,
    specialtyAr: l.specialtyGroupNameAr ?? l.specialtyAr,
    villageNameAr: l.villageNameAr,
    openNow: l.openNow,
    search: search(l),
  }));
  // The other villages that hold places, so the page is a door to the rest of the directory rather than a dead end.
  const others = villages.filter((v) => v.nameAr !== nameAr).slice(0, 12);
  const sections = new Map<string, Listing[]>();
  for (const l of items) {
    const key = l.specialtyGroupNameAr ?? l.specialtyAr;
    const list = sections.get(key) ?? [];
    list.push(l);
    sections.set(key, list);
  }
  // Each section's own page for this village, when the directory knows the group behind the name: a place page, a
  // village page and «أسنان في إبيانة» are three doors to the same clinic, and Google walks all three from here.
  const groupOf = new Map(groups.map((g) => [g.nameAr, g]));
  const sectionLinks = [...sections.entries()].map(([name, list]) => {
    const group = groupOf.get(name);
    return { name, list, href: group ? specialtyVillagePath(group, nameAr) : null };
  });

  // The speciality with the most places starts open: a visitor lands on something they can act on, not on a wall of
  // closed headings.
  const largestSection = [...sections.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0];

  return (
    <main className="shell search-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(villageJsonLd(nameAr, places)) }} />
      {header}
      <section className="results-head page-head">
        <div data-village-breadcrumb>
          <Breadcrumbs items={[{ label: 'الرئيسية', href: '/' }, { label: 'ميعادك', href: '/directory' }, { label: nameAr }]} />
        </div>
        <p className="eyebrow">مطوبس وقراها</p>
        <h1 className="page-title">دكاترة وعيادات وصيدليات ومعامل {nameAr}</h1>
        <p data-village-summary>
          {items.length} مكان في {nameAr}
          {sections.size ? `: ${[...sections.keys()].slice(0, 6).join('، ')}` : ''}، بعناوينهم وتليفوناتهم ومواعيد العمل والتخصصات المتاحة
          في البلد.
        </p>
        <DirectoryFilters items={filterItems} kindLabels={KIND_AR} initial={{ village: nameAr }} hideSpecialty syncUrl={false} />
      </section>
      {/* One block per speciality, closed by default so a village with ninety places reads as five headings instead of
          ninety cards. The block with the most places starts open, so the page is never a set of questions with no
          answer. Every place is still in the HTML inside its block: the limits below hide cards with CSS, and the
          «شوف الكل» toggle is a checkbox, so nothing here depends on JavaScript to exist or to open. */}
      <section className="results-list" aria-live="polite">
        {[...sections.entries()].map(([section, list], index) => (
          <section key={section} data-dir-group>
            <VillageBlock name={section} count={list.length} defaultOpen={section === largestSection}>
              <input
                type="checkbox"
                className="village-block__toggle"
                id={`village-all-${index + 1}`}
                aria-label={`اعرض كل أماكن ${section}`}
              />
              <div className="directory-grid village-block__grid">
                {list.map((l) =>
                  cards ? (
                    <FacilityCard key={l.id} place={l} showPhoto={features.FACILITY_CARD_PHOTO} />
                  ) : (
                    <ResultCard key={l.id} place={l} kindLabel={KIND_AR[l.kind] ?? l.kind} search={search(l)} />
                  ),
                )}
              </div>
              {list.length > 4 && (
                <label
                  className={list.length > 6 ? 'village-block__more' : 'village-block__more village-block__more--phone'}
                  htmlFor={`village-all-${index + 1}`}
                >
                  شوف الـ{list.length} كلهم
                </label>
              )}
            </VillageBlock>
          </section>
        ))}
        <div className="empty-state" data-dir-empty hidden>
          <h2>مفيش نتائج للفلتر ده</h2>
          <p>جرّب تشيل الفلتر أو تختار نوع مكان تاني.</p>
        </div>
      </section>
      {sectionLinks.some((row) => row.href) && (
        <section className="manage-panel" aria-label="التخصصات في القرية" data-village-specialties>
          <h2>التخصصات في {nameAr}</h2>
          <div className="dir-filter-row">
            {sectionLinks.map((row) =>
              row.href ? (
                <a key={row.name} className="dir-filter-tab" href={row.href}>
                  {row.name}
                  <span className="n">{row.list.length}</span>
                </a>
              ) : null,
            )}
          </div>
        </section>
      )}
      {others.length > 0 && (
        <section className="manage-panel" aria-label="قرى تانية" data-village-others>
          <h2>قرى قريبة</h2>
          <div className="dir-filter-row">
            {others.map((v) => (
              <a key={v.nameAr} className="dir-filter-tab" href={`/directory/village/${encodeURIComponent(v.nameAr)}`}>
                {v.nameAr}
                <span className="n">{v.count}</span>
              </a>
            ))}
          </div>
          <p className="note">
            <a href="/directory">شوف كل الأماكن</a> · <a href="/register-clinic">سجّل مكانك</a>
          </p>
        </section>
      )}
      <SiteFooter contact={await getSiteContact()} />
    </main>
  );
}
