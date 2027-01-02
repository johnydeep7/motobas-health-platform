/**
 * The words a collection page carries: a specialty page («دكاترة أسنان») and a specialty inside one village
 * («دكاترة أسنان في مطوبس»).
 *
 * Two things make these pages worth having in Google's eyes rather than one more door to the same list. The words are
 * written from the directory's own data — how many places, in how many villages, and the nearest appointment anyone can
 * actually book — so no page says something the site cannot back. And every word is the owner's to change in the panel:
 * a page he edited reads his title, his description and his intro, and a page he never touched reads the default here.
 *
 * A page with nothing in it is not hidden. It renders, says plainly that nothing is listed in it yet, and tells Google
 * not to index it: an empty page in the index teaches a patient that the site is empty, and a 404 teaches Google that a
 * section it saw last week has disappeared.
 */
import type { Metadata } from 'next';
import { renderTextTemplate } from '@motobas/contracts';
import { apiBase } from './api-base';
import { memoRead } from './ttl-cache';
import { absoluteUrl } from './site';
import { GOVERNORATE_AR, SCHEMA_TYPE_BY_KIND, SHARE_IMAGE, SITE_NAME, clip, shareCard, type SeoPlace } from './seo';

/** One page's words as the panel saved them. Every field is optional: what is missing is the default here. */
export type SeoPageOverride = {
  titleAr?: string;
  descriptionAr?: string;
  keywordsAr?: string;
  headingAr?: string;
  introAr?: string;
  /** False is the only stored value that changes anything; a page nobody set is indexable. */
  isIndexable?: boolean;
};

/** A specialty or a kind of place, as the directory's own index publishes it. */
export type SpecialtyGroupInfo = { key: string; nameAr: string; count: number; kind: 'SPECIALITY' | 'PLACE_TYPE' };

/** Where the page sits, which is also what its breadcrumbs say. */
export type Crumb = { name: string; path: string };

/** The words one collection page renders, after the owner's edits are laid over the defaults. */
export type PageCopy = {
  title: string;
  description: string;
  keywords: string;
  heading: string;
  intro: string;
  /** False for a page with nothing to show, or a page the owner switched off. */
  isIndexable: boolean;
};

// ---------------------------------------------------------------- keys and addresses

/** The panel's key for a specialty page. Built here and read back by the API, so the two cannot drift. */
export const specialtyKey = (groupKey: string) => `specialty:${groupKey}`;

/** The panel's key for a specialty inside one village. */
export const specialtyVillageKey = (groupKey: string, villageNameAr: string) => `specialty-village:${groupKey}:${villageNameAr}`;

/**
 * A specialty's address, in Arabic and readable: «أنف وأذن وحنجرة» becomes «أنف-وأذن-وحنجرة».
 *
 * Diacritics and the tatweel are dropped and runs of anything else that is not a letter or a digit become one dash, so
 * a name the owner edits in the panel still lands on one stable address. Matching is done by building the same slug
 * from each specialty's own name, never by trusting the address that arrived.
 */
