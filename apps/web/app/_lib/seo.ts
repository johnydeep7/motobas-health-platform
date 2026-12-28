import type { DoctorSummary } from './doctor-profile-model';
// What Google reads about a place: the page title, the description, the canonical link, the social
// preview and the structured data. Everything is built from what the facility itself filled in, and
// every link points at the facility's own page on this site.
import type { Metadata } from 'next';
import { FACILITY_TYPE_AR, facilityShape, hoursToShow } from './facility';
import { absoluteUrl, publicUrl, siteUrl } from './site';
import { KIND_AR } from './kinds';

export const SITE_NAME = 'ميعاد';
/** The directory covers Mutubas and its villages, all inside Kafr El Sheikh. */
export const GOVERNORATE_AR = 'كفر الشيخ';
const SITE_DESCRIPTION = 'ابحث عن الأطباء والعيادات والصيدليات ومعامل التحاليل ومراكز الأشعة في مطوبس وقراها، واحجز ميعادك من غير حساب.';

const WEEKDAY_SCHEMA = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export type HourRow = { weekday: number; opensAt: string; closesAt: string };

/** One step of a page's trail, as the visible breadcrumb and the structured data both name it. */
export type Breadcrumb = { name: string; path: string };

/**
 * The trail Google shows in place of the raw address under a result.
 *
 * The same crumbs the page draws are the ones the structured data carries, so a page can never tell Google it sits
 * somewhere it does not. A place page is four steps deep (home › directory › village › place) and that is the shortest
 * honest path a crawler can walk from the front page to a pharmacy in إبيانة.
 */
