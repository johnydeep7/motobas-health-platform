// Server-side reads of the public pages. Next renders these pages on the server, so the HTML a crawler
// gets already holds the place's name, address, phone, hours and prices. `cache()` keeps one request from
// asking the API twice when both the metadata and the page need the same place.
import { cache } from 'react';
import { apiBase } from './api-base';
import type { PlaceBooking, SeoClinic, SeoPlace } from './seo';
import { specialtySlug } from './seo-pages';

export type HourRow = { weekday: number; opensAt: string; closesAt: string };

export type ClinicServiceRow = {
  id: string;
  bookingMode: string;
  bookingState?: string;
  durationMinutes: number | null;
  price: number | string | null;
  /** When the clinic last confirmed this price; null means the number is not a promise yet. */
  priceVerifiedAt?: string | null;
  currency: string | null;
  nextSlotAt: string | null;
  onlinePaymentAvailable: boolean;
  medicalService: { nameAr: string; category: string; description: string | null };
  doctor: { id: string; fullName: string } | null;
};

/** Everything the facility page shows and Google reads, in one shape. */
export type ClinicPageData = Omit<SeoClinic, 'services' | 'organization' | 'village'> & {
  directions: string | null;
  photoUrls: string[];
  village: SeoClinic['village'] & { district: { nameAr: string; governorate: { nameAr: string } } };
  doctors: Array<{ id: string; fullName: string; professionalBio: string | null; specialties: string[]; publicProfileEnabled?: boolean }>;
  organization: SeoClinic['organization'] & { verifiedAt: string | null };
  /** False while the platform has the facility suspended: the page still works, the booking does not. */
  acceptsBookings?: boolean;
  services: ClinicServiceRow[];
  facility?: {
    shape: string;
    photos: Array<{ id: string; url: string }>;
    items: Array<{
      id: string;
      nameAr: string;
      description: string | null;
      categoryAr: string | null;
      price: number | null;
      currency: string;
      isAvailable: boolean;
      /** «المعمل»: the sample and how long the result takes. Empty on anything that is not a test. */
      sampleType?: string | null;
      turnaroundHours?: number | null;
    }>;
    offers: Array<{ id: string; titleAr: string; details: string | null; startsOn: string | null; endsOn: string | null }>;
    publishedHours: HourRow[];
    hasPublishedSchedule: boolean;
  };
};

/**
 * The API could not answer. Not the same thing as "this place does not exist", and the two must not be
 * confused: the API runs on a free instance that sleeps, so a page that turns every failure into a 404 tells
 * a patient, and Google, that a real place is gone.
 */
export class ApiUnavailableError extends Error {
  constructor(
    readonly path: string,
    readonly status: number | null,
  ) {
    super(status ? `API answered ${status} for ${path}` : `API unreachable for ${path}`);
    this.name = 'ApiUnavailableError';
  }
}

/** Data the page cannot be built without. A 404 is a real answer (null); anything else throws. */
async function readJson<T>(path: string): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { cache: 'no-store' });
  } catch {
    throw new ApiUnavailableError(path, null);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiUnavailableError(path, response.status);
  return (await response.json()) as T;
}

/**
 * Data the page is better with but works without, such as what a place can book today. A failure here
 * leaves the page standing with one part missing instead of taking the whole page down.
 */
async function readOptionalJson<T>(path: string): Promise<T | null> {
  try {
    return await readJson<T>(path);
  } catch {
    return null;
  }
}

/** One facility's public page, or null when it does not exist or the admin has not published it. */
export const getClinic = cache((id: string): Promise<ClinicPageData | null> =>
  readJson<ClinicPageData>(`/directory/clinics/${encodeURIComponent(id)}`),
);

/** The shape the directory answers in: places grouped by speciality, and the ones nobody has given one yet apart. */
type Listings = { bySpecialty?: Record<string, SeoPlace[]>; unsorted?: SeoPlace[] };

/**
 * Every place the directory publishes, whichever section it lands in. A place whose speciality nobody has set is
 * handed back under `unsorted` rather than under a heading, and the directory page draws those too. So every read
 * that stands in for the page has to read both: reading only `bySpecialty` is what once left a place visible in the
 * directory, missing from the sitemap, and a 404 on its own page.
 */
function listedPlaces(data: Listings | null): SeoPlace[] {
  if (!data) return [];
  return [...Object.values(data.bySpecialty ?? {}).flat(), ...(data.unsorted ?? [])];
}

