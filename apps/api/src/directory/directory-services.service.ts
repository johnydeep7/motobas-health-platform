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
import { hoursToShow, resolveWhatsappNumber } from '@motobas/contracts';
import { serviceIsBookable } from '../common/bookable-service';
import { sqlTable } from '../common/db-schema';
import { PublicDoctorProfilesService } from '../doctor-profiles/public-doctor-profiles.service';
import { priceForPatient } from '../common/patient-price';
import { foldArabic } from '../common/arabic-search';
import { liveHoldCount, liveHoldSeatsSql, slotHasRoom, slotSeatsLeft } from '../common/slot-holds';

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
    private readonly doctorProfiles: PublicDoctorProfilesService,
  ) {}

  async listPublicServices(filters: { query?: string; villageId?: string; category?: string }) {
    const q = filters.query?.trim();
    const category =
      filters.category && Object.values(ServiceCategory).includes(filters.category as ServiceCategory)
        ? (filters.category as ServiceCategory)
        : undefined;
    // The words are matched after folding both sides (see idsMatchingText), so the row filter is by id rather than by
    // a `contains` that compares one spelling of the letters.
    const matching = q ? await this.idsMatchingText(q, filters.villageId, category) : null;
    const where: Prisma.BranchServiceWhereInput = {
      isActive: true,
      AND: [
        { OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }] },
        ...(matching ? [{ id: { in: matching } }] : []),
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
        id: true,
        bookingMode: true,
        durationMinutes: true,
        price: true,
        currency: true,
        acceptsOnlinePayment: true,
        priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true } },
        branch: {
          select: {
            id: true,
            organizationId: true,
            name: true,
            addressLine: true,
            phone: true,
            village: { select: { nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } } },
            organization: { select: { name: true, type: true, isFeatured: true } },
            photos: {
              orderBy: [{ isCover: 'desc' as const }, { position: 'asc' as const }],
              take: 1,
              select: { id: true, thumbByteSize: true },
            },
          },
        },
        doctor: {
          select: {
            id: true,
            fullName: true,
            professionalBio: true,
            verification: true,
            publicProfileEnabled: true,
            specialties: { select: { specialty: { select: { nameAr: true } } } },
          },
        },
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
        ...r,
        branch: { ...branch, organization },
        price: priceForPatient({ price: r.price, priceVerifiedAt }),
        onlinePaymentAvailable: this.payments.canPayOnline(
          { acceptsOnlinePayment, price: r.price, priceVerifiedAt },
          onlineOrgs.has(r.branch.organizationId),
        ),
        nextSlotAt,
        bookingState: publicBookingState(r.bookingMode, nextSlotAt),
        ...(features.FACILITY_CARD
          ? {
              photoUrl: features.FACILITY_CARD_PHOTO && photo ? this.facility.photoPath(branch.id, photo.id) : null,
              photoThumbUrl:
                features.FACILITY_CARD_PHOTO && photo
                  ? this.facility.photoPath(branch.id, photo.id, photo.thumbByteSize ? 'thumb' : 'full')
                  : null,
              isFeatured: features.FEATURED_PLACEMENT ? isFeatured : false,
            }
          : {}),
      };
    });
    // A pinned facility leads the results while the switch is on; otherwise the order is exactly what it was.
    if (features.FEATURED_PLACEMENT) {
      items.sort(
        (a, b) => Number((b as { isFeatured?: boolean }).isFeatured ?? false) - Number((a as { isFeatured?: boolean }).isFeatured ?? false),
      );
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
        id: true,
        organizationId: true,
        // The branch this place is, when an admin named one: a chain's three pages each answer with their own branch
        // instead of all three answering with every branch of the organisation.
        branchId: true,
        isPublished: true,
        hoursNote: true,
        hoursCheckedAt: true,
        hours: {
          orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }],
          select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true },
        },
      },
    });
    // A place the owner has switched off is not on the site, so its booking strip is not either.
    if (!listing || !listing.isPublished)
      throw new NotFoundException({ code: 'DIRECTORY_LISTING_NOT_FOUND', message: 'Listing not found' });
    if (!listing.organizationId) return { linked: false, services: [] };
    const org = await this.prisma.organization.findUnique({
      where: { id: listing.organizationId },
      select: { id: true, name: true, verificationStatus: true },
    });
    if (!org) return { linked: false, services: [] };
    const now = new Date();
    const until = new Date(now.getTime() + 14 * 86_400_000);
    // The branch the place is, when it is known; otherwise every active branch of the organisation, which is how a
    // single-place facility has always answered.
    const atBranch = listing.branchId ? { id: listing.branchId, isActive: true } : { isActive: true, organizationId: org.id };
    const rows = await this.prisma.branchService.findMany({
      where: { isActive: true, branch: atBranch },
      orderBy: [{ price: 'asc' }],
      take: 40,
      select: {
        id: true,
        bookingMode: true,
        price: true,
        priceVerifiedAt: true,
        currency: true,
        durationMinutes: true,
        medicalService: { select: { nameAr: true } },
        doctor: { select: { fullName: true } },
        branch: { select: { id: true, name: true } },
      },
    });
    // The place's own page (catalogue, offers, photos) lives on a branch, so a linked place points at its branches even
    // when it has nothing to book yet: a pharmacy still has products to show.
    const branches = await this.prisma.branch.findMany({
      where: listing.branchId ? { id: listing.branchId, isActive: true } : { organizationId: org.id, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        hours: {
          orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }],
          select: { weekday: true, opensAt: true, closesAt: true },
        },
      },
    });
    const slots = rows.length
      ? await this.prisma.availabilitySlot.findMany({
          where: { branchServiceId: { in: rows.map((r) => r.id) }, status: 'OPEN', startsAt: { gt: now, lt: until } },
          orderBy: { startsAt: 'asc' },
          take: 400,
          select: {
            id: true,
            branchServiceId: true,
            startsAt: true,
            endsAt: true,
            capacity: true,
            bookedCount: true,
            _count: liveHoldCount(now),
          },
        })
      : [];
    const byService = new Map<string, typeof slots>();
    for (const slot of slots) {
      if (!slotHasRoom(slot)) continue;
      const list = byService.get(slot.branchServiceId) ?? [];
      if (list.length < 8) list.push(slot);
      byService.set(slot.branchServiceId, list);
    }
    return {
      linked: true,
      organization: { id: org.id, name: org.name, verification: org.verificationStatus },
      branches: branches.map((b) => ({ id: b.id, name: b.name })),
      doctors: await this.doctorProfiles.atOrganization(org.id),
      ...(await this.placeHours(listing, branches, now)),
      services: rows.map((r) => ({
        id: r.id,
        name: r.medicalService.nameAr,
        doctor: r.doctor?.fullName ?? null,
        branch: r.branch.name,
        branchId: r.branch.id,
        bookingMode: r.bookingMode,
        currency: r.currency,
        durationMinutes: r.durationMinutes,
        // The clinic's own price for its service is the only source of a price. Until the clinic confirms it, the
        // patient is handed no number at all and reads the one unconfirmed sentence instead — the same one the
        // clinic page, the service page and the booking-tracking page show.
        price: priceForPatient(r),
        priceVerified: r.price !== null && Boolean(r.priceVerifiedAt),
        slots: (byService.get(r.id) ?? []).map((slot) => ({ id: slot.id, startsAt: slot.startsAt, remaining: slotSeatsLeft(slot) })),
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
    listing: {
      hoursNote: string | null;
      hoursCheckedAt: Date | null;
      hours: Array<{ weekday: number; isClosed: boolean; opensAt: string | null; closesAt: string | null; endsNextDay: boolean }>;
    },
    branches: Array<{ id: string; hours: Array<{ weekday: number; opensAt: string; closesAt: string }> }>,
    now: Date,
  ) {
    const own =
      branches.length === 1
        ? hoursToShow(await this.facility.publishedHours(branches[0].id, now), branches[0].hours)
        : { rows: [], source: 'none' as const };
    const publicHours = toPublicHours(listing.hours, listing.hoursNote, listing.hoursCheckedAt);
    const hours = own.rows.length
      ? {
          source: own.source,
          days:
            toPublicHours(
              own.rows.map((r) => ({ weekday: r.weekday, isClosed: false, opensAt: r.opensAt, closesAt: r.closesAt, endsNextDay: false })),
              null,
              null,
            )?.days ?? [],
        }
      : publicHours
        ? { source: 'public' as const, days: publicHours.days }
        : null;
    return { hours, openNow: hours ? openStateNow(hours.days, now) : null };
  }

  /** Every village in the platform's districts. Used by forms (clinic sign-up) that must offer a place even before it has a bookable service. */
  /** Public filter values. Rows whose stored name is a generated code are left out: a patient must never see one. */

  /**
   * The services whose own words match what the visitor typed, whatever spelling of the letters he used.
   *
   * A patient writes «اسنان» and the directory holds «أسنان»: two spellings, different bytes, and a `contains` in SQL
   * compares bytes, so the search answered nothing. The comparison here folds both sides the same way the directory
   * listings already fold them (`foldArabic` from the shared contracts): hamza forms, ta marbuta, ya/alef maqsura,
   * diacritics and tatweel are dropped, so «اسنان» reaches «أسنان» and «صيدليه» reaches «صيدلية». Every word of the
   * query has to appear in one of the six fields a patient searches by, which is what the old OR of six `contains`
   * did per word.
   *
   * Only the ids come back. The rows themselves are still read through Prisma, so the shape of a card, the price
   * rules and who may be shown to a patient stay in the one place they already live.
   */
  private async idsMatchingText(q: string, villageId?: string, category?: ServiceCategory): Promise<string[]> {
    const words = foldArabic(q).split(' ').filter(Boolean).slice(0, 4);
    if (!words.length) return [];
    // The same folding on the stored side, done by the database: lower case, no diacritics or tatweel, one spelling of
    // alef/ya/ta marbuta. Written as an expression rather than a column so nothing has to be added to the schema yet.
    const folded = (column: string) =>
      Prisma.raw(`translate(lower(regexp_replace(coalesce(${column}, ''), '[ً-ٰ]', '', 'g')), 'أإآٱىة', 'اااايه')`);
    const fields = [
      folded('ms.name_ar'),
      folded('b.name'),
      folded('v.name_ar'),
      folded('d.name_ar'),
      folded('o.name'),
      folded('doc.full_name'),
    ];
    const anyFieldHas = (word: string) =>
      Prisma.sql`(${Prisma.join(
        fields.map((field) => Prisma.sql`${field} LIKE ${`%${word}%`}`),
        ' OR ',
      )})`;
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT bs.id::text AS id
      FROM ${Prisma.raw(sqlTable('branch_services'))} bs
      JOIN ${Prisma.raw(sqlTable('branches'))} b ON b.id = bs.branch_id
      JOIN ${Prisma.raw(sqlTable('organizations'))} o ON o.id = b.organization_id
      JOIN ${Prisma.raw(sqlTable('medical_services'))} ms ON ms.id = bs.medical_service_id
      LEFT JOIN ${Prisma.raw(sqlTable('villages'))} v ON v.id = b.village_id
      LEFT JOIN ${Prisma.raw(sqlTable('districts'))} d ON d.id = v.district_id
      LEFT JOIN ${Prisma.raw(sqlTable('doctor_profiles'))} doc ON doc.id = bs.doctor_id
      WHERE bs.is_active = true AND b.is_active = true AND ms.is_active = true
        AND o.verification_status::text = 'VERIFIED'
        AND (bs.doctor_id IS NULL OR doc.verification::text = 'VERIFIED')
        ${villageId ? Prisma.sql`AND b.village_id = ${villageId}::uuid` : Prisma.empty}
        ${category ? Prisma.sql`AND ms.category::text = ${category}` : Prisma.empty}
        AND ${Prisma.join(words.map(anyFieldHas), ' AND ')}
      LIMIT 200
    `);
    return rows.map((row) => row.id);
  }

  /**
   * The earliest time a patient can really take, per service, in one query.
   *
   * This used to be one query to find each service's candidate, then one more per service to check that candidate's
   * seats, then a third per service whose candidate was full: 1 + N to 1 + 2N round trips for one page of results, and
   * the page pays for its result count rather than for its work. `DISTINCT ON` with the same seat rule the booking
   * statement uses answers the whole page in a single pass, so a page of fifty services costs one round trip.
   */
  private async nextSlotMap(ids: string[]): Promise<Map<string, Date>> {
    if (!ids.length) return new Map();
    const holds = liveHoldSeatsSql('s', sqlTable('slot_holds'));
    const rows = await this.prisma.$queryRaw<Array<{ branch_service_id: string; starts_at: Date }>>(Prisma.sql`
      SELECT DISTINCT ON (s.branch_service_id) s.branch_service_id, s.starts_at
      FROM ${Prisma.raw(sqlTable('availability_slots'))} s
      WHERE s.branch_service_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND s.status = 'OPEN'
        AND s.starts_at > NOW()
        AND s.booked_count + ${Prisma.raw(holds)} < s.capacity
      ORDER BY s.branch_service_id, s.starts_at
    `);
    return new Map(rows.map((row) => [row.branch_service_id, row.starts_at]));
  }

  /** Public profile of one active, verified service. Only fields meant for patients. */

  async getPublicService(serviceId: string) {
    const row = await this.prisma.branchService.findFirst({
      where: { id: serviceId },
      select: {
        id: true,
        branchId: true,
        isActive: true,
        bookingMode: true,
        durationMinutes: true,
        homeCollectionAvailable: true,
        acceptsOnlinePayment: true,
        preparationInstructions: true,
        price: true,
        currency: true,
        priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true, isActive: true } },
        branch: {
          select: {
            id: true,
            name: true,
            addressLine: true,
            phone: true,
            whatsappNumber: true,
            whatsappEnabled: true,
            directions: true,
            organizationId: true,
            latitude: true,
            longitude: true,
            photoUrls: true,
            isActive: true,
            hours: {
              orderBy: [{ weekday: 'asc' as const }, { opensAt: 'asc' as const }],
              select: { weekday: true, opensAt: true, closesAt: true },
            },
            village: { select: { nameAr: true, district: { select: { nameAr: true } } } },
            organization: {
              select: { name: true, type: true, verifiedAt: true, description: true, logoUrl: true, verificationStatus: true },
            },
          },
        },
        doctor: {
          select: {
            fullName: true,
            professionalBio: true,
            verification: true,
            specialties: { select: { specialty: { select: { nameAr: true } } } },
          },
        },
      },
    });
    // The same rule the booking endpoint applies: a service the platform switched off is not a page and not a booking.
    if (!row || !serviceIsBookable(row)) throw new NotFoundException({ code: 'BOOKING_SERVICE_NOT_FOUND', message: 'Service not found' });
    const next = await this.nextSlotMap([row.id]);
    const { price, priceVerifiedAt, isActive: _isActive, medicalService, branch: branchRow, doctor, ...rest } = row;
    const orgRow = await this.prisma.branch.findUniqueOrThrow({ where: { id: row.branchId }, select: { organizationId: true } });
    const onlinePaymentAvailable = this.payments.canPayOnline(
      { acceptsOnlinePayment: row.acceptsOnlinePayment, price, priceVerifiedAt },
      (await this.payments.organizationsWithOnline([orgRow.organizationId])).has(orgRow.organizationId),
    );
    // The rule's own fields decided whether this page exists, so they are not part of what it says: the offering's
    // switch, the service's switch, the branch's switch and the doctor's verification are dropped here.
    const { isActive: _branchActive, organization, whatsappNumber, whatsappEnabled, ...branchRest } = branchRow;
    const branch = {
      ...branchRest,
      // «واتساب»: the number a one-tap message opens, from the branch's own record. Null means the branch has none to
      // offer (a landline, or the switch off), and the page then draws no WhatsApp button at all.
      whatsapp: resolveWhatsappNumber({ whatsappNumber, whatsappEnabled }),
      organization: {
        name: organization.name,
        type: organization.type,
        verifiedAt: organization.verifiedAt,
        description: organization.description,
        logoUrl: organization.logoUrl,
      },
      latitude: branchRest.latitude === null ? null : Number(branchRest.latitude),
      longitude: branchRest.longitude === null ? null : Number(branchRest.longitude),
    };
    const nextSlotAt = next.get(row.id) ?? null;
    return {
      ...rest,
      medicalService: { nameAr: medicalService.nameAr, category: medicalService.category, description: medicalService.description },
      doctor: doctor ? { fullName: doctor.fullName, professionalBio: doctor.professionalBio, specialties: doctor.specialties } : doctor,
      branch,
      onlinePaymentAvailable,
      price: priceForPatient({ price, priceVerifiedAt }),
      priceVerifiedAt,
      nextSlotAt,
      bookingState: publicBookingState(row.bookingMode, nextSlotAt),
    };
  }

  /**
   * One clinic's public page: what the clinic itself filled in (intro, logo, photo links, opening hours, map point) plus the
   * services patients can book there and the verified doctors who work there. Nothing is filled in here: a field the clinic
   * left empty stays empty, so the page never shows an address, a photo or a time the clinic did not give us.
   */

  async getPublicClinic(branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      // A suspended facility keeps its page: the place exists, and a patient who cannot find it is the worse outcome.
      // What a suspension closes is the booking, and that is decided by serviceIsBookable and by `accepting` below.
      where: {
        id: branchId,
        isActive: true,
        organization: { verificationStatus: { in: [VerificationStatus.VERIFIED, VerificationStatus.SUSPENDED] } },
      },
      select: {
        id: true,
        name: true,
        addressLine: true,
        phone: true,
        whatsappNumber: true,
        whatsappEnabled: true,
        directions: true,
        latitude: true,
        longitude: true,
        photoUrls: true,
        village: { select: { nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } } },
        organization: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
            logoUrl: true,
            verifiedAt: true,
            verificationStatus: true,
          },
        },
        hours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }], select: { weekday: true, opensAt: true, closesAt: true } },
        services: {
          // Whether a patient may book an offering is decided below by serviceIsBookable, the same function the booking
          // endpoint calls, so the clinic's page and the booking cannot disagree about which offerings exist. One
          // clinic's list is small enough to read and filter here instead of writing the rule a second time in SQL.
          orderBy: { medicalService: { nameAr: 'asc' } },
          select: {
            id: true,
            isActive: true,
            bookingMode: true,
            durationMinutes: true,
            price: true,
            currency: true,
            priceVerifiedAt: true,
            acceptsOnlinePayment: true,
            medicalService: { select: { nameAr: true, category: true, description: true, isActive: true } },
            branch: { select: { isActive: true, organization: { select: { verificationStatus: true } } } },
            doctor: {
              select: {
                id: true,
                fullName: true,
                professionalBio: true,
                verification: true,
                publicProfileEnabled: true,
                specialties: { select: { specialty: { select: { nameAr: true } } } },
              },
            },
          },
        },
        doctorLinks: {
          where: { isActive: true, doctor: { verification: VerificationStatus.VERIFIED } },
          select: {
            doctor: {
              select: {
                id: true,
                fullName: true,
                professionalBio: true,
                publicProfileEnabled: true,
                specialties: { select: { specialty: { select: { nameAr: true } } } },
              },
            },
          },
        },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'DIRECTORY_CLINIC_NOT_FOUND', message: 'Clinic not found' });
    // Whether the facility is taking bookings at all. A suspended facility still describes what it offers; it just
    // cannot take a booking, so the page shows its services and prices and offers the phone instead of a form.
    const accepting = branch.organization.verificationStatus === VerificationStatus.VERIFIED;
    // Listed is "this offering exists on the page": the same rule serviceIsBookable applies minus the facility's own
    // status, so a suspended facility's services do not disappear with its bookings.
    const listed = branch.services.filter(
      (sv) => sv.isActive && sv.medicalService.isActive && (!sv.doctor || sv.doctor.verification === VerificationStatus.VERIFIED),
    );
    const bookable = accepting ? listed.filter((sv) => serviceIsBookable(sv)) : [];
    const nextSlots = await this.nextSlotMap(bookable.map((sv) => sv.id));
    const onlineOrgs = await this.payments.organizationsWithOnline([branch.organization.id]);
    // The facility's own content: catalogue, running offers, uploaded photos and the hours its published
    // schedule adds up to. Shaped by the place's type, so a pharmacy page leads with products.
    const facilityPage = await this.facility.publicPage(branch.id, branch.organization.type);
    const services = listed.map(
      ({ acceptsOnlinePayment, priceVerifiedAt, isActive: _isActive, medicalService, branch: _serviceBranch, doctor, ...sv }) => {
        const nextSlotAt = nextSlots.get(sv.id) ?? null;
        return {
          ...sv,
          // The rule's own fields decided that this offering is here at all, so they are not part of what the page says.
          medicalService: { nameAr: medicalService.nameAr, category: medicalService.category, description: medicalService.description },
          doctor: doctor
            ? { id: doctor.id, fullName: doctor.fullName, professionalBio: doctor.professionalBio, specialties: doctor.specialties }
            : doctor,
          price: priceForPatient({ price: sv.price, priceVerifiedAt }),
          priceVerifiedAt,
          onlinePaymentAvailable: this.payments.canPayOnline(
            { acceptsOnlinePayment, price: sv.price, priceVerifiedAt },
            onlineOrgs.has(branch.organization.id),
          ),
          nextSlotAt: accepting ? nextSlotAt : null,
          bookingState: publicBookingState(sv.bookingMode, nextSlotAt, accepting),
        };
      },
    );
    // A doctor can be linked to the branch without a bookable service yet; list each verified doctor once.
    const doctors = new Map<
      string,
      { id: string; fullName: string; professionalBio: string | null; specialties: string[]; publicProfileEnabled: boolean }
    >();
    const addDoctor = (
      d: {
        id: string;
        fullName: string;
        professionalBio: string | null;
        publicProfileEnabled: boolean;
        specialties: { specialty: { nameAr: string } }[];
      } | null,
    ) => {
      if (d && !doctors.has(d.id))
        doctors.set(d.id, {
          id: d.id,
          fullName: d.fullName,
          professionalBio: d.professionalBio,
          publicProfileEnabled: d.publicProfileEnabled,
          specialties: d.specialties.map((x) => x.specialty.nameAr),
        });
    };
    branch.doctorLinks.forEach((l) => addDoctor(l.doctor));
    listed.forEach((sv) => addDoctor(sv.doctor));
    return {
      id: branch.id,
      name: branch.name,
      addressLine: branch.addressLine,
      phone: branch.phone,
      // «واتساب»: the number the page's WhatsApp button opens, resolved once here so the page and the phone cannot
      // disagree about it. Null means there is no number WhatsApp can open, and no button is drawn.
      whatsapp: resolveWhatsappNumber({ whatsappNumber: branch.whatsappNumber, whatsappEnabled: branch.whatsappEnabled }),
      directions: branch.directions,
      latitude: branch.latitude === null ? null : Number(branch.latitude),
      longitude: branch.longitude === null ? null : Number(branch.longitude),
      photoUrls: branch.photoUrls,
      village: branch.village,
      organization: branch.organization,
      // What the page needs to offer the phone instead of a booking form, in one field the site and the app can read.
      acceptsBookings: accepting,
      hours: branch.hours,
      doctors: [...doctors.values()],
      services,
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
      where: { id: serviceId },
      select: {
        id: true,
        bookingMode: true,
        isActive: true,
        medicalService: { select: { isActive: true } },
        doctor: { select: { verification: true } },
        branch: { select: { isActive: true, organization: { select: { verificationStatus: true } } } },
      },
    });
    // The same rule the booking endpoint applies, so the times a page offers are times it would actually take.
    if (!service || !serviceIsBookable(service) || service.bookingMode === 'CONTACT_ONLY') return { serviceId, date: dateText, items: [] };
    const slots = await this.prisma.availabilitySlot.findMany({
      where: {
        branchServiceId: serviceId,
        status: 'OPEN',
        startsAt: { gte: startUtc, lt: endUtc, gt: new Date() },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true, _count: liveHoldCount(new Date()) },
    });
    // A time kept for the person at the front of that day's waiting list is not offered here, so a patient never picks a
    // time the booking endpoint would then refuse. It comes back on its own when the keep ends.
    return {
      serviceId,
      date: dateText,
      items: slots
        .filter((slot) => slotHasRoom(slot))
        .map((slot) => ({
          id: slot.id,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          remainingCapacity: slotSeatsLeft(slot),
        })),
    };
  }
}