export function breadcrumbJsonLd(crumbs: Breadcrumb[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** The part of a facility page's data that search engines read. Same shape the API returns. */
export type SeoClinic = {
  id: string;
  name: string;
  addressLine: string;
  phone: string | null;
  /** «واتساب»: the number a one-tap message opens, resolved by the API from the branch's own record; null = no button. */
  whatsapp?: string | null;
  latitude: number | null;
  longitude: number | null;
  village: { nameAr: string; district: { nameAr: string; governorate?: { nameAr: string } } };
  organization: { id: string; name: string; type: string; description: string | null; logoUrl: string | null };
  hours: HourRow[];
  services: Array<{
    id: string;
    price: number | string | null;
    currency: string | null;
    medicalService: { nameAr: string; description: string | null };
  }>;
  facility?: {
    photos: Array<{ id: string; url: string }>;
    items: Array<{ id: string; nameAr: string; description: string | null; price: number | null; currency: string; isAvailable: boolean }>;
    publishedHours: HourRow[];
  };
};

/** A directory place (gathered from public sources, maybe not linked to a facility account yet). */
export type PlaceHourWindow = { opensAt: string; closesAt: string; endsNextDay?: boolean };
export type PlaceHours = {
  note: string | null;
  checkedAt: string | null;
  days: Array<{ weekday: number; closed: boolean; windows: PlaceHourWindow[] }>;
};

export type SeoPlace = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  /** True when nobody has set the place's speciality, so `specialtyAr` carries the API's "not set" label, not one. */
  needsSpecialty?: boolean;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** How good that coordinate is, from the record: a village-centre pin is not the clinic's door. */
  coordinatePrecision?: 'exact' | 'approximate' | 'unknown';
  /** What an approximate point is, in Arabic: مركز القرية، منتصف الشارع، علامة مميزة قريبة. */
  coordinateBasisAr?: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  hours?: PlaceHours | null;
  /** «مفتوح دلوقتي» from the stored hours: OPEN, CLOSED, UNKNOWN when today's hours were never published. */
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
};

export type PlaceBooking = {
  linked: boolean;
  doctors?: DoctorSummary[];
  organization?: { id: string; name: string; verification: string };
  /** The linked clinic's active branches: the place's own page lives on a branch, so a linked place points at them. */
  branches?: Array<{ id: string; name: string }>;
  /**
   * The hours this place page shows. The API works them out from the same source the facility's own page uses (the
   * published schedule, then the hours the facility typed in), so the two pages cannot show a different closing time;
   * a place with no facility hours falls back to the public source, and says so.
   */
  hours?: { source: 'published' | 'profile' | 'public'; days: PlaceHours['days'] } | null;
  /** «مفتوح دلوقتي», read off the same rows as `hours`. */
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  services: Array<{
    id: string;
    name: string;
    doctor: string | null;
    bookingMode: string;
    bookingState?: string;
    price: number | null;
    priceVerified?: boolean;
    currency: string;
    durationMinutes: number | null;
    slots?: Array<{ id: string; startsAt: string; remaining: number }>;
  }>;
};

/** The schema.org type of a facility, by what kind of place it is. */
export const SCHEMA_TYPE_BY_ORG: Record<string, string> = {
  CLINIC: 'MedicalClinic',
  INDIVIDUAL_PRACTICE: 'MedicalClinic',
  MEDICAL_COMPLEX: 'MedicalClinic',
  LABORATORY: 'DiagnosticLab',
  RADIOLOGY: 'DiagnosticLab',
  PHARMACY: 'Pharmacy',
  HOSPITAL: 'Hospital',
  OPTICS: 'Optician',
  MEDICAL_SUPPLIES: 'MedicalBusiness',
};

/** The schema.org type of a directory place, by the kind the directory files it under. */
export const SCHEMA_TYPE_BY_KIND: Record<string, string> = {
  DOCTOR: 'Physician',
  CLINIC: 'MedicalClinic',
  PHARMACY: 'Pharmacy',
  LAB: 'DiagnosticLab',
  RADIOLOGY: 'DiagnosticLab',
  HOSPITAL: 'Hospital',
  FAMILY_HEALTH_UNIT: 'MedicalClinic',
  OPTICS: 'Optician',
  MEDICAL_SUPPLIES: 'MedicalBusiness',
};

/** Cuts text at a word boundary, so a meta description never ends mid-word. */
export function clip(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trim()}…`;
}

/** The Arabic words for a facility type, with a plain fallback. */
export function typeLabelOf(type: string | null | undefined): string {
  return (type && FACILITY_TYPE_AR[type]) || 'منشأة صحية';
}

function addressOfClinic(c: SeoClinic) {
  // Two different things, and they were the same field: the locality is the place's own village, the region is the
  // governorate it sits in. The district («مركز مطوبس») is neither — it was being read as the region, so every clinic
  // in the directory told Google it was in Mutubas and Kafr El Sheikh went unmentioned.
  return {
    '@type': 'PostalAddress',
    streetAddress: c.addressLine,
    addressLocality: c.village.nameAr,
    addressRegion: c.village.district.governorate?.nameAr || GOVERNORATE_AR,
    addressCountry: 'EG',
  };
}

function openingHours(rows: HourRow[]) {
  return rows
    .filter((h) => h.opensAt && h.closesAt)
    .map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${WEEKDAY_SCHEMA[h.weekday] ?? 'Sunday'}`,
      opens: h.opensAt,
      closes: h.closesAt,
    }));
}

/** The hours a patient sees: the published schedule when there is one, otherwise the ones the facility recorded. */
export function clinicHours(c: SeoClinic): HourRow[] {
  return hoursToShow(c.facility?.publishedHours, c.hours).rows;
}

// ---------------------------------------------------------------- facility page

/** "عيادة د.مني حسن سعد · عيادة في مطوبس" — the name a patient searches for first, then where it is. */
export function facilityTitle(c: SeoClinic): string {
  return `${c.organization.name} · ${typeLabelOf(c.organization.type)} في ${c.village.nameAr}`;
}

/** The line Google shows under the title: what the place wrote about itself, or the facts it did fill in. */
export function facilityDescription(c: SeoClinic): string {
  const intro = c.organization.description?.trim();
  if (intro && intro.length >= 60) return clip(intro, 200);
  const parts: string[] = [];
  if (intro) parts.push(intro);
  parts.push(`${typeLabelOf(c.organization.type)} في ${c.village.nameAr}، مركز ${c.village.district.nameAr}.`);
  const services = c.services.map((s) => s.medicalService.nameAr).slice(0, 4);
  if (services.length) parts.push(`خدمات: ${services.join('، ')}.`);
  if (c.addressLine) parts.push(`العنوان: ${c.addressLine}.`);
  if (c.phone) parts.push(`تليفون: ${c.phone}.`);
  return clip(parts.join(' '), 200);
}

