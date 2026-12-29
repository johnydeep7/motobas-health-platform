import { OrganizationType, VerificationStatus } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';
import { foldPlaceName } from './directory-listing-from-signup';

/**
 * «حوّل المكان لمنشأة»: a directory place that was information only becomes a facility that exists in the system.
 *
 * Why it exists. The directory holds 159 places imported from public sources, and the owner's decision is that all of
 * them are facilities of the platform, not just pages: a place that is not an organisation cannot have a page like a
 * clinic, cannot be corrected by its own owner later, and cannot ever take a booking. This turns one place into the
 * three rows a facility is (organisation, branch, one default service) and links the place to them, in one transaction.
 *
 * What it deliberately does not do:
 *
 * - **It sends nothing.** No owner account, no membership, no password, no message of any kind. A facility made here
 *   has no user behind it until somebody claims it or the owner adds one from the panel.
 * - **It never opens booking.** The default service is CONTACT_ONLY, which the booking service refuses outright
 *   (BOOKING_SERVICE_CONTACT_ONLY) and the place page shows as a phone call. The branch also has no working hours, so
 *   no slot is ever generated for it. Nothing can be booked at a facility this creates until the owner opens it himself.
 * - **It never invents a village.** A place whose village has no row is reported back as NEEDS_VILLAGE instead of
 *   being put in the nearest one: the village is what the patient filters by, and a wrong one is worse than none.
 * - **It never overwrites the place's own data.** Name, address, phone and pin are copied once; the place keeps them.
 */

type Tx = Prisma.TransactionClient;

/** The organisation type each kind of directory place becomes. */
export const ORGANIZATION_TYPE_FOR_LISTING_KIND: Record<string, OrganizationType> = {
  CLINIC: OrganizationType.CLINIC,
  DOCTOR: OrganizationType.INDIVIDUAL_PRACTICE,
  HOSPITAL: OrganizationType.HOSPITAL,
  PHARMACY: OrganizationType.PHARMACY,
  LAB: OrganizationType.LABORATORY,
  RADIOLOGY: OrganizationType.RADIOLOGY,
  OPTICS: OrganizationType.OPTICS,
  MEDICAL_SUPPLIES: OrganizationType.MEDICAL_SUPPLIES,
  // A village health unit is run like a clinic in this system, and there is no health-unit type to file it under yet.
  // It becomes a CLINIC whose description says plainly that it is a government health unit, so a patient is never
  // told that a وحدة صحية is a private clinic.
  FAMILY_HEALTH_UNIT: OrganizationType.CLINIC,
};

/** The line a converted health unit carries, so the page never reads as a private clinic. */
export const HEALTH_UNIT_DESCRIPTION = 'وحدة صحية تابعة لوزارة الصحة، مش عيادة خاصة.';

export type DefaultService = {
  nameAr: string;
  category: 'CONSULTATION' | 'LAB_TEST' | 'RADIOLOGY_EXAM' | 'OTHER';
};

/**
 * The one service every converted place gets, by the kind of place it is. It exists so the facility is a facility: a
 * page with a service on it, like a clinic. It is created CONTACT_ONLY, so it is a phone call and never a booking.
 */
export const DEFAULT_SERVICE_FOR_LISTING_KIND: Record<string, DefaultService> = {
  CLINIC: { nameAr: 'كشف', category: 'CONSULTATION' },
  DOCTOR: { nameAr: 'كشف', category: 'CONSULTATION' },
  HOSPITAL: { nameAr: 'كشف', category: 'CONSULTATION' },
  FAMILY_HEALTH_UNIT: { nameAr: 'كشف', category: 'CONSULTATION' },
  LAB: { nameAr: 'تحليل طبي', category: 'LAB_TEST' },
  RADIOLOGY: { nameAr: 'أشعة', category: 'RADIOLOGY_EXAM' },
  PHARMACY: { nameAr: 'طلب من الصيدلية', category: 'OTHER' },
  OPTICS: { nameAr: 'قياس نظر', category: 'OTHER' },
  MEDICAL_SUPPLIES: { nameAr: 'مستلزمات طبية', category: 'OTHER' },
};

/** How long the default service is assumed to take if the place ever opens booking. Editable by the owner afterwards. */
const DEFAULT_SERVICE_MINUTES = 30;

export type ListingRow = {
  id: string;
  nameAr: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  organizationId: string | null;
  branchId: string | null;
  verificationStatus: string;
};

export type VillageRow = { id: string; nameAr: string };

export type AuditWriter = (
  tx: Tx,
  action: string,
  entityType: string,
  entityId: string,
  reason: string | undefined,
  metadata: Record<string, unknown>,
) => Promise<unknown>;

