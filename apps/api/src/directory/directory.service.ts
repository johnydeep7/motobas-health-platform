import { PaymentsService } from '../payments/payments.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ServiceCategory, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';
import { publicBookingState } from './booking-state';
import { toPublicHours } from './listing-hours';
import { cairoDate, cairoDayStart, openStateNow } from './open-now';
import { matchRank } from '../common/arabic-search';
import { SPECIALTY_GROUPS, specialtyGroupOf } from '../common/specialty-groups';
import { isReadablePlaceName } from '../common/place-name';
import { FacilityPageService } from '../facility/facility.service';
import { FeaturesService } from '../growth/features.service';
import { sqlTable } from '../common/db-schema';

/** The words a patient types for a kind of place, so «صيدلية» and «معمل» find the places themselves and not only
 *  the bookable services of a clinic. Display labels live in the web app; these are for matching only. */
const KIND_SEARCH_LABEL: Record<string, string> = {
  DOCTOR: 'طبيب دكتور عيادة',
  CLINIC: 'عيادة مركز طبي',
  PHARMACY: 'صيدلية صيدليات',
  LAB: 'معمل معامل تحاليل مختبر',
  RADIOLOGY: 'أشعة مركز أشعة',
  HOSPITAL: 'مستشفى',
  FAMILY_HEALTH_UNIT: 'وحدة صحية طب الأسرة',
  OPTICS: 'نظارات بصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** What a place's card can say beyond its name and area, once the owner has turned the cards on. */
type PlaceCardExtras = {
  photoUrl: string | null;
  photoThumbUrl: string | null;
  nextSlotAt: string | null;
  bookingServiceId: string | null;
  bookingMode: string | null;
};

/** A place with nothing to add: no photo and nothing bookable. The card renders exactly its name, kind and area. */
const NO_CARD: PlaceCardExtras = { photoUrl: null, photoThumbUrl: null, nextSlotAt: null, bookingServiceId: null, bookingMode: null };

@Injectable()
export class DirectoryService {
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
    const cardSlots = await this.nextSlotsMap(rows.map((r) => r.id));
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
        price: priceVerifiedAt ? r.price : null,
        onlinePaymentAvailable: this.payments.canPayOnline({ acceptsOnlinePayment, price: r.price, priceVerifiedAt }, onlineOrgs.has(r.branch.organizationId)),
        nextSlotAt, bookingState: publicBookingState(r.bookingMode, nextSlotAt),
        ...(features.FACILITY_CARD ? {
          photoUrl: features.FACILITY_CARD_PHOTO && photo ? this.facility.photoPath(branch.id, photo.id) : null,
          photoThumbUrl: features.FACILITY_CARD_PHOTO && photo ? this.facility.photoPath(branch.id, photo.id, photo.thumbByteSize ? 'thumb' : 'full') : null,
          isFeatured: features.FEATURED_PLACEMENT ? isFeatured : false,
          // Up to three real times on the card itself, so a patient books without opening the place first. Only
          // direct booking gets them: a request-mode service has no slot to promise.
          nextSlots: r.bookingMode === 'DIRECT'
            ? (cardSlots.get(r.id) ?? []).map((slot) => ({ id: slot.id, startsAt: slot.startsAt }))
            : [],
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
  async listPublicListings(f: { specialty?: string; village?: string; kind?: string; q?: string; group?: string }) {
    const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
    const rows = await this.prisma.directoryListing.findMany({
      where: {
        verificationStatus: includeUnverified
          ? { in: [VerificationStatus.VERIFIED, VerificationStatus.UNVERIFIED] }
          : VerificationStatus.VERIFIED,
        ...(f.specialty ? { specialtyAr: f.specialty } : {}),
        ...(f.village ? { villageNameAr: f.village } : {}),
        ...(f.kind ? { kind: f.kind } : {}),
      },
      orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, kind: true, nameAr: true, specialtyAr: true, villageNameAr: true, addressText: true, latitude: true, longitude: true, phone: true, verificationStatus: true, organizationId: true, isFeatured: true,
        hoursNote: true, hoursCheckedAt: true, hours: { select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true } } },
    });
    // Confirmed places come first inside each specialty; the rest keep their name order.
    const sorted = [...rows].sort((a, b) => Number(b.verificationStatus === VerificationStatus.VERIFIED) - Number(a.verificationStatus === VerificationStatus.VERIFIED));
    // hours stays null when nobody published any, so the page can say the hours are unknown instead of showing a blank table.
    const now = new Date();
    const features = await this.features.map();
    // The card fields exist only while the owner's switch is on: with it off this endpoint answers exactly what it
    // answered before the cards existed, so every page and test that reads it keeps working unchanged.
    const cards = features.FACILITY_CARD;
    // The speciality layer orders places by what a patient can actually do with them, which needs the same slot lookup
    // the cards use. With both switches off nothing extra is queried and the answer is the one it always was.
    const browse = features.SPECIALTY_BROWSE;
    const extras = cards || browse
      ? await this.placeCardExtras(
        [...new Set(sorted.map((r) => r.organizationId).filter((id): id is string => Boolean(id)))],
        features.FACILITY_CARD_PHOTO,
        now,
      )
      : new Map<string, PlaceCardExtras>();
    const withHours = sorted.map(({ verificationStatus, hours, hoursNote, hoursCheckedAt, ...r }) => {
      const publicHours = toPublicHours(hours, hoursNote, hoursCheckedAt);
      const card = cards ? (extras.get(r.organizationId ?? '') ?? NO_CARD) : null;
      // The group a place belongs to travels with it while the layer is on, so a page can head a section with
      // «أطفال» instead of the six different ways the places wrote it.
      const specialty = browse ? specialtyGroupOf(r.specialtyAr) : null;
      return { ...r, verification: verificationStatus, hours: publicHours, openNow: openStateNow(publicHours?.days, now), ...(card ?? {}),
        ...(specialty ? { specialtyGroupKey: specialty.key, specialtyGroupNameAr: specialty.nameAr } : {}) };
    });
    // The speciality layer: one group of places, in the order a patient would want them. The key is the one the index
    // handed out, so a speciality nobody defined yet is reachable too; a key that matches nothing answers nothing.
    const inGroup = browse && f.group
      ? withHours.filter((l) => l.specialtyGroupKey === f.group)
      : withHours;
    const query = f.q?.trim();
    // Ranked, not just filtered: the place's own name and specialty first, its address last, so «صيدلية» leads with
    // pharmacies instead of a clinic whose address happens to mention one.
    const items = query
      ? inGroup
        .map((l) => ({
          l,
          rank: matchRank({
            name: l.nameAr, specialty: l.specialtyAr, kind: KIND_SEARCH_LABEL[l.kind] ?? l.kind,
            village: l.villageNameAr, address: l.addressText,
          }, query),
        }))
        .filter((x): x is { l: typeof inGroup[number]; rank: number } => x.rank !== null)
        .sort((a, b) => (a.rank - b.rank) || a.l.nameAr.localeCompare(b.l.nameAr, 'ar'))
        .map((x) => x.l)
      : inGroup;
    // With the layer on, a section is a group: the four ways the places wrote «أطفال» share one heading, and the order
    // inside it spans all four. Off, a section is the place's own label, exactly as before.
    const bySpecialty: Record<string, typeof items> = {};
    for (const r of items) {
      const section = (browse && specialtyGroupOf(r.specialtyAr)?.nameAr) || r.specialtyAr;
      (bySpecialty[section] ??= []).push(r);
    }
    // «تثبيت في أول النتائج»: the owner's pinned places lead their specialty, and every one of them says «إعلان».
    // With the switch off nothing is reordered and the flag never leaves this method.
    if (browse) {
      // Sensible order inside a speciality: the pinned ones first (that is «الإعلان»), then the places a patient can
      // book today, then the ones open right now, then the confirmed ones, and finally by name.
      const openRank = (l: { openNow?: string | null }) => (l.openNow === 'OPEN' ? 1 : 0);
      const slotRank = (l: { organizationId?: string | null }) => (extras.get(l.organizationId ?? '')?.nextSlotAt ? 1 : 0);
      const verifiedRank = (l: { verification?: string }) => (l.verification === VerificationStatus.VERIFIED ? 1 : 0);
      for (const key of Object.keys(bySpecialty)) {
        bySpecialty[key].sort((a, b) =>
          Number(b.isFeatured ?? false) - Number(a.isFeatured ?? false)
          || slotRank(b) - slotRank(a)
          || openRank(b) - openRank(a)
          || verifiedRank(b) - verifiedRank(a)
          || a.nameAr.localeCompare(b.nameAr, 'ar'));
      }
    } else if (features.FEATURED_PLACEMENT) {
      for (const key of Object.keys(bySpecialty)) {
        bySpecialty[key].sort((a, b) => Number(b.isFeatured ?? false) - Number(a.isFeatured ?? false));
      }
    } else {
      for (const key of Object.keys(bySpecialty)) {
        for (const row of bySpecialty[key]) delete (row as { isFeatured?: boolean }).isFeatured;
      }
    }
    const verified = items.filter((r) => r.verification === VerificationStatus.VERIFIED).length;
    // The sections, in the order a family looks for them, and only the ones that hold a place today.
    const groups = browse ? this.groupCounts(items.map((r) => r.specialtyAr)) : null;
    return { count: items.length, verified, unverified: items.length - verified, bySpecialty, ...(groups ? { groups } : {}) };
  }

  /**
   * How many places each speciality group holds, in the order the groups are written. One place of the list is one
   * place counted: a label nobody defined becomes its own group named with the place's own words, and a label that
   * only means "nobody said" is counted in nothing.
   */
  private groupCounts(specialties: string[]) {
    const counts = new Map<string, { key: string; nameAr: string; count: number }>();
    for (const label of specialties) {
      const group = specialtyGroupOf(label);
      if (!group) continue;
      const cur = counts.get(group.key) ?? { key: group.key, nameAr: group.nameAr, count: 0 };
      cur.count += 1;
      counts.set(group.key, cur);
    }
    const order = new Map(SPECIALTY_GROUPS.map((g, i) => [g.key, i]));
    return [...counts.values()].sort((a, b) =>
      (order.get(a.key) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.key) ?? Number.MAX_SAFE_INTEGER)
      || a.nameAr.localeCompare(b.nameAr, 'ar'));
  }

  /**
   * Every village the directory really holds a place in, with how many, so each one can have its own page and a crawler
   * can find it. Built from the places themselves: a village with nothing in it is never listed, and nothing is invented.
   * Separate from `listVillages`, which answers the villages that have something bookable, for the area filter.
   */
  async listVillagePages() {
    const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
    const rows = await this.prisma.directoryListing.findMany({
      where: { verificationStatus: includeUnverified ? { in: [VerificationStatus.VERIFIED, VerificationStatus.UNVERIFIED] } : VerificationStatus.VERIFIED },
      select: { villageNameAr: true, verificationStatus: true },
    });
    const counts = new Map<string, { nameAr: string; count: number; verified: number }>();
    for (const row of rows) {
      const name = row.villageNameAr.trim();
      if (!name) continue;
      const cur = counts.get(name) ?? { nameAr: name, count: 0, verified: 0 };
      cur.count += 1;
      if (row.verificationStatus === VerificationStatus.VERIFIED) cur.verified += 1;
      counts.set(name, cur);
    }
    const items = [...counts.values()].sort((a, b) => b.count - a.count || a.nameAr.localeCompare(b.nameAr, 'ar'));
    return { count: items.length, items };
  }

  /**
   * The speciality index: the groups the places already fall into, each with a count, and nothing invented. A group
   * with no place today is left out, so the index never offers a dead end. Off, it answers `enabled: false` and the
   * page keeps the plain filter it has always had.
   */
  async listSpecialties() {
    const features = await this.features.map();
    if (!features.SPECIALTY_BROWSE) return { enabled: false, items: [] as Array<{ key: string; nameAr: string; count: number }> };
    const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
    const rows = await this.prisma.directoryListing.findMany({
      where: { verificationStatus: includeUnverified ? { in: [VerificationStatus.VERIFIED, VerificationStatus.UNVERIFIED] } : VerificationStatus.VERIFIED },
      select: { specialtyAr: true },
    });
    return { enabled: true, items: this.groupCounts(rows.map((row) => row.specialtyAr)) };
  }

  /**
   * «أقرب ميعاد النهاردة»: the next open slots of the day, one per service, earliest first. Real rows from
   * availability_slots, so the strip can only ever show a time a patient can actually book; a day with nothing
   * left answers with an empty list and the page says so instead of inventing a time.
   */
  async listTodaySlots(limit = 6) {
    const now = new Date();
    const dayStart = cairoDayStart(now);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const slots = await this.prisma.availabilitySlot.findMany({
      where: {
        status: 'OPEN',
        startsAt: { gt: now, lt: dayEnd },
        branchService: {
          isActive: true,
          branch: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
          medicalService: { isActive: true },
        },
      },
      orderBy: { startsAt: 'asc' },
      take: 200,
      select: {
        id: true, startsAt: true, capacity: true, bookedCount: true,
        branchService: { select: {
          id: true, bookingMode: true,
          medicalService: { select: { nameAr: true } },
          doctor: { select: { fullName: true, verification: true } },
          branch: { select: { id: true, name: true, village: { select: { nameAr: true } }, organization: { select: { name: true } } } },
        } },
      },
    });
    const seen = new Set<string>();
    const items = [];
    for (const slot of slots) {
      if (slot.bookedCount >= slot.capacity) continue;
      const service = slot.branchService;
      // A doctor the admin has not verified is not offered to patients anywhere else, so not here either.
      if (service.doctor && service.doctor.verification !== VerificationStatus.VERIFIED) continue;
      if (seen.has(service.id)) continue;
      seen.add(service.id);
      items.push({
        slotId: slot.id, startsAt: slot.startsAt, remaining: slot.capacity - slot.bookedCount,
        serviceId: service.id, serviceName: service.medicalService.nameAr, doctor: service.doctor?.fullName ?? null,
        bookingMode: service.bookingMode, branchId: service.branch.id, branchName: service.branch.name,
        organizationName: service.branch.organization.name, villageNameAr: service.branch.village.nameAr,
      });
      if (items.length >= Math.min(Math.max(limit, 1), 20)) break;
    }
    return { date: cairoDate(now), items };
  }

  /**
   * What a visitor can actually book at this place. Only an admin-linked organisation produces services here;
   * an unlinked place stays information only. No notes, sources or patient data ever leave this method.
   */
  async listingBooking(id: string) {
    const listing = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, organizationId: true } });
    if (!listing) throw new NotFoundException('Listing not found');
    if (!listing.organizationId) return { linked: false, services: [] };
    const org = await this.prisma.organization.findUnique({ where: { id: listing.organizationId }, select: { id: true, name: true, verificationStatus: true } });
    if (!org) return { linked: false, services: [] };
    const now = new Date(); const until = new Date(now.getTime() + 14 * 86_400_000);
    const rows = await this.prisma.branchService.findMany({
      where: { isActive: true, branch: { isActive: true, organizationId: org.id } },
      orderBy: [{ price: 'asc' }],
      take: 40,
      select: { id: true, bookingMode: true, price: true, currency: true, durationMinutes: true,
        medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true } }, branch: { select: { id: true, name: true } } },
    });
    // The place's own page (catalogue, offers, photos) lives on a branch, so a linked place points at its branches even
    // when it has nothing to book yet: a pharmacy still has products to show.
    const branches = await this.prisma.branch.findMany({
      where: { organizationId: org.id, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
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
      branches,
      services: rows.map((r) => ({
        id: r.id, name: r.medicalService.nameAr, doctor: r.doctor?.fullName ?? null, branch: r.branch.name, branchId: r.branch.id,
        bookingMode: r.bookingMode, price: r.price === null ? null : Number(r.price), currency: r.currency, durationMinutes: r.durationMinutes,
        slots: (byService.get(r.id) ?? []).map((slot) => ({ id: slot.id, startsAt: slot.startsAt, remaining: slot.capacity - slot.bookedCount })),
        bookingState: publicBookingState(r.bookingMode, byService.get(r.id)?.[0]?.startsAt ?? null),
      })),
    };
  }

  /** Every village in the platform's districts. Used by forms (clinic sign-up) that must offer a place even before it has a bookable service. */
  /** Public filter values. Rows whose stored name is a generated code are left out: a patient must never see one. */
  async listAreas() {
    const rows = await this.prisma.village.findMany({
      orderBy: [{ district: { nameAr: 'asc' } }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } },
    });
    return {
      items: rows.filter((v) => isReadablePlaceName(v.nameAr)).map((v) => ({
        id: v.id,
        nameAr: v.nameAr,
        districtNameAr: isReadablePlaceName(v.district.nameAr) ? v.district.nameAr : null,
        governorateNameAr: isReadablePlaceName(v.district.governorate.nameAr) ? v.district.governorate.nameAr : null,
      })),
    };
  }

  async listVillages() {
    const branches = await this.prisma.branch.findMany({
      where: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED }, services: { some: { isActive: true, medicalService: { isActive: true } } } },
      select: { villageId: true, village: { select: { nameAr: true, district: { select: { nameAr: true } } } }, _count: { select: { services: { where: { isActive: true } } } } },
    });
    const m = new Map<string, { id: string; nameAr: string; districtNameAr: string; serviceCount: number }>();
    for (const b of branches) {
      const cur = m.get(b.villageId) ?? { id: b.villageId, nameAr: b.village.nameAr, districtNameAr: b.village.district.nameAr, serviceCount: 0 };
      cur.serviceCount += b._count.services; m.set(b.villageId, cur);
    }
    return {
      items: [...m.values()]
        .filter((v) => isReadablePlaceName(v.nameAr))
        .map((v) => ({ ...v, districtNameAr: isReadablePlaceName(v.districtNameAr) ? v.districtNameAr : null }))
        .sort((a, b) => b.serviceCount - a.serviceCount || a.nameAr.localeCompare(b.nameAr, 'ar')),
    };
  }

  /** Earliest open future slot per service (one query), so patients can see "next available" without opening each service. */
  /**
   * What a place's card can honestly show beyond its name: the photo its facility set as its cover, and the earliest
   * time a patient can really book there. Only an organisation the admin linked to a place has either; the 116
   * information-only places get nothing, and their card stays clean rather than padded.
   */
  private async placeCardExtras(organizationIds: string[], withPhoto: boolean, now: Date): Promise<Map<string, PlaceCardExtras>> {
    const out = new Map<string, PlaceCardExtras>();
    if (!organizationIds.length) return out;
    const branches = await this.prisma.branch.findMany({
      where: { organizationId: { in: organizationIds }, isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
      orderBy: { name: 'asc' },
      select: {
        id: true, organizationId: true,
        photos: { orderBy: [{ isCover: 'desc' }, { position: 'asc' }, { createdAt: 'asc' }], take: 1, select: { id: true, thumbByteSize: true } },
      },
    });
    const photo = new Map<string, { branchId: string; photoId: string; hasThumb: boolean }>();
    for (const branch of branches) {
      if (photo.has(branch.organizationId) || !branch.photos.length) continue;
      photo.set(branch.organizationId, { branchId: branch.id, photoId: branch.photos[0].id, hasThumb: Boolean(branch.photos[0].thumbByteSize) });
    }
    const services = await this.prisma.branchService.findMany({
      where: {
        isActive: true, medicalService: { isActive: true },
        branch: { isActive: true, organizationId: { in: organizationIds }, organization: { verificationStatus: VerificationStatus.VERIFIED } },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
      },
      select: { id: true, bookingMode: true, branch: { select: { organizationId: true } } },
    });
    const serviceById = new Map(services.map((s) => [s.id, s]));
    const slots = services.length
      ? await this.prisma.availabilitySlot.findMany({
        where: { branchServiceId: { in: services.map((s) => s.id) }, status: 'OPEN', startsAt: { gt: now } },
        orderBy: { startsAt: 'asc' }, take: 400,
        select: { branchServiceId: true, startsAt: true, capacity: true, bookedCount: true },
      })
      : [];
    const next = new Map<string, { at: Date; serviceId: string; mode: string }>();
    for (const slot of slots) {
      if (slot.bookedCount >= slot.capacity) continue;
      const service = serviceById.get(slot.branchServiceId);
      if (!service || next.has(service.branch.organizationId)) continue;
      next.set(service.branch.organizationId, { at: slot.startsAt, serviceId: slot.branchServiceId, mode: service.bookingMode });
    }
    for (const organizationId of organizationIds) {
      const picture = withPhoto ? photo.get(organizationId) : undefined;
      const slot = next.get(organizationId);
      out.set(organizationId, {
        photoUrl: picture ? this.facility.photoPath(picture.branchId, picture.photoId) : null,
        // Without the small copy the card uses the full photo, which still renders; it is simply heavier.
        photoThumbUrl: picture ? this.facility.photoPath(picture.branchId, picture.photoId, picture.hasThumb ? 'thumb' : 'full') : null,
        nextSlotAt: slot ? slot.at.toISOString() : null,
        bookingServiceId: slot ? slot.serviceId : null,
        bookingMode: slot ? slot.mode : null,
      });
    }
    return out;
  }

  /** The next open times of each service, up to `take` per service, for the buttons a card shows. */
  private async nextSlotsMap(ids: string[], take = 3): Promise<Map<string, { id: string; startsAt: Date }[]>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.availabilitySlot.findMany({
      where: { branchServiceId: { in: ids }, status: 'OPEN', startsAt: { gt: new Date() } },
      orderBy: { startsAt: 'asc' }, take: ids.length * 6,
      select: { id: true, branchServiceId: true, startsAt: true, capacity: true, bookedCount: true },
    });
    const out = new Map<string, { id: string; startsAt: Date }[]>();
    for (const row of rows) {
      if (row.bookedCount >= row.capacity) continue;
      const list = out.get(row.branchServiceId) ?? [];
      if (list.length < take) { list.push({ id: row.id, startsAt: row.startsAt }); out.set(row.branchServiceId, list); }
    }
    return out;
  }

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
    return { ...rest, branch, onlinePaymentAvailable, price: priceVerifiedAt ? price : null, priceVerifiedAt, nextSlotAt, bookingState: publicBookingState(row.bookingMode, nextSlotAt) };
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
        price: priceVerifiedAt ? sv.price : null,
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
  async listPublicPlaces() {
    const rows = await this.prisma.branch.findMany({
      where: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
      orderBy: [{ organization: { name: 'asc' } }, { name: 'asc' }],
      select: { id: true, name: true, organization: { select: { name: true, type: true, updatedAt: true } }, village: { select: { nameAr: true } } },
    });
    return {
      count: rows.length,
      items: rows.map((r) => ({
        id: r.id, name: r.name, organizationName: r.organization.name, type: r.organization.type,
        villageNameAr: r.village.nameAr, updatedAt: r.organization.updatedAt,
      })),
    };
  }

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