/** The picture a share card shows: the facility's own photo first, then its logo. */
export function facilityImage(c: SeoClinic): string | null {
  const photo = c.facility?.photos?.[0]?.url;
  if (photo) return publicUrl(photo);
  return c.organization.logoUrl ?? null;
}

export function facilityMetadata(c: SeoClinic): Metadata {
  const url = absoluteUrl(`/clinic/${c.id}`);
  const title = facilityTitle(c);
  const description = facilityDescription(c);
  // A place with no photo of its own still shares as the site card, never as a card with no picture: a blank card is
  // what a shared link looks like when the clinic has not uploaded anything yet.
  const image = facilityImage(c);
  const card = image ? { url: image, alt: c.organization.name } : SHARE_IMAGE;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { type: 'website', locale: 'ar_EG', siteName: SITE_NAME, url, title, description, images: [card] },
    twitter: { card: 'summary_large_image', title, description, images: [card.url] },
  };
}

/** Everything Google needs to read the place without running a line of JavaScript. */
export function facilityJsonLd(c: SeoClinic): Record<string, unknown> {
  const url = absoluteUrl(`/clinic/${c.id}`);
  const shape = facilityShape(c.organization.type);
  const hours = clinicHours(c);
  const images = [...(c.facility?.photos ?? []).map((p) => publicUrl(p.url)), ...(c.organization.logoUrl ? [c.organization.logoUrl] : [])];
  const items = (c.facility?.items ?? []).filter((i) => i.price !== null && i.price !== undefined);
  const priced = c.services.filter((s) => s.price !== null && s.price !== undefined && Number.isFinite(Number(s.price)));
  const offers = [
    ...items.map((i) => ({
      '@type': 'Offer',
      name: i.nameAr,
      ...(i.description ? { description: i.description } : {}),
      itemOffered: { '@type': 'Product', name: i.nameAr },
      price: Number(i.price),
      priceCurrency: i.currency || 'EGP',
      availability: i.isAvailable ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    })),
    ...priced.map((s) => ({
      '@type': 'Offer',
      name: s.medicalService.nameAr,
      ...(s.medicalService.description ? { description: s.medicalService.description } : {}),
      itemOffered: { '@type': 'MedicalProcedure', name: s.medicalService.nameAr },
      price: Number(s.price),
      priceCurrency: s.currency || 'EGP',
    })),
  ];
  const prices = offers.map((o) => o.price).filter((p) => Number.isFinite(p));
  const specialties = [...new Set(c.services.map((s) => s.medicalService.nameAr))].slice(0, 8);

  return {
    '@context': 'https://schema.org',
    '@type': SCHEMA_TYPE_BY_ORG[c.organization.type] ?? 'MedicalClinic',
    '@id': `${url}#place`,
    name: c.organization.name,
    ...(c.name && c.name !== c.organization.name ? { alternateName: c.name } : {}),
    url,
    description: facilityDescription(c),
    areaServed: { '@type': 'AdministrativeArea', name: `${c.village.nameAr}، مركز ${c.village.district.nameAr}` },
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: absoluteUrl('/') },
    breadcrumb: breadcrumbJsonLd(clinicCrumbs(c)),
    ...(c.phone ? { telephone: c.phone } : {}),
    ...(images.length ? { image: images } : {}),
    ...(c.organization.logoUrl ? { logo: c.organization.logoUrl } : {}),
    address: addressOfClinic(c),
    ...(c.latitude !== null && c.longitude !== null
      ? { geo: { '@type': 'GeoCoordinates', latitude: c.latitude, longitude: c.longitude } }
      : {}),
    ...(hours.length ? { openingHoursSpecification: openingHours(hours) } : {}),
    currenciesAccepted: 'EGP',
    ...(prices.length ? { priceRange: `${Math.min(...prices)}–${Math.max(...prices)} جنيه` } : {}),
    ...(specialties.length ? { knowsAbout: specialties } : {}),
    ...(offers.length
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: shape === 'PRODUCTS' ? 'المنتجات والأسعار' : 'الخدمات والأسعار',
            itemListElement: offers,
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------- directory place page

export function kindLabelOf(kind: string | null | undefined): string {
  return (kind && KIND_AR[kind]) || 'مكان طبي';
}

/** The label the API hands back for a place whose speciality nobody has set yet: a note to the panel, not a speciality. */
const UNKNOWN_SPECIALTY = 'تخصص غير محدد';

/**
 * The place's speciality, or null while nobody has set one. «تخصص غير محدد» is how the API says "not set", and it must
 * never reach a title or a description: «عيادة تخصص غير محدد في مطوبس» is a database row, not a clinic, and it is what
 * Google would print next to a real place's name.
 */
export function specialtyOf(p: SeoPlace): string | null {
  if (p.needsSpecialty) return null;
  const specialty = (p.specialtyAr ?? '').trim();
  return specialty && specialty !== UNKNOWN_SPECIALTY ? specialty : null;
}

export function placeTitle(p: SeoPlace): string {
  const kind = kindLabelOf(p.kind);
  const specialty = specialtyOf(p);
  // The speciality rides in the title only once it is known; the place's own name and village carry it until then.
  const middle = specialty && specialty !== kind ? `${kind} ${specialty}` : kind;
  return `${p.nameAr} · ${middle} في ${p.villageNameAr}`;
}

export function placeDescription(p: SeoPlace, booking?: PlaceBooking | null): string {
  const parts: string[] = [`${p.nameAr}: ${kindLabelOf(p.kind)} في ${p.villageNameAr}، مركز مطوبس.`];
  const specialty = specialtyOf(p);
  if (specialty) parts.push(`التخصص: ${specialty}.`);
  if (p.addressText) parts.push(`العنوان: ${p.addressText}.`);
  if (p.phone) parts.push(`تليفون: ${p.phone}.`);
  const priced = (booking?.services ?? []).filter((s) => s.price !== null).slice(0, 3);
  if (priced.length) parts.push(`خدمات بأسعار: ${priced.map((s) => `${s.name} ${s.price} جنيه`).join('، ')}.`);
  // «احجز» is what the person searching types, and it is only said on a page that can actually take a booking.
  if ((booking?.services ?? []).length) parts.push('تقدر تحجز ميعاد من غير حساب.');
  if (p.verification !== 'VERIFIED') parts.push('البيانات دي اتجمعت من مصدر عام ولسه محتاجة تأكيد بالتليفون.');
  return clip(parts.join(' '), 200);
}

// ---------------------------------------------------------------- the shared link card

/**
 * The picture a shared link shows.
 *
 * Every page that builds its own `openGraph` object replaces the layout's wholesale — Next does not merge them — so a
 * page that forgets `images` shares as a card with no picture at all. The home page did exactly that until 20 December
 * 2026, which is the page he shares with clinics. One constant, used by every builder here and by the pages that write
 * their own metadata, so a new page cannot quietly lose the picture.
 */
export const SHARE_IMAGE = { url: '/og.png', width: 1200, height: 630, alt: 'ميعاد — دليل مطوبس الطبي' };

/**
 * The share card for one page: its title, its description, its address, and the site's picture.
 *
 * `twitter.card` is the large card because the picture is the point: a small card drops it entirely.
 */
export function shareCard({ title, description, url }: { title: string; description: string; url: string }) {
  return {
    openGraph: { type: 'website' as const, locale: 'ar_EG', siteName: SITE_NAME, url, title, description, images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image' as const, title, description, images: [SHARE_IMAGE.url] },
  };
}

/** The trail a place page draws: home › the directory › its village › the place itself. */
export function placeCrumbs(p: SeoPlace): Breadcrumb[] {
  return [
    { name: 'الرئيسية', path: '/' },
    { name: 'ميعادك', path: '/directory' },
    { name: p.villageNameAr, path: `/directory/village/${encodeURIComponent(p.villageNameAr)}` },
    { name: p.nameAr, path: `/directory/place/${p.id}` },
  ];
}

/** The same trail for a facility's own page, which sits in the same village. */
export function clinicCrumbs(c: SeoClinic): Breadcrumb[] {
  return [
    { name: 'الرئيسية', path: '/' },
    { name: 'ميعادك', path: '/directory' },
    { name: c.village.nameAr, path: `/directory/village/${encodeURIComponent(c.village.nameAr)}` },
    { name: c.organization.name, path: `/clinic/${c.id}` },
  ];
}

export function placeMetadata(p: SeoPlace, booking?: PlaceBooking | null): Metadata {
  const url = absoluteUrl(`/directory/place/${p.id}`);
  const title = placeTitle(p);
  const description = placeDescription(p, booking);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url }),
  };
}