export function specialtySlug(nameAr: string): string {
  return (
    nameAr
      .normalize('NFC')
      // Every combining mark, and the tatweel that only stretches a word: `\p{M}` is the whole set, so a letter with a
      // diacritic nobody listed here still lands on the same address as the same letter without it.
      .replace(/[\p{M}\u0640]/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
  );
}

/** The address of a specialty page. */
export const specialtyPath = (group: { key: string; nameAr: string }) => `/specialty/${encodeURIComponent(specialtySlug(group.nameAr))}`;

/** The address of a specialty inside one village. */
export const specialtyVillagePath = (group: { key: string; nameAr: string }, villageNameAr: string) =>
  `${specialtyPath(group)}/${encodeURIComponent(specialtySlug(villageNameAr))}`;

// ---------------------------------------------------------------- what the panel saved

/**
 * Every page's words the owner wrote, read once per minute.
 *
 * A failure answers with no overrides at all rather than an error: the pages then read the defaults, which are built
 * from the same data as always. A panel that is down must not take the site's pages with it.
 */
export async function getSeoPageOverrides(): Promise<Record<string, SeoPageOverride>> {
  return memoRead('seo-pages', async () => {
    try {
      const response = await fetch(`${apiBase}/public/seo-pages`, { cache: 'no-store' });
      if (!response.ok) return {};
      const data = (await response.json()) as { pages?: Record<string, SeoPageOverride> };
      const pages: Record<string, SeoPageOverride> = {};
      for (const [key, value] of Object.entries(data.pages ?? {})) {
        if (!value || typeof value !== 'object') continue;
        const page: SeoPageOverride = {};
        for (const field of ['titleAr', 'descriptionAr', 'keywordsAr', 'headingAr', 'introAr'] as const) {
          const text = value[field];
          if (typeof text === 'string' && text.trim()) page[field] = text.trim();
        }
        if (value.isIndexable === false) page.isIndexable = false;
        if (Object.keys(page).length) pages[key] = page;
      }
      return pages;
    } catch {
      return {};
    }
  });
}

// ---------------------------------------------------------------- the nearest appointment

/**
 * The earliest appointment anyone can book, written the way the page says it: «النهاردة ٦:٣٠ م» today, and the day and
 * the month when it is later. Null when nobody has a free slot, which is what keeps the page from promising a time that
 * does not exist. Shared with the panel, so the preview he reads there names the same time the page names.
 */
export function nextSlotLabel(times: Array<string | null | undefined>): string | null {
  const dates = times
    .map((time) => (time ? new Date(time) : null))
    .filter((date): date is Date => !!date && !Number.isNaN(date.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  if (!dates.length) return null;
  const first = dates[0];
  const dayOf = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(date);
  const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(first);
  if (dayOf(first) === dayOf(new Date())) return `النهاردة ${clock}`;
  const day = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(first);
  return `${day} ${clock}`;
}

// ---------------------------------------------------------------- the sentences he can change

/**
 * The sentences these pages repeat, as the panel in «النصوص» holds them.
 *
 * A collection page says one sentence about every specialty and every village, with the name, the count and the nearest
 * appointment changing. The sentence lives in the table (group «صفحات التخصص والقرى») and the holes are filled from the
 * page's own data here, so the owner can change its shape once without a deploy and without writing a page at a time.
 *
 * A key he never touched reads the sentence shipped in the code, and a blank one falls back to the same default, so a
 * page can never render an empty title or an empty description.
 */
export type SeoTextTemplates = {
  title?: string;
  heading?: string;
  villageTitle?: string;
  villageHeading?: string;
  description?: string;
  intro?: string;
  keywords?: string;
  emptyDescription?: string;
  emptyIntro?: string;
};

/** What the panel holds, keyed by the field it fills. Missing or blank keys are left undefined, so the default wins. */
export function seoTextTemplates(texts: Record<string, string>): SeoTextTemplates {
  const pick = (key: string) => {
    const value = (texts[key] ?? '').trim();
    return value || undefined;
  };
  return {
    title: pick('seo.title'),
    heading: pick('seo.heading'),
    villageTitle: pick('seo.village.title'),
    villageHeading: pick('seo.village.heading'),
    description: pick('seo.description'),
    intro: pick('seo.intro'),
    keywords: pick('seo.keywords'),
    emptyDescription: pick('seo.empty.description'),
    emptyIntro: pick('seo.empty.intro'),
  };
}

/** The values a template is filled with: everything the page knows, already written the way the sentences expect. */
function templateValues(facts: SpecialtyFacts, place: string, villageNameAr?: string) {
  const { group, count, villages, nextSlotLabel } = facts;
  // A village page counts one village, so the sentence does not repeat «في ٢ قرية» about itself.
  const villageCount = villageNameAr ? 0 : villages.length;
  return {
    specialty: group.nameAr,
    subject: subjectOf(group),
    kindWord: isSpeciality(group) ? 'تخصص' : 'نوع',
    count: String(count),
    places: placeWord(count),
    place,
    village: villageNameAr ?? '',
    villagesPart: villageCount ? `، موزّعين على ${villageCount} ${villageWord(villageCount)}` : '',
    villagesInPart: villageCount ? `، في ${villageCount} ${villageWord(villageCount)}` : '',
    nextPart: nextSlotLabel ? `، وأقرب ميعاد متاح ${nextSlotLabel}` : '',
    nextIntroPart: nextSlotLabel ? ` أقرب ميعاد متاح للحجز: ${nextSlotLabel}.` : '',
    governorate: GOVERNORATE_AR,
  };
}

/** The template's answer, or the default when the panel holds nothing usable for it. */
const filled = (template: string | undefined, values: Record<string, string>, fallback: string) => {
  const text = template ? renderTextTemplate(template, values) : '';
  return text || fallback;
};

// ---------------------------------------------------------------- the words themselves

/** «مكان» for one and two and eleven and above, «أماكن» from three to ten: a count that reads as Arabic. */
export function placeWord(count: number): string {
  return count === 1 || count === 2 || count >= 11 ? 'مكان' : 'أماكن';
}

/** The same rule for villages, which the count line also names. */
function villageWord(count: number): string {
  return count === 1 || count === 2 || count >= 11 ? 'قرية' : 'قرى';
}

/** What the page knows about the specialty, worked out from the places it is about to list. */
export type SpecialtyFacts = {
  group: SpecialtyGroupInfo;
  count: number;
  /** The villages that hold a place in it, busiest first: the links to the village pages. */
  villages: Array<{ nameAr: string; count: number }>;
  /** The earliest appointment anyone can book at one of these places, already written as «النهاردة ٦:٣٠ م». */
  nextSlotLabel: string | null;
};

const isSpeciality = (group: SpecialtyGroupInfo) => group.kind !== 'PLACE_TYPE';

/** «دكاترة أسنان» for a speciality, «صيدليات» for a kind of place: the page's own name, in the words people use. */
function subjectOf(group: SpecialtyGroupInfo): string {
  return isSpeciality(group) ? `دكاترة ${group.nameAr}` : group.nameAr;
}

/** The default heading: what the page is, and where. */
function defaultHeading(group: SpecialtyGroupInfo): string {
  return `${subjectOf(group)} في مطوبس وقُراها`;
}

/**
 * The title's own tail, in the code as well as in «النصوص».
 *
 * The two have to say the same thing: the panel sentence is what a page renders, and this is what it renders on the day
 * the panel cannot be read. A fallback that says less than the sentence would quietly strip every page's title of its
 * promise during an outage, which is exactly when a crawler is most likely to be reading them.
 */
const TITLE_TAIL = ' · أرقام ومواعيد وحجز';

/** The default intro: how many, where, and what a visitor can do with the page. */
function defaultIntro(facts: SpecialtyFacts): string {
  const { group, count, villages, nextSlotLabel } = facts;
  const subject = isSpeciality(group) ? `تخصص ${group.nameAr}` : `نوع ${group.nameAr}`;
  if (!count) {
    return `لسه مفيش ${subject} مسجّل في دليل مطوبس. الصفحة موجودة عشان تفضل جزء من الدليل، وأول ما يتضاف مكان في ${group.nameAr} هيظهر هنا بنفس اللحظة.`;
  }
  const parts = [
    `${count} ${placeWord(count)} في ${subject} داخل مطوبس وقُراها${villages.length ? `، موزّعين على ${villages.length} ${villageWord(villages.length)}` : ''}.`,
    'كل مكان هنا بعنوانه وتليفونه ومواعيد عمله، ولو بيستقبل حجز أونلاين بتشوف أقرب ميعاد فاضي وتحجز من غير حساب.',
  ];
  if (nextSlotLabel) parts.push(`أقرب ميعاد متاح للحجز: ${nextSlotLabel}.`);
  return parts.join(' ');
}

/** The default description Google reads under the title. Short, specific, and true for the day it is rendered. */
function defaultDescription(facts: SpecialtyFacts, where?: string): string {
  const { group, count, villages, nextSlotLabel } = facts;
  const place = where ?? 'مطوبس وقُراها';
  if (!count) {
    return `مفيش ${group.nameAr} مسجّلين في ${place} لحد دلوقتي. شوف التخصصات اللي فيها أماكن على ميعاد، أو سجّل مكانك لو صاحب عيادة أو صيدلية أو معمل.`;
  }
  const parts = [`${count} ${placeWord(count)} ${group.nameAr} في ${place}`];
  if (!where && villages.length) parts.push(`في ${villages.length} ${villageWord(villages.length)}`);
  parts.push('عناوين وتليفونات ومواعيد عمل');
  // The same clause the shipped sentence carries, so an outage cannot change what 200+ pages promise.
  parts.push('والحجز من غير حساب');
  if (nextSlotLabel) parts.push(`وأقرب ميعاد متاح ${nextSlotLabel}`);
  return clip(`${parts.join('، ')}.`, 200);
}

/** The phrases a patient in Mutubas actually types, before the villages are named: the five the template holds. */
function keywordPhrases(template: string | undefined, values: Record<string, string>): string[] {
  const rendered = template ? renderTextTemplate(template, values) : '';
  if (rendered)
    return rendered
      .split('،')
      .map((phrase) => phrase.trim())
      .filter(Boolean);
  const { specialty, place } = values;
  return [
    `${specialty} ${place}`,
    `دكاترة ${specialty} في ${place}`,
    `عيادات ${specialty} ${place}`,
    `${specialty} ${GOVERNORATE_AR}`,
    `حجز ${specialty} ${place}`,
  ];
}

/**
 * The keywords: the phrases above, plus a phrase per village that holds a place in this specialty.
 *
 * The village names are data, not a sentence, so they stay in the code and are added after the template. A phrase that
 * repeats (a village named like the town) is dropped once, so the list never says the same thing twice.
 */
function keywordsOf(facts: SpecialtyFacts, templates: SeoTextTemplates | undefined, villageNameAr?: string): string {
  const place = villageNameAr ?? 'مطوبس';
  const values = templateValues(facts, place, villageNameAr);
  const words = keywordPhrases(templates?.keywords, values);
  if (!villageNameAr) for (const village of facts.villages.slice(0, 4)) words.push(`${facts.group.nameAr} ${village.nameAr}`);
  return [...new Set(words)].join('، ');
}

/** The words of a specialty page: the panel's sentences filled with this page's facts, before his per-page edits. */
export function specialtyCopy(facts: SpecialtyFacts, override?: SeoPageOverride, templates?: SeoTextTemplates): PageCopy {
  const values = templateValues(facts, 'مطوبس وقُراها');
  const hasPlaces = facts.count > 0;
  return merge(
    {
      // A section with nothing in it keeps the plain heading as its title: «أرقام ومواعيد وحجز» over an empty list is a
      // promise the page cannot keep, even to a crawler that is told not to index it.
      title: filled(
        hasPlaces ? templates?.title : undefined,
        values,
        hasPlaces ? `${defaultHeading(facts.group)}${TITLE_TAIL}` : defaultHeading(facts.group),
      ),
      heading: filled(templates?.heading, values, defaultHeading(facts.group)),
      description: filled(hasPlaces ? templates?.description : templates?.emptyDescription, values, defaultDescription(facts)),
      intro: filled(hasPlaces ? templates?.intro : templates?.emptyIntro, values, defaultIntro(facts)),
      keywords: keywordsOf(facts, templates),
      isIndexable: hasPlaces,
    },
    override,
  );
}

/** The words of a specialty inside one village, before his per-page edits. */
export function specialtyVillageCopy(
  facts: SpecialtyFacts,
  villageNameAr: string,
  override?: SeoPageOverride,
  templates?: SeoTextTemplates,
): PageCopy {
  const values = templateValues(facts, villageNameAr, villageNameAr);
  const fallbackHeading = `${subjectOf(facts.group)} في ${villageNameAr}`;
  const hasPlaces = facts.count > 0;
  return merge(
    {
      title: filled(
        hasPlaces ? templates?.villageTitle : undefined,
        values,
        hasPlaces ? `${fallbackHeading}${TITLE_TAIL}` : fallbackHeading,
      ),
      heading: filled(templates?.villageHeading, values, fallbackHeading),
      description: filled(
        hasPlaces ? templates?.description : templates?.emptyDescription,
        values,
        defaultDescription(facts, villageNameAr),
      ),
      intro: filled(hasPlaces ? templates?.intro : templates?.emptyIntro, values, defaultIntro({ ...facts, villages: [] })),
      keywords: keywordsOf(facts, templates, villageNameAr),
      isIndexable: hasPlaces,
    },
    override,
  );
}

/**
 * The owner's words laid over the defaults.
 *
 * A field he cleared falls back to the default instead of rendering an empty title, and `isIndexable` can only ever
 * take indexing away: a page with nothing in it stays out of the index even if he never opened it.
 */
function merge(base: PageCopy, override?: SeoPageOverride): PageCopy {
  if (!override) return base;
  const pick = (value: string | undefined, fallback: string) => (value && value.trim() ? value.trim() : fallback);
  return {
    title: pick(override.titleAr, base.title),
    description: pick(override.descriptionAr, base.description),
    keywords: pick(override.keywordsAr, base.keywords),
    heading: pick(override.headingAr, base.heading),
    intro: pick(override.introAr, base.intro),
    isIndexable: base.isIndexable && override.isIndexable !== false,
  };
}

// ---------------------------------------------------------------- metadata and structured data

/** One collection page's head: its title, its description, its own canonical link, and its share card. */
export function collectionMetadata(copy: PageCopy, path: string): Metadata {
  const url = absoluteUrl(path);
  return {
    title: copy.title,
    description: copy.description,
    keywords: copy.keywords,
    alternates: { canonical: url },
    // A page with nothing on it is not hidden from the crawler: `follow` stays on so the links it does carry (the
    // directory, the other specialties) are still walked, and only its own entry in the index is withheld.
    robots: copy.isIndexable ? { index: true, follow: true } : { index: false, follow: true },
    ...shareCard({ title: copy.title, description: copy.description, url }),
  };
}

/** The visible breadcrumb trail, which is also what the structured data below says in Google's own words. */
export function specialtyCrumbs(group: SpecialtyGroupInfo, villageNameAr?: string): Crumb[] {
  const crumbs: Crumb[] = [
    { name: 'الرئيسية', path: '/' },
    { name: 'ميعادك', path: '/directory' },
    { name: group.nameAr, path: specialtyPath(group) },
  ];
  if (villageNameAr) crumbs.push({ name: villageNameAr, path: specialtyVillagePath(group, villageNameAr) });
  return crumbs;
}

/**
 * The page as Google reads it: what the page is, where it sits, and the places on it as real entities — a pharmacy as a
 * Pharmacy with its address, a doctor as a Physician. The list is capped because a page's structured data is a summary
 * of the page, not a second copy of the directory.
 */
export function collectionJsonLd({
  copy,
  path,
  crumbs,
  places,
  villageNameAr,
}: {
  copy: PageCopy;
  path: string;
  crumbs: Crumb[];
  places: SeoPlace[];
  villageNameAr?: string;
}): Record<string, unknown> {
  const url = absoluteUrl(path);
  const shown = places.slice(0, 50);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#page`,
        url,
        name: copy.heading,
        description: copy.description,
        inLanguage: 'ar-EG',
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: absoluteUrl('/') },
        ...(villageNameAr
          ? {
              contentLocation: {
                '@type': 'Place',
                name: villageNameAr,
                address: { '@type': 'PostalAddress', addressLocality: villageNameAr, addressRegion: GOVERNORATE_AR, addressCountry: 'EG' },
              },
            }
          : {}),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumbs`,
        itemListElement: crumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: absoluteUrl(crumb.path),
        })),
      },
      {
        '@type': 'ItemList',
        '@id': `${url}#places`,
        name: copy.heading,
        numberOfItems: places.length,
        itemListElement: shown.map((place, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: absoluteUrl(`/directory/place/${place.id}`),
          name: place.nameAr,
          item: {
            '@type': SCHEMA_TYPE_BY_KIND[place.kind] ?? 'MedicalBusiness',
            name: place.nameAr,
            url: absoluteUrl(`/directory/place/${place.id}`),
            address: {
              '@type': 'PostalAddress',
              ...(place.addressText ? { streetAddress: place.addressText } : {}),
              addressLocality: place.villageNameAr,
              addressRegion: GOVERNORATE_AR,
              addressCountry: 'EG',
            },
            ...(place.phone ? { telephone: place.phone } : {}),
          },
        })),
      },
    ],
  };
}

/** The share picture every collection page carries, exported so a page that writes its own head cannot lose it. */
export const COLLECTION_SHARE_IMAGE = SHARE_IMAGE;