export type ConversionOutcome =
  | {
      status: 'CONVERTED';
      listingId: string;
      listingName: string;
      organizationId: string;
      branchId: string;
      serviceId: string;
      serviceNameAr: string;
      villageId: string;
      villageNameAr: string;
      addressFallback: boolean;
    }
  | { status: 'ALREADY'; listingId: string; listingName: string; organizationId: string; branchId: string | null }
  | { status: 'NEEDS_VILLAGE'; listingId: string; listingName: string; villageNameAr: string }
  | { status: 'NOT_FOUND'; listingId: string };

/** The fields the conversion reads, so the batch preview and the conversion itself see the same place. */
export const LISTING_SELECT = {
  id: true,
  nameAr: true,
  kind: true,
  specialtyAr: true,
  villageNameAr: true,
  addressText: true,
  phone: true,
  latitude: true,
  longitude: true,
  organizationId: true,
  branchId: true,
  verificationStatus: true,
} as const;

/**
 * The village a place is in, by its own name. Exact name first, then the same comparison form used everywhere else
 * («إبيانة» against «ابيانه»), because the directory was imported from sources that spell a village more than one way.
 * No fuzzy distance and no nearest-match: a place in the wrong village is worse than a place waiting for one.
 */
export function matchVillage(villages: VillageRow[], villageNameAr: string): VillageRow | null {
  const wanted = villageNameAr?.trim();
  if (!wanted) return null;
  const exact = villages.find((v) => v.nameAr.trim() === wanted);
  if (exact) return exact;
  const folded = foldPlaceName(wanted);
  if (!folded) return null;
  const same = villages.filter((v) => foldPlaceName(v.nameAr) === folded);
  return same.length === 1 ? same[0] : null;
}

/**
 * A phone the branch column can hold. The directory's phones came from public pages in whatever shape the page showed
 * them («+20 10 33523359», «047-2718275»), and the branch column is 20 characters. Spaces and dashes go, a leading +
 * stays, and a number that still does not fit is dropped rather than truncated into somebody else's number.
 */
export function cleanPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/[\s\-().]/g, '');
  const digits = trimmed.replace(/^\+/, '');
  if (!/^\d{7,20}$/.test(digits)) return null;
  // The column is 20 characters in total, so a + counts against the number's own digits.
  const candidate = (trimmed.startsWith('+') ? '+' : '') + digits;
  return candidate.length <= 20 ? candidate : null;
}

/** A coordinate as the branch column holds it: six decimals, or nothing at all. */
export function cleanCoordinate(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return Math.round(value * 1e6) / 1e6;
}

/** The address a branch needs. A place with no address published is filed under its village, not under an empty line. */
export function branchAddress(listing: Pick<ListingRow, 'addressText' | 'villageNameAr'>): { addressLine: string; fallback: boolean } {
  const own = listing.addressText?.trim();
  if (own && own.length >= 2) return { addressLine: own.slice(0, 300), fallback: false };
  return { addressLine: listing.villageNameAr.trim().slice(0, 300), fallback: true };
}

/** The medical-service catalogue row this kind of place reuses, created once and shared by every place of that kind. */
async function defaultMedicalServiceId(tx: Tx, kind: string): Promise<{ id: string; nameAr: string }> {
  const wanted = DEFAULT_SERVICE_FOR_LISTING_KIND[kind] ?? DEFAULT_SERVICE_FOR_LISTING_KIND.CLINIC;
  const existing = await tx.medicalService.findFirst({
    where: { nameAr: wanted.nameAr, category: wanted.category },
    select: { id: true, nameAr: true },
  });
  if (existing) return existing;
  const created = await tx.medicalService.create({
    data: {
      nameAr: wanted.nameAr,
      category: wanted.category,
      description: 'الخدمة الافتراضية اللي بتتفتح مع كل مكان بيتحول لمنشأة. الحجز عليها مقفول: تواصل فقط.',
    },
    select: { id: true, nameAr: true },
  });
  return created;
}

/**
 * One place becomes one facility. Idempotent: a place already linked to an organisation is reported as ALREADY and
 * nothing is written, so a batch can be re-run after a failure without making a second facility for the same place.
 */