/** A place's structured data: the address, the phone, the point on the map, its hours and its bookable prices. */
export function placeJsonLd(p: SeoPlace, booking?: PlaceBooking | null): Record<string, unknown> {
  const url = absoluteUrl(`/directory/place/${p.id}`);
  // The hours Google reads are the hours the page shows: the facility's own when it has them, and the public source
  // only when it does not. Structured data that names a different closing time from the page is a wrong answer twice.
  const days = booking?.hours?.days ?? p.hours?.days ?? [];
  const hours = days
    .filter((d) => !d.closed && d.windows.length > 0)
    .flatMap((d) =>
      d.windows.map((w) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${WEEKDAY_SCHEMA[d.weekday] ?? 'Sunday'}`,
        opens: w.opensAt,
        closes: w.closesAt,
      })),
    );
  const priced = (booking?.services ?? []).filter((s) => s.price !== null);
  // A Decimal can arrive as a string; only a real number goes into the structured data.
  const lat = p.latitude === null || p.latitude === undefined ? null : Number(p.latitude);
  const lng = p.longitude === null || p.longitude === undefined ? null : Number(p.longitude);
  const point = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
  return {
    '@context': 'https://schema.org',
    '@type': SCHEMA_TYPE_BY_KIND[p.kind] ?? 'MedicalBusiness',
    '@id': `${url}#place`,
    name: p.nameAr,
    url,
    description: placeDescription(p, booking),
    // Where the place serves, and the trail from the front page to it: a crawler that lands on one pharmacy in a village
    // learns the directory and the village page exist, and a result shows «ميعاد › إبيانة › صيدلية النور» instead of a URL.
    areaServed: { '@type': 'AdministrativeArea', name: `${p.villageNameAr}، مركز مطوبس، ${GOVERNORATE_AR}` },
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: absoluteUrl('/') },
    breadcrumb: breadcrumbJsonLd(placeCrumbs(p)),
    ...(p.phone ? { telephone: p.phone } : {}),
    address: {
      '@type': 'PostalAddress',
      ...(p.addressText ? { streetAddress: p.addressText } : {}),
      addressLocality: p.villageNameAr,
      addressRegion: GOVERNORATE_AR,
      addressCountry: 'EG',
    },
    ...(point ? { geo: { '@type': 'GeoCoordinates', ...point } } : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(p.specialtyAr ? { knowsAbout: p.specialtyAr } : {}),
    ...(priced.length
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'الخدمات المتاحة للحجز',
            itemListElement: priced.map((s) => ({
              '@type': 'Offer',
              name: s.name,
              itemOffered: { '@type': 'MedicalProcedure', name: s.name },
              price: Number(s.price),
              priceCurrency: s.currency || 'EGP',
            })),
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------- home and directory

export function homeMetadata(): Metadata {
  // The words he chose for search stay in the home title and description, whatever the page's own heading says.
  const title = 'دكاترة وعيادات مطوبس وقراها | ميعاد';
  return {
    title: { absolute: title },
    description: SITE_DESCRIPTION,
    alternates: { canonical: absoluteUrl('/') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description: SITE_DESCRIPTION, url: absoluteUrl('/') }),
  };
}

/** The site itself: its name, its address, and the search box Google can point at. */
export function siteJsonLd(): Record<string, unknown> {
  const base = siteUrl();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        url: `${base}/`,
        name: SITE_NAME,
        inLanguage: 'ar-EG',
        description: SITE_DESCRIPTION,
        publisher: { '@id': `${base}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${absoluteUrl('/search')}?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        '@id': `${base}/#organization`,
        name: SITE_NAME,
        url: `${base}/`,
        areaServed: { '@type': 'AdministrativeArea', name: 'مركز مطوبس، كفر الشيخ، مصر' },
      },
    ],
  };
}

export function directoryMetadata(): Metadata {
  // The home page keeps the phrase he chose for search; the directory is the whole list of places, and it says that.
  // Both pages used to carry the identical title, which leaves Google two answers to one query and no way to tell
  // which page it is reading.
  const title = 'دليل الأماكن الطبية في مطوبس وقراها';
  const description =
    'دكاترة وعيادات وصيدليات ومعامل تحاليل ومراكز أشعة في مطوبس وقراها، بعناوينهم وتليفوناتهم ومواعيد العمل، والمواعيد المتاحة للحجز.';
  const url = absoluteUrl('/directory');
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url }),
  };
}