/** One directory place, or null when it is not in the public directory. */
export const getPlace = cache(
  async (id: string): Promise<SeoPlace | null> =>
    listedPlaces(await readJson<Listings>('/directory/listings')).find((p) => p.id === id) ?? null,
);

/** What a visitor can book at that place. Optional: if it fails the place page still renders, without the booking strip. */
export const getPlaceBooking = cache((id: string): Promise<PlaceBooking | null> =>
  readOptionalJson<PlaceBooking>(`/directory/listings/${encodeURIComponent(id)}/booking`),
);

/** Every village the directory holds a place in, with how many, for the village pages and the sitemap. */
export const listVillagePages = cache(async (): Promise<Array<{ nameAr: string; count: number; verified: number }>> => {
  const data = await readJson<{ items?: Array<{ nameAr: string; count: number; verified: number }> }>('/directory/village-pages');
  return data?.items ?? [];
});

/** One village's places, asked of the directory itself so the page and its count can never disagree. */
export const getVillagePlaces = cache(async (nameAr: string): Promise<SeoPlace[]> =>
  listedPlaces(await readJson<Listings>(`/directory/listings?village=${encodeURIComponent(nameAr)}`)),
);

/** Every place the public directory holds, for the sitemap: the ones it advertises are exactly the ones a visitor sees. */
export const listDirectoryPlaces = cache(async (): Promise<SeoPlace[]> => listedPlaces(await readJson<Listings>('/directory/listings')));

/** Every facility with a public page, for the sitemap. */
/** Every doctor with a public page, for the sitemap. Ids only: the profile table carries no last-modified date. */
export const listDoctorPages = cache(async (): Promise<Array<{ id: string }>> => {
  // Optional on purpose: the sitemap lists the rest of the site whether or not this one read answers. A doctor list that
  // fails is a few missing addresses, not a sitemap that answers 500 and tells Google nothing about anything.
  const data = await readOptionalJson<{ items?: Array<{ id?: string }> }>('/directory/doctor-pages');
  return (data?.items ?? []).filter((row): row is { id: string } => !!row && typeof row.id === 'string');
});

export const listFacilityPages = cache(async (): Promise<Array<{ id: string; updatedAt?: string | null }>> => {
  const data = await readJson<{ items?: Array<{ id: string; updatedAt?: string | null }> }>('/directory/places');
  return data?.items ?? [];
});

/** A specialty or a kind of place, with how many places the directory holds in it today. */
export type SpecialtyGroupRow = { key: string; nameAr: string; count: number; kind: 'SPECIALITY' | 'PLACE_TYPE' };

/**
 * Every section the directory can be browsed by, with its count.
 *
 * The index is the one the home page and the directory's chips already read, so a specialty page cannot claim a
 * different number of places from the tile a patient tapped to reach it.
 */
export const listSpecialtyGroups = cache(async (): Promise<SpecialtyGroupRow[]> => {
  const data = await readJson<{ items?: SpecialtyGroupRow[] }>('/directory/specialties');
  return (data?.items ?? []).filter((row) => row && typeof row.key === 'string' && typeof row.nameAr === 'string');
});

/**
 * The places in one section, optionally inside one village.
 *
 * Asked of the directory's own listing endpoint with the same `group` filter the directory uses, so the page lists
 * exactly what the filter lists. A section key that matches nothing comes back empty rather than falling back to the
 * whole directory, which would put every place in the town on a page about one specialty.
 */
export const getSpecialtyPlaces = cache(async (groupKey: string, villageNameAr?: string): Promise<SeoPlace[]> => {
  const query = `/directory/listings?group=${encodeURIComponent(groupKey)}${villageNameAr ? `&village=${encodeURIComponent(villageNameAr)}` : ''}`;
  const data = await readJson<Listings>(query);
  return listedPlaces(data);
});

/** The section a page's key names, or null when the index no longer holds it (a specialty deleted in the panel). */
export async function findSpecialtyGroup(key: string): Promise<SpecialtyGroupRow | null> {
  const groups = await listSpecialtyGroups();
  return groups.find((group) => group.key === key) ?? null;
}

/** The section whose own name slugifies to this address, or null. Matching is by name, never by a stored slug. */
export async function findSpecialtyGroupBySlug(slug: string): Promise<SpecialtyGroupRow | null> {
  const groups = await listSpecialtyGroups();
  const wanted = slug.trim();
  return groups.find((group) => specialtySlug(group.nameAr) === wanted) ?? null;
}
