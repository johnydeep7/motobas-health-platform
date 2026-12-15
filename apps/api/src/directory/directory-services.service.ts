import { FeaturesService } from '../growth/features.service';
import { FacilityPageService } from '../facility/facility.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ServiceCategory, VerificationStatus } from '../generated/prisma/client';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';
import { publicBookingState } from './booking-state';
import { toPublicHours } from './listing-hours';
import { openStateNow } from './open-now';
import { hoursToShow } from '@motobas/contracts';
import { sqlTable } from '../common/db-schema';
import { priceForPatient } from '../common/patient-price';

/**
 * The bookable side of the directory: the services a patient can search, one service or one clinic as a page,
 * the open slots for a date, and the listing behind a booking link.
 */
@Injectable()
export class DirectoryServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly facility: FacilityPageService,
    private readonly features: FeaturesService,
  ) {}

  async listPublicServices(filters: { query?: string; villageId?: string; category?: string }) {
    const q = filters.query?.trim();
    const category = filters.category && Object.values(ServiceCategory).includes(filters.category as ServiceCategory)
      ? filters.category as ServiceCategory : undefined;
    const where: Prisma.BranchServiceWhereInput = {
      isActive: true,
      AND: [
        { OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }] },
        ...(q ? [{ OR: [
          { medicalService: { nameAr: { contains: q, mode: 'insensitive' as const } } },
          { branch: { name: { contains: q, mode: 'insensitive' as const } } },
          { branch: { village: { nameAr: { contains: q, mode: 'insensitive' as const } } } },
          { branch: { village: { district: { nameAr: { contains: q, mode: 'insensitive' as const } } } } },
          { branch: { organization: { name: { contains: q, mode: 'insensitive' as const } } } },
          { doctor: { fullName: { contains: q, mode: 'insensitive' as const } } },
        ] }] : []),
      ],
      branch: {
        isActive: true,
        villageId: filters.villageId || undefined,
        organization: { verificationStatus: VerificationStatus.VERIFIED },
      },
      medicalService: {
        isActive: true,
        category,
      },
    };
    const rows = await this.prisma.branchService.findMany({
      where,
      orderBy: [{ medicalService: { nameAr: 'asc' } }, { branch: { name: 'asc' } }],
      take: 50,
      select: {
        id: true, bookingMode: true, durationMinutes: true, price: true, currency: true, acceptsOnlinePayment: true, priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true } },
        branch: { select: {
          id: true, organizationId: true, name: true, addressLine: true, phone: true,
          village: { select: { nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } } },
          organization: { select: { name: true, type: true, isFeatured: true } },
          photos: { orderBy: [{ isCover: 'desc' as const }, { position: 'asc' as const }], take: 1, select: { id: true, thumbByteSize: true } },
        } },
        doctor: { select: { id: true, fullName: true, professionalBio: true, verification: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } },
      },
    });
    const nextSlots = await this.nextSlotMap(rows.map((r) => r.id));
    const onlineOrgs = await this.payments.organizationsWithOnline([...new Set(rows.map((r) => r.branch.organizationId))]);
    const features = await this.features.map();
    const items = rows.map(({ acceptsOnlinePayment, priceVerifiedAt, ...r }) => {
      const nextSlotAt = nextSlots.get(r.id) ?? null;
      // The card's photo and the «إعلان» mark exist only while the owner's switches are on; with them off this is the
      // same object it has always been, so the search page and its tests read exactly what they read before.
      const { photos, ...branch } = r.branch;
      const { isFeatured, ...organization } = branch.organization;
      const photo = photos[0];
      return {
        ...r, branch: { ...branch, organization },
        price: priceForPatient({ price: r.price, priceVerifiedAt }),
        onlinePaymentAvailable: this.payments.canPayOnline({ acceptsOnlinePayment, price: r.price, priceVerifiedAt }, onlineOrgs.has(r.branch.organizationId)),
        nextSlotAt, bookingState: publicBookingState(r.bookingMode, nextSlotAt),
        ...(features.FACILITY_CARD ? {
          photoUrl: features.FACILITY_CARD_PHOTO && photo ? this.facility.photoPath(branch.id, photo.id) : null,
          photoThumbUrl: features.FACILITY_CARD_PHOTO && photo ? this.facility.photoPath(branch.id, photo.id, photo.thumbByteSize ? 'thumb' : 'full') : null,
          isFeatured: features.FEATURED_PLACEMENT ? isFeatured : false,
        } : {}),
      };
    });
    // A pinned facility leads the results while the switch is on; otherwise the order is exactly what it was.
    if (features.FEATURED_PLACEMENT) {
      items.sort((a, b) => Number((b as { isFeatured?: boolean }).isFeatured ?? false) - Number((a as { isFeatured?: boolean }).isFeatured ?? false));
    }
    return { items, count: rows.length, limit: 50 };
  }

  /** Villages and towns that currently have at least one bookable service, for the area filter. */
  /** Information-only listings. REJECTED rows are never public. UNVERIFIED rows are included by default because the
   *  owner asked for places gathered from public sources to be listed before they are confirmed; set
   *  DIRECTORY_SHOW_UNVERIFIED=false to go back to verified-only. No source URLs or internal notes are ever returned.
   *  `q` is the visitor's own words: it matches the name, the specialty, the kind, the village and the address with
   *  Arabic spelling folded, so «صيدلية» and «معمل» reach the places the directory already holds. */

  async listingBooking(id: string) {
    const listing = await this.prisma.directoryListing.findUnique({
      where: { id },
      select: {
        id: true, organizationId: true, hoursNote: true, hoursCheckedAt: true,
        hours: { orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }], select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true } },
      },
    });
    if (!listing) throw new NotFoundException('Listing not found');
    if (!listing.organizationId) return { linked: false, services: [] };
    const org = await this.prisma.organization.findUnique({ where: { id: listing.organizationId }, select: { id: true, name: true, verificationStatus: true } });
    if (!org) return { linked: false, services: [] };
    const now = new Date(); const until = new Date(now.getTime() + 14 * 86_400_000);
    const rows = await this.prisma.branchService.findMany({
      where: { isActive: true, branch: { isActive: true, organizationId: org.id } },
      orderBy: [{ price: 'asc' }],
      take: 40,
      select: { id: true, bookingMode: true, price: true, priceVerifiedAt: true, currency: true, durationMinutes: true,
        medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true } }, branch: { select: { id: true, name: true } } },
    });
    // The place's own page (catalogue, offers, photos) lives on a branch, so a linked place points at its branches even
    // when it has nothing to book yet: a pharmacy still has products to show.
    const branches = await this.prisma.branch.findMany({
      where: { organizationId: org.id, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true,
        hours: { orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }], select: { weekday: true, opensAt: true, closesAt: true } },
      },
    });
    const slots = rows.length ? await this.prisma.availabilitySlot.findMany({
      where: { branchServiceId: { in: rows.map((r) => r.id) }, status: 'OPEN', startsAt: { gt: now, lt: until } },
      orderBy: { startsAt: 'asc' }, take: 400,
      select: { id: true, branchServiceId: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true },
    }) : [];
    const byService = new Map<string, typeof slots>();
    for (const slot of slots) { if (slot.bookedCount >= slot.capacity) continue; const list = byService.get(slot.branchServiceId) ?? []; if (list.length < 8) list.push(slot); byService.set(slot.branchServiceId, list); }
    return {
      linked: true,
      organization: { id: org.id, name: org.name, verification: org.verificationStatus },
      branches: branches.map((b) => ({ id: b.id, name: b.name })),
      ...(await this.placeHours(listing, branches, now)),
      services: rows.map((r) => ({
        id: r.id, name: r.medicalService.nameAr, doctor: r.doctor?.fullName ?? null, branch: r.branch.name, branchId: r.branch.id,
        bookingMode: r.bookingMode, currency: r.currency, durationMinutes: r.durationMinutes,
        // The clinic's own price for its service is the only source of a price. Until the clinic confirms it, the
        // patient is handed no number at all and reads the one unconfirmed sentence instead — the same one the
        // clinic page, the service page and the booking-tracking page show.
        price: priceForPatient(r),
        priceVerified: r.price !== null && Boolean(r.priceVerifiedAt),
        slots: (byService.get(r.id) ?? []).map((slot) => ({ id: slot.id, startsAt: slot.startsAt, remaining: slot.capacity - slot.bookedCount })),
        bookingState: publicBookingState(r.bookingMode, byService.get(r.id)?.[0]?.startsAt ?? null),
      })),
    };
  }

  /**
   * The hours this place page shows, and «مفتوح دلوقتي» read off the same rows so the badge and the table can never
   * disagree. The published schedule the facility books from is the source; the hours the facility typed in come
   * next; the public source the directory gathered is the last resort, and the only one an unlinked place has.
   *
   * One branch is the case where one set of hours can honestly stand for the place. With several branches the place
   * page keeps the public source it already had, and each branch's own page says its own hours — a place page that
   * picked one branch's closing time would be wrong about the others.
   */
  private async placeHours(
    listing: { hoursNote: string | null; hoursCheckedAt: Date | null; hours: Array<{ weekday: number; isClosed: boolean; opensAt: string | null; closesAt: string | null; endsNextDay: boolean }> },
    branches: Array<{ id: string; hours: Array<{ weekday: number; opensAt: string; closesAt: string }> }>,
    now: Date,
  ) {
    const own = branches.length === 1
      ? hoursToShow(await this.facility.publishedHours(branches[0].id, now), branches[0].hours)
      : { rows: [], source: 'none' as const };
    const publicHours = toPublicHours(listing.hours, listing.hoursNote, listing.hoursCheckedAt);
    const hours = own.rows.length
      ? {
          source: own.source,
          days: toPublicHours(own.rows.map((r) => ({ weekday: r.weekday, isClosed: false, opensAt: r.opensAt, closesAt: r.closesAt, endsNextDay: false })), null, null)?.days ?? [],
        }
      : publicHours ? { source: 'public' as const, days: publicHours.days } : null;
    return { hours, openNow: hours ? openStateNow(hours.days, now) : null };
  }

  /** Every village in the platform's districts. Used by forms (clinic sign-up) that must offer a place even before it has a bookable service. */
  /** Public filter values. Rows whose stored name is a generated code are left out: a patient must never see one. */

  private async nextSlotMap(ids: string[]): Promise<Map<string, Date>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.availabilitySlot.groupBy({
      by: ['branchServiceId'], _min: { startsAt: true },
      where: { branchServiceId: { in: ids }, status: 'OPEN', startsAt: { gt: new Date() }, bookedCount: { lt: 1_000_000 } },
    });
    // capacity check cannot be expressed in groupBy; verify the candidates individually (few rows).
    const out = new Map<string, Date>();
    for (const r of rows) {
      const slot = await this.prisma.availabilitySlot.findFirst({
        where: { branchServiceId: r.branchServiceId, status: 'OPEN', startsAt: { gte: r._min.startsAt!, gt: new Date() } },
        orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true, capacity: true, bookedCount: true },
      });
      if (slot && slot.bookedCount < slot.capacity) { out.set(r.branchServiceId, slot.startsAt); continue; }
      const open = await this.prisma.$queryRaw<Array<{ starts_at: Date }>>(Prisma.sql`
        SELECT starts_at FROM ${Prisma.raw(sqlTable('availability_slots'))} WHERE branch_service_id = ${r.branchServiceId}::uuid AND status = 'OPEN' AND starts_at > NOW() AND booked_count < capacity ORDER BY starts_at LIMIT 1`);
      if (open[0]) out.set(r.branchServiceId, open[0].starts_at);
    }
    return out;
  }

  /** Public profile of one active, verified service. Only fields meant for patients. */

  async getPublicService(serviceId: string) {
    const row = await this.prisma.branchService.findFirst({
      where: {
        id: serviceId, isActive: true,
        branch: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
        medicalService: { isActive: true },
      },
      select: {
        id: true, branchId: true, bookingMode: true, durationMinutes: true, homeCollectionAvailable: true, acceptsOnlinePayment: true, preparationInstructions: true, price: true, currency: true, priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true } },
        branch: { select: { id: true, name: true, addressLine: true, phone: true, directions: true, organizationId: true,
          latitude: true, longitude: true, photoUrls: true,
          hours: { orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }], select: { weekday: true, opensAt: true, closesAt: true } },
          village: { select: { nameAr: true, district: { select: { nameAr: true } } } },
          organization: { select: { name: true, type: true, verifiedAt: true, description: true, logoUrl: true } } } },
        doctor: { select: { fullName: true, professionalBio: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } },
      },
    });
    if (!row) throw new NotFoundException('Service not found');
    const next = await this.nextSlotMap([row.id]);
    const { price, priceVerifiedAt, ...rest } = row;
    const orgRow = await this.prisma.branch.findUniqueOrThrow({ where: { id: row.branchId }, select: { organizationId: true } });
    const onlinePaymentAvailable = this.payments.canPayOnline({ acceptsOnlinePayment: row.acceptsOnlinePayment, price, priceVerifiedAt }, (await this.payments.organizationsWithOnline([orgRow.organizationId])).has(orgRow.organizationId));
    // Show a price only when the clinic's price has been verified; otherwise patients are told to ask.
    const branch = {
      ...rest.branch,
      latitude: rest.branch.latitude === null ? null : Number(rest.branch.latitude),
      longitude: rest.branch.longitude === null ? null : Number(rest.branch.longitude),
    };
    const nextSlotAt = next.get(row.id) ?? null;
    return { ...rest, branch, onlinePaymentAvailable, price: priceForPatient({ price, priceVerifiedAt }), priceVerifiedAt, nextSlotAt, bookingState: publicBookingState(row.bookingMode, nextSlotAt) };
  }

  /**
   * One clinic's public page: what the clinic itself filled in (intro, logo, photo links, opening hours, map point) plus the
   * services patients can book there and the verified doctors who work there. Nothing is filled in here: a field the clinic
   * left empty stays empty, so the page never shows an address, a photo or a time the clinic did not give us.
   */

  async getPublicClinic(branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
      select: {
        id: true, name: true, addressLine: true, phone: true, directions: true, latitude: true, longitude: true, photoUrls: true,
        village: { select: { nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } } },
        organization: { select: { id: true, name: true, type: true, description: true, logoUrl: true, verifiedAt: true } },
        hours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }], select: { weekday: true, opensAt: true, closesAt: true } },
        services: {
          where: { isActive: true, medicalService: { isActive: true }, OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }] },
          orderBy: { medicalService: { nameAr: 'asc' } },
          select: {
            id: true, bookingMode: true, durationMinutes: true, price: true, currency: true, priceVerifiedAt: true, acceptsOnlinePayment: true,
            medicalService: { select: { nameAr: true, category: true, description: true } },
            doctor: { select: { id: true, fullName: true, professionalBio: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } },
          },
        },
        doctorLinks: {
          where: { isActive: true, doctor: { verification: VerificationStatus.VERIFIED } },
          select: { doctor: { select: { id: true, fullName: true, professionalBio: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } } },
        },
      },
    });
    if (!branch) throw new NotFoundException('Clinic not found');
    const nextSlots = await this.nextSlotMap(branch.services.map((sv) => sv.id));
    const onlineOrgs = await this.payments.organizationsWithOnline([branch.organization.id]);
    // The facility's own content: catalogue, running offers, uploaded photos and the hours its published
    // schedule adds up to. Shaped by the place's type, so a pharmacy page leads with products.
    const facilityPage = await this.facility.publicPage(branch.id, branch.organization.type);
    const services = branch.services.map(({ acceptsOnlinePayment, priceVerifiedAt, ...sv }) => {
      const nextSlotAt = nextSlots.get(sv.id) ?? null;
      return {
        ...sv,
        price: priceForPatient({ price: sv.price, priceVerifiedAt }),
        priceVerifiedAt,
        onlinePaymentAvailable: this.payments.canPayOnline({ acceptsOnlinePayment, price: sv.price, priceVerifiedAt }, onlineOrgs.has(branch.organization.id)),
        nextSlotAt, bookingState: publicBookingState(sv.bookingMode, nextSlotAt),
      };
    });
    // A doctor can be linked to the branch without a bookable service yet; list each verified doctor once.
    const doctors = new Map<string, { id: string; fullName: string; professionalBio: string | null; specialties: string[] }>();
    const addDoctor = (d: { id: string; fullName: string; professionalBio: string | null; specialties: { specialty: { nameAr: string } }[] } | null) => {
      if (d && !doctors.has(d.id)) doctors.set(d.id, { id: d.id, fullName: d.fullName, professionalBio: d.professionalBio, specialties: d.specialties.map((x) => x.specialty.nameAr) });
    };
    branch.doctorLinks.forEach((l) => addDoctor(l.doctor));
    branch.services.forEach((sv) => addDoctor(sv.doctor));
    return {
      id: branch.id, name: branch.name, addressLine: branch.addressLine, phone: branch.phone, directions: branch.directions,
      latitude: branch.latitude === null ? null : Number(branch.latitude),
      longitude: branch.longitude === null ? null : Number(branch.longitude),
      photoUrls: branch.photoUrls, village: branch.village, organization: branch.organization, hours: branch.hours,
      doctors: [...doctors.values()], services,
      facility: facilityPage,
    };
  }

  /**
   * Every facility that has a public page: an active branch of a verified organisation, the same rule
   * getPublicClinic applies. The sitemap is built from this, so it lists a place exactly when it is reachable.
   */

  async listPublicSlots(serviceId: string, dateText: string) {
    const date = parseLocalDate(dateText);
    const nextDate = addDays(date, 1);
    const startUtc = localDateTimeToUtc(dateText, '00:00');
    const endUtc = localDateTimeToUtc(nextDate.toISOString().slice(0, 10), '00:00');
    const service = await this.prisma.branchService.findFirst({
      where: {
        id: serviceId, isActive: true,
        branch: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
      },
      select: { id: true, bookingMode: true },
    });
    if (!service || service.bookingMode === 'CONTACT_ONLY') return { serviceId, date: dateText, items: [] };
    const slots = await this.prisma.availabilitySlot.findMany({
      where: {
        branchServiceId: serviceId, status: 'OPEN', startsAt: { gte: startUtc, lt: endUtc, gt: new Date() },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true },
    });
    return {
      serviceId, date: dateText,
      items: slots.filter(slot => slot.bookedCount < slot.capacity).map(slot => ({
        id: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt,
        remainingCapacity: slot.capacity - slot.bookedCount,
      })),
    };
  }

}