/** A later page of the directory: its own title, its own canonical link, so a crawler reads it as a page of its own. */
export function directoryPageMetadata(page: number): Metadata {
  const title = `دكاترة وعيادات مطوبس وقراها · صفحة ${page}`;
  const description = `صفحة ${page} من دليل دكاترة وعيادات وصيدليات ومعامل تحاليل ومراكز أشعة مطوبس وقراها، بعناوينهم وتليفوناتهم ومواعيد العمل.`;
  const url = absoluteUrl(`/directory/page/${page}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url }),
  };
}

/**
 * One village's page: its own title, its own description, and the facts it really holds.
 *
 * The description names the sections the village actually has («أسنان، صيدليات، معامل») instead of promising
 * «التخصصات المتاحة في البلد» to every village alike: two villages are two different pages to a person reading the
 * result, and Google reads the same difference.
 */
export function villageMetadata(
  nameAr: string,
  count: number,
  facts?: { specialties?: string[]; nextSlot?: string | null },
): Metadata {
  const title = `دكاترة وعيادات وصيدليات ${nameAr} (مطوبس)`;
  const sections = (facts?.specialties ?? []).filter(Boolean).slice(0, 4);
  const parts = count
    ? [`${count} مكان طبي في ${nameAr}، مركز مطوبس${sections.length ? `: ${sections.join('، ')}` : ''}`]
    : [`دكاترة وعيادات وصيدليات ومعامل تحاليل في ${nameAr}، مركز مطوبس`];
  parts.push('بعناوينهم وتليفوناتهم ومواعيد العمل');
  if (count && facts?.nextSlot) parts.push(`وأقرب ميعاد متاح للحجز ${facts.nextSlot}`);
  const description = clip(`${parts.join('، ')}.`, 200);
  const url = absoluteUrl(`/directory/village/${encodeURIComponent(nameAr)}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url }),
  };
}