export async function convertListingToFacility(
  tx: Tx,
  listingId: string,
  audit: AuditWriter,
  options: { villageId?: string; villages?: VillageRow[]; reason?: string } = {},
): Promise<ConversionOutcome> {
  const listing = (await tx.directoryListing.findUnique({ where: { id: listingId }, select: LISTING_SELECT })) as ListingRow | null;
  if (!listing) return { status: 'NOT_FOUND', listingId };
  if (listing.organizationId)
    return {
      status: 'ALREADY',
      listingId,
      listingName: listing.nameAr,
      organizationId: listing.organizationId,
      branchId: listing.branchId,
    };

  const village = options.villageId
    ? await tx.village.findUnique({ where: { id: options.villageId }, select: { id: true, nameAr: true } })
    : matchVillage(options.villages ?? (await tx.village.findMany({ select: { id: true, nameAr: true } })), listing.villageNameAr);
  if (!village) return { status: 'NEEDS_VILLAGE', listingId, listingName: listing.nameAr, villageNameAr: listing.villageNameAr };

  const name = listing.nameAr.trim();
  const type = ORGANIZATION_TYPE_FOR_LISTING_KIND[listing.kind] ?? OrganizationType.CLINIC;
  // The place's review decision is inherited, not re-made: these places were confirmed by the owner, and a facility
  // that appeared out of one starts where the place stands. The audit line says so, because a later reader must be able
  // to tell inherited confirmation from a fresh check.
  const inheritedVerified = listing.verificationStatus === VerificationStatus.VERIFIED;
  const now = new Date();

  const organization = await tx.organization.create({
    data: {
      name: name.slice(0, 180),
      type,
      specialtyAr: listing.specialtyAr?.trim().slice(0, 120) || null,
      description: listing.kind === 'FAMILY_HEALTH_UNIT' ? HEALTH_UNIT_DESCRIPTION : null,
      verificationStatus: inheritedVerified ? VerificationStatus.VERIFIED : VerificationStatus.UNVERIFIED,
      verifiedAt: inheritedVerified ? now : null,
      lastReviewedAt: inheritedVerified ? now : null,
      // A facility nobody has opened yet takes a request, never an instant appointment. The service below is
      // CONTACT_ONLY anyway; this is the second lock, and it is the policy every new facility starts on.
      bookingAcceptance: 'CONFIRM',
    },
    select: { id: true },
  });

  const address = branchAddress(listing);
  const branch = await tx.branch.create({
    data: {
      organizationId: organization.id,
      villageId: village.id,
      name: name.slice(0, 160),
      addressLine: address.addressLine,
      phone: cleanPhone(listing.phone),
      latitude: cleanCoordinate(listing.latitude),
      longitude: cleanCoordinate(listing.longitude),
    },
    select: { id: true },
  });

  const medical = await defaultMedicalServiceId(tx, listing.kind);
  const service = await tx.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: medical.id,
      // The whole safety of this conversion: a contact-only service cannot be booked by anyone, from any screen.
      bookingMode: 'CONTACT_ONLY',
      durationMinutes: DEFAULT_SERVICE_MINUTES,
      bufferMinutes: 0,
      capacity: 1,
    },
    select: { id: true },
  });

  await tx.directoryListing.update({
    where: { id: listing.id },
    data: { organizationId: organization.id, branchId: branch.id },
  });

  await audit(tx, 'DIRECTORY_LISTING_CONVERTED', 'DirectoryListing', listing.id, options.reason, {
    listingName: listing.nameAr,
    organizationId: organization.id,
    organizationName: name.slice(0, 180),
    organizationType: type,
    branchId: branch.id,
    serviceId: service.id,
    serviceNameAr: medical.nameAr,
    village: village.nameAr,
    addressFromVillage: address.fallback,
    verification: inheritedVerified ? 'INHERITED_FROM_LISTING' : 'LISTING_NOT_VERIFIED',
    booking: 'CONTACT_ONLY',
  });

  return {
    status: 'CONVERTED',
    listingId: listing.id,
    listingName: listing.nameAr,
    organizationId: organization.id,
    branchId: branch.id,
    serviceId: service.id,
    serviceNameAr: medical.nameAr,
    villageId: village.id,
    villageNameAr: village.nameAr,
    addressFallback: address.fallback,
  };
}

export type ConversionPreviewRow = {
  listingId: string;
  listingName: string;
  villageNameAr: string;
  status: 'READY' | 'ALREADY' | 'NEEDS_VILLAGE';
  organizationType: OrganizationType | null;
  serviceNameAr: string | null;
  addressFromVillage: boolean;
};

/** What the conversion would do, place by place, without writing anything. This is the dry run the owner approves. */
export function previewConversion(listing: ListingRow, villages: VillageRow[]): ConversionPreviewRow {
  const base = {
    listingId: listing.id,
    listingName: listing.nameAr,
    villageNameAr: listing.villageNameAr,
    addressFromVillage: branchAddress(listing).fallback,
  };
  if (listing.organizationId) return { ...base, status: 'ALREADY', organizationType: null, serviceNameAr: null };
  const village = matchVillage(villages, listing.villageNameAr);
  const kind = DEFAULT_SERVICE_FOR_LISTING_KIND[listing.kind] ? listing.kind : 'CLINIC';
  if (!village) return { ...base, status: 'NEEDS_VILLAGE', organizationType: null, serviceNameAr: null };
  return {
    ...base,
    status: 'READY',
    organizationType: ORGANIZATION_TYPE_FOR_LISTING_KIND[kind] ?? OrganizationType.CLINIC,
    serviceNameAr: DEFAULT_SERVICE_FOR_LISTING_KIND[kind].nameAr,
  };
}
