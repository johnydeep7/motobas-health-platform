import type { MetadataRoute } from 'next';
import { listDirectoryPlaces, listDoctorPages, listFacilityPages, listSpecialtyGroups, listVillagePages } from './_lib/facility-data';
import { specialtyPath, specialtyVillagePath } from './_lib/seo-pages';
import { getLegalSettings } from './_lib/legal-settings';
import { absoluteUrl } from './_lib/site';
import { DIRECTORY_PAGE_SIZE } from './directory/screen';

// The sitemap lists live pages, so it is built per request rather than baked in at build time: a place
// added or published a minute ago is already in it.
export const dynamic = 'force-dynamic';

/** Every public page on the site: the fixed ones, each facility's page, and each directory place. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';
  const entries: MetadataRoute.Sitemap = [
    { url: absoluteUrl('/'), changeFrequency: 'weekly', priority: 1 },
    // Not /search: it is a results page, it carries noindex, and a sitemap entry would ask Google to index a page
    // that tells it not to.
    { url: absoluteUrl('/register-clinic'), changeFrequency: 'monthly', priority: 0.5 },
    { url: absoluteUrl('/trust'), changeFrequency: 'monthly', priority: 0.4 },
    // Who runs the directory, and the two forms: a partner and a person with a problem both arrive from search.
    { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/contact'), changeFrequency: 'monthly', priority: 0.5 },
    { url: absoluteUrl('/partner'), changeFrequency: 'monthly', priority: 0.5 },
  ];
  // A legal page turned off in the panel is out of the sitemap: asking Google to index a page that says «متوقفة
  // مؤقتًا» sends it to the wrong page.
  const legal = await getLegalSettings();
  if (legal.privacy) entries.push({ url: absoluteUrl('/privacy'), changeFrequency: 'monthly', priority: 0.3 });
  if (legal.terms) entries.push({ url: absoluteUrl('/terms'), changeFrequency: 'monthly', priority: 0.3 });
  // Google Play links to this one from the store listing's data deletion section, so it is a public page.
  if (legal.deletion) entries.push({ url: absoluteUrl('/delete-account'), changeFrequency: 'monthly', priority: 0.3 });
  if (directoryOn) entries.push({ url: absoluteUrl('/directory'), changeFrequency: 'daily', priority: 0.9 });

  const facilities = await listFacilityPages();
  for (const facility of facilities) {
    entries.push({
      url: absoluteUrl(`/clinic/${facility.id}`),
      ...(facility.updatedAt ? { lastModified: new Date(facility.updatedAt) } : {}),
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  }

  // A doctor's own page, linked from the clinic page he works at. It was indexable and reachable but never listed here,
  // which left the only doctor pages Google could find to whatever a crawl happened to reach.
  const doctors = await listDoctorPages();
  for (const doctor of doctors) {
    entries.push({ url: absoluteUrl(`/doctor/${doctor.id}`), changeFrequency: 'monthly', priority: 0.7 });
  }

  if (directoryOn) {
    // One page per village that holds a place: the crawlable door into the directory.
    const villages = await listVillagePages();
    for (const village of villages) {
      entries.push({
        url: absoluteUrl(`/directory/village/${encodeURIComponent(village.nameAr)}`),
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
    const places = await listDirectoryPlaces();
    // Every page of the directory, so the places past the first screenful are a short crawl from the first one.
    const pageCount = Math.max(1, Math.ceil(places.length / DIRECTORY_PAGE_SIZE));
    for (let page = 2; page <= pageCount; page++) {
      entries.push({ url: absoluteUrl(`/directory/page/${page}`), changeFrequency: 'daily', priority: 0.8 });
    }
    for (const place of places) {
      entries.push({ url: absoluteUrl(`/directory/place/${place.id}`), changeFrequency: 'monthly', priority: 0.6 });
    }
    // The specialty pages, and each specialty inside a village. Only the ones that hold a place: a page with nothing on
    // it carries noindex, and a sitemap entry asking Google to index a page that tells it not to is a contradiction.
    // The villages come from the same places the directory lists, so a village that loses its last place in a
    // specialty loses its address in the same read.
    const groups = await listSpecialtyGroups();
    const held = new Map<string, Map<string, number>>();
    for (const place of places) {
      const key = (place as { specialtyGroupKey?: string }).specialtyGroupKey;
      if (!key) continue;
      const villages = held.get(key) ?? new Map<string, number>();
      villages.set(place.villageNameAr, (villages.get(place.villageNameAr) ?? 0) + 1);
      held.set(key, villages);
    }
    for (const group of groups) {
      const villages = held.get(group.key);
      if (!villages?.size) continue;
      entries.push({ url: absoluteUrl(specialtyPath(group)), changeFrequency: 'weekly', priority: 0.7 });
      for (const villageNameAr of villages.keys()) {
        entries.push({ url: absoluteUrl(specialtyVillagePath(group, villageNameAr)), changeFrequency: 'weekly', priority: 0.5 });
      }
    }
  }
  return entries;
}