/** A village page as Google reads it: where the page sits, and the places on it. */
export function villageJsonLd(nameAr: string, places: SeoPlace[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `دكاترة وعيادات وصيدليات ${nameAr}`,
    url: absoluteUrl(`/directory/village/${encodeURIComponent(nameAr)}`),
    isPartOf: { '@type': 'CollectionPage', name: 'دكاترة وعيادات مطوبس وقراها', url: absoluteUrl('/directory') },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: absoluteUrl('/') },
        { '@type': 'ListItem', position: 2, name: 'ميعادك', item: absoluteUrl('/directory') },
        { '@type': 'ListItem', position: 3, name: nameAr, item: absoluteUrl(`/directory/village/${encodeURIComponent(nameAr)}`) },
      ],
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: places.length,
      itemListElement: places.slice(0, 200).map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absoluteUrl(`/directory/place/${p.id}`),
        name: p.nameAr,
      })),
    },
  };
}

/**
 * The directory as one list Google can walk: each place, its page and where it is. A page of the directory lists the
 * places it draws, numbered from where the page starts, while the count stays the whole directory's — so the list on
 * page 3 is the third stretch of one list, not a list of its own.
 */
export function directoryJsonLd(places: SeoPlace[], total = places.length, startPosition = 0): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'دكاترة وعيادات مطوبس وقراها',
    numberOfItems: total,
    itemListElement: places.slice(0, 200).map((p, i) => ({
      '@type': 'ListItem',
      position: startPosition + i + 1,
      url: absoluteUrl(`/directory/place/${p.id}`),
      name: p.nameAr,
    })),
  };
}

/** Structured data as a string that is safe to put inside a <script> tag: a "<" can never close it early. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
