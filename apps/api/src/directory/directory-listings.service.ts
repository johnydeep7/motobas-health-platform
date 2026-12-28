import { FeaturesService } from '../growth/features.service';
import { readCoordinatePrecision } from './coordinate-precision';
import { FacilityPageService } from '../facility/facility.service';
import { PrismaService } from '../prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { Prisma, ServiceCategory, VerificationStatus } from '../generated/prisma/client';
import { toPublicHours } from './listing-hours';
import { cairoDate, cairoDayStart, openStateNow } from './open-now';
import { matchRank } from '../common/arabic-search';
import { buildSpecialtyMatcher } from '../common/specialty-groups';
import { SpecialtyTaxonomyService } from './specialty-taxonomy.service';
import { isReadablePlaceName } from '../common/place-name';
import { publicListingWhere } from './listing-visibility';
import { liveHold, liveHoldCount, slotHasRoom, slotSeatsLeft } from '../common/slot-holds';

/**
 * The most times one answer reads before it stops asking.
 *
 * It is a ceiling on a single request, not a rule about the directory: a facility with a busy week adds hundreds of
 * times, and the answer only ever needs the nearest one of each. When the ceiling is reached the places at the end of
 * the list fall back to «مفيش مواعيد معلنة» rather than to a wrong time, which is why it is written here with a name
 * instead of a number inside the query.
 */
const SLOT_READ_CAP = 6000;

/**
 * The places side of the directory: pharmacies, labs and clinics as places, browsed by speciality, area, village
 * or kind, plus the card extras (photo, open now, next free time) those lists draw.
 */
import { cairoDayKey, KIND_SEARCH_LABEL, NO_CARD, type CardSlot, type PlaceCardExtras } from './directory.constants';

/** The earlier of two ISO times, either of which may be missing. */
function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(b).getTime() < new Date(a).getTime() ? b : a;
}

@Injectable()
export class DirectoryListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facility: FacilityPageService,
    private readonly features: FeaturesService,
    private readonly taxonomy: SpecialtyTaxonomyService,
  ) {}

  async listPublicListings(f: { specialty?: string; village?: string; kind?: string; q?: string; group?: string }) {
    const rows = await this.prisma.directoryListing.findMany({
      where: {
        ...publicListingWhere(),
        ...(f.specialty ? { specialtyAr: f.specialty } : {}),
        ...(f.village ? { villageNameAr: f.village } : {}),
        ...(f.kind ? { kind: f.kind } : {}),
      },
      orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }],
      select: {
        id: true,
        kind: true,
        nameAr: true,
        specialtyAr: true,
        villageNameAr: true,
        addressText: true,
        latitude: true,
        longitude: true,
        phone: true,
        verificationStatus: true,
        organizationId: true,
        isFeatured: true,
        featuredRank: true,
        notes: true,
        hoursNote: true,
        hoursCheckedAt: true,
        hours: { select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true } },
      },
    });
    // Confirmed places come first inside each specialty; the rest keep their name order.
    const sorted = [...rows].sort(
      (a, b) => Number(b.verificationStatus === VerificationStatus.VERIFIED) - Number(a.verificationStatus === VerificationStatus.VERIFIED),
    );
    // hours stays null when nobody published any, so the page can say the hours are unknown instead of showing a blank table.
    const now = new Date();
    const features = await this.features.map();
    // The card fields exist only while the owner's switch is on: with it off this endpoint answers exactly what it
    // answered before the cards existed, so every page and test that reads it keeps working unchanged.
    const cards = features.FACILITY_CARD;
    // The speciality layer orders places by what a patient can actually do with them, which needs the same slot lookup
    // the cards use. With both switches off nothing extra is queried and the answer is the one it always was.
    const browse = features.SPECIALTY_BROWSE;
    // The sections the owner keeps in the panel, and the matcher that turns a place's own label into one of them.
    const matcher = browse ? await this.taxonomy.matcher() : null;
    const extras =
      cards || browse
        ? await this.placeCardExtras(
            [...new Set(sorted.map((r) => r.organizationId).filter((id): id is string => Boolean(id)))],
            features.FACILITY_CARD_PHOTO,
            now,
          )
        : new Map<string, PlaceCardExtras>();
    const withHours = sorted.map(({ verificationStatus, hours, hoursNote, hoursCheckedAt, notes, ...r }) => {
      const publicHours = toPublicHours(hours, hoursNote, hoursCheckedAt);
      const card = cards ? (extras.get(r.organizationId ?? '') ?? NO_CARD) : null;
      // The group a place belongs to travels with it while the layer is on, so a page can head a section with
      // «أطفال» instead of the six different ways the places wrote it.
      const specialty = matcher ? matcher(r.specialtyAr) : null;
      // A place whose speciality nobody set is marked as such rather than given a section: «تخصص غير محدد» is not a
      // speciality a patient can choose, and it must never reach a page as one.
      const needsSpecialty = browse && !specialty;
      // How good the coordinate is travels with the place, read from its own notes, so the map and the place page can
      // tell a patient when a pin is the village centre rather than the clinic's door.
      const coordinate = readCoordinatePrecision(notes);
      return {
        ...r,
        verification: verificationStatus,
        hours: publicHours,
        openNow: openStateNow(publicHours?.days, now),
        coordinatePrecision: coordinate.precision,
        coordinateBasisAr: coordinate.basisAr,
        ...(card ?? {}),
        ...(specialty ? { specialtyGroupKey: specialty.key, specialtyGroupNameAr: specialty.nameAr } : {}),
        ...(needsSpecialty ? { needsSpecialty: true } : {}),
      };
    });
    // The speciality layer: one group of places, in the order a patient would want them. The key is the one the index
    // handed out, so a speciality nobody defined yet is reachable too; a key that matches nothing answers nothing.
    const inGroup = browse && f.group ? withHours.filter((l) => l.specialtyGroupKey === f.group) : withHours;
    const query = f.q?.trim();
    // Ranked, not just filtered: the place's own name and specialty first, its address last, so «صيدلية» leads with
    // pharmacies instead of a clinic whose address happens to mention one.
    const items = query
      ? inGroup
          .map((l) => ({
            l,
            rank: matchRank(
              {
                name: l.nameAr,
                specialty: l.specialtyAr,
                kind: KIND_SEARCH_LABEL[l.kind] ?? l.kind,
                village: l.villageNameAr,
                address: l.addressText,
              },
              query,
            ),
          }))
          .filter((x): x is { l: (typeof inGroup)[number]; rank: number } => x.rank !== null)
          .sort((a, b) => a.rank - b.rank || a.l.nameAr.localeCompare(b.l.nameAr, 'ar'))
          .map((x) => x.l)
      : inGroup;
    // With the layer on, a section is a group: the four ways the places wrote «أطفال» share one heading, and the order
    // inside it spans all four. Off, a section is the place's own label, exactly as before.
    const bySpecialty: Record<string, typeof items> = {};
    // A place whose label only means "nobody said" gets no section of its own. Its own words would otherwise be read as
    // a speciality by every surface that draws the sections as choices — the app drew «تخصص غير محدد» as a tile a
    // patient could tap — so those places are handed back separately and the panel is where their speciality is set.
    const unsorted: typeof items = [];
    for (const r of items) {
      const group = matcher ? matcher(r.specialtyAr) : null;
      if (browse && !group) {
        unsorted.push(r);
        continue;
      }
      const section = group?.nameAr || r.specialtyAr;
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
      // The pinned places keep the order the owner gave them: 1 first, and the unnumbered ones after the numbered.
      // Only while the owner's switch is on. With FEATURED_PLACEMENT off a pin must not reorder anything and the flag
      // must not reach the pages: a paid pin that still leads the list, and still says «إعلان», is a switch that lies.
      const pinned = features.FEATURED_PLACEMENT;
      const rank = (l: { isFeatured?: boolean; featuredRank?: number | null }) =>
        pinned && l.isFeatured ? (l.featuredRank ?? 500) : 1_500;
      for (const key of Object.keys(bySpecialty)) {
        bySpecialty[key].sort(
          (a, b) =>
            rank(a) - rank(b) ||
            slotRank(b) - slotRank(a) ||
            openRank(b) - openRank(a) ||
            verifiedRank(b) - verifiedRank(a) ||
            a.nameAr.localeCompare(b.nameAr, 'ar'),
        );
      }
      // Off, the flag never leaves this method, exactly as it already did without the browse layer.
      if (!pinned) {
        for (const key of Object.keys(bySpecialty)) {
          for (const row of bySpecialty[key]) delete (row as { isFeatured?: boolean }).isFeatured;
        }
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
    const groups = matcher
      ? this.groupCounts(
          items.map((r) => r.specialtyAr),
          matcher,
        )
      : null;
    return {
      count: items.length,
      verified,
      unverified: items.length - verified,
      bySpecialty,
      ...(groups ? { groups } : {}),
      ...(unsorted.length ? { unsorted, needsSpecialtyCount: unsorted.length } : {}),
    };
  }

  /**
   * How many places each speciality group holds, in the order the groups are written. One place of the list is one
   * place counted: a label nobody defined becomes its own group named with the place's own words, and a label that
   * only means "nobody said" is counted in nothing.
   */

  private groupCounts(specialties: string[], matcher: (label: string) => { key: string; nameAr: string } | null) {
    const counts = new Map<string, { key: string; nameAr: string; count: number }>();
    for (const label of specialties) {
      const group = matcher(label);
      if (!group) continue;
      const cur = counts.get(group.key) ?? { key: group.key, nameAr: group.nameAr, count: 0 };
      cur.count += 1;
      counts.set(group.key, cur);
    }
    // A label nobody defined becomes its own group and comes last: the owner's sections keep the order he gave them.
    return [...counts.values()].sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar'));
  }

  /**
   * Every village the directory really holds a place in, with how many, so each one can have its own page and a crawler
   * can find it. Built from the places themselves: a village with nothing in it is never listed, and nothing is invented.
   * Separate from `listVillages`, which answers the villages that have something bookable, for the area filter.
   */

  async listVillagePages() {
    const rows = await this.prisma.directoryListing.findMany({
      where: publicListingWhere(),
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

  /**
   * Every section a patient can choose, in the owner's order, with how many places each one holds today.
   *
   * The list is the taxonomy, not a count of what happens to exist: a section with nothing in it yet is still here, with
   * a count of zero, so a patient finds it and reads a plain answer instead of finding nothing at all. A place whose
   * label only means "nobody said" is counted in nothing and never becomes a section of its own.
   */
  async listSpecialties() {
    const features = await this.features.map();
    if (!features.SPECIALTY_BROWSE)
      return { enabled: false, items: [] as Array<{ key: string; nameAr: string; count: number; kind: string }> };
    const [nodes, rows] = await Promise.all([
      this.taxonomy.nodes(),
      this.prisma.directoryListing.findMany({
        where: publicListingWhere(),
        select: { specialtyAr: true },
      }),
    ]);
    const counts = new Map(
      this.groupCounts(
        rows.map((row) => row.specialtyAr),
        buildSpecialtyMatcher(nodes),
      ).map((g) => [g.key, g.count]),
    );
    const items = nodes.map((node) => ({ key: node.key, nameAr: node.nameAr, count: counts.get(node.key) ?? 0, kind: node.kind }));
    return { enabled: true, count: items.length, items };
  }

  /**
   * What every collection page knows about itself, for the panel that writes its words.
   *
   * A specialty page says how many places it holds, in how many villages, and the nearest appointment anyone can book;
   * the page it renders those words on is built from the same public listing read this uses, so the preview the owner
   * reads in the panel cannot promise a number or a time the page would not say. A section with nothing in it yet is
   * here too, with a count of zero, because it still has a page that says so.
   */
  async specialtyPageFacts() {
    const [data, nodes] = await Promise.all([this.listPublicListings({}), this.taxonomy.nodes()]);
    const kindOf = new Map(nodes.map((node) => [node.key, node.kind as string]));
    const places = [...Object.values(data.bySpecialty ?? {}).flat(), ...(data.unsorted ?? [])] as Array<{
      specialtyGroupKey?: string;
      specialtyGroupNameAr?: string;
      villageNameAr?: string | null;
      nextSlotAt?: string | null;
    }>;
    type Village = { nameAr: string; count: number; nextSlotAt: string | null };
    type Row = { key: string; nameAr: string; kind: string; count: number; nextSlotAt: string | null; villages: Village[] };
    const rows = new Map<string, Row>();
    for (const node of nodes) {
      rows.set(node.key, { key: node.key, nameAr: node.nameAr, kind: node.kind as string, count: 0, nextSlotAt: null, villages: [] });
    }
    for (const place of places) {
      const key = place.specialtyGroupKey;
      // A place whose speciality nobody set has no section and so no page of its own to write words for.
      if (!key) continue;
      const row = rows.get(key) ?? {
        key,
        nameAr: place.specialtyGroupNameAr ?? key,
        kind: kindOf.get(key) ?? 'SPECIALITY',
        count: 0,
        nextSlotAt: null,
        villages: [],
      };
      row.count += 1;
      row.nextSlotAt = earliest(row.nextSlotAt, place.nextSlotAt ?? null);
      const village = (place.villageNameAr ?? '').trim();
      if (village) {
        const found = row.villages.find((v) => v.nameAr === village);
        if (found) {
          found.count += 1;
          found.nextSlotAt = earliest(found.nextSlotAt, place.nextSlotAt ?? null);
        } else row.villages.push({ nameAr: village, count: 1, nextSlotAt: place.nextSlotAt ?? null });
      }
      rows.set(key, row);
    }
    for (const row of rows.values()) {
      row.villages.sort((a, b) => b.count - a.count || a.nameAr.localeCompare(b.nameAr, 'ar'));
    }
    return { items: [...rows.values()] };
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
        id: true,
        startsAt: true,
        capacity: true,
        bookedCount: true,
        _count: liveHoldCount(now),
        branchService: {
          select: {
            id: true,
            bookingMode: true,
            medicalService: { select: { nameAr: true } },
            doctor: { select: { fullName: true, verification: true } },
            branch: { select: { id: true, name: true, village: { select: { nameAr: true } }, organization: { select: { name: true } } } },
          },
        },
      },
    });
    const seen = new Set<string>();
    const items = [];
    for (const slot of slots) {
      if (!slotHasRoom(slot)) continue;
      const service = slot.branchService;
      // A doctor the admin has not verified is not offered to patients anywhere else, so not here either.
      if (service.doctor && service.doctor.verification !== VerificationStatus.VERIFIED) continue;
      if (seen.has(service.id)) continue;
      seen.add(service.id);
      items.push({
        slotId: slot.id,
        startsAt: slot.startsAt,
        remaining: slotSeatsLeft(slot),
        serviceId: service.id,
        serviceName: service.medicalService.nameAr,
        doctor: service.doctor?.fullName ?? null,
        bookingMode: service.bookingMode,
        branchId: service.branch.id,
        branchName: service.branch.name,
        organizationName: service.branch.organization.name,
        villageNameAr: service.branch.village.nameAr,
      });
      if (items.length >= Math.min(Math.max(limit, 1), 20)) break;
    }
    return { date: cairoDate(now), items };
  }

  /**
   * What a visitor can actually book at this place. Only an admin-linked organisation produces services here;
   * an unlinked place stays information only. No notes, sources or patient data ever leave this method.
   */

  async listAreas() {
    const rows = await this.prisma.village.findMany({
      orderBy: [{ district: { nameAr: 'asc' } }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } },
    });
    return {
      items: rows
        .filter((v) => isReadablePlaceName(v.nameAr))
        .map((v) => ({
          id: v.id,
          nameAr: v.nameAr,
          districtNameAr: isReadablePlaceName(v.district.nameAr) ? v.district.nameAr : null,
          governorateNameAr: isReadablePlaceName(v.district.governorate.nameAr) ? v.district.governorate.nameAr : null,
        })),
    };
  }

  async listVillages() {
    const branches = await this.prisma.branch.findMany({
      where: {
        isActive: true,
        organization: { verificationStatus: VerificationStatus.VERIFIED },
        services: { some: { isActive: true, medicalService: { isActive: true } } },
      },
      select: {
        villageId: true,
        village: { select: { nameAr: true, district: { select: { nameAr: true } } } },
        _count: { select: { services: { where: { isActive: true } } } },
      },
    });
    const m = new Map<string, { id: string; nameAr: string; districtNameAr: string; serviceCount: number }>();
    for (const b of branches) {
      const cur = m.get(b.villageId) ?? {
        id: b.villageId,
        nameAr: b.village.nameAr,
        districtNameAr: b.village.district.nameAr,
        serviceCount: 0,
      };
      cur.serviceCount += b._count.services;
      m.set(b.villageId, cur);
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
        id: true,
        organizationId: true,
        photos: {
          orderBy: [{ isCover: 'desc' }, { position: 'asc' }, { createdAt: 'asc' }],
          take: 1,
          select: { id: true, thumbByteSize: true },
        },
      },
    });
    const photo = new Map<string, { branchId: string; photoId: string; hasThumb: boolean }>();
    for (const branch of branches) {
      if (photo.has(branch.organizationId) || !branch.photos.length) continue;
      photo.set(branch.organizationId, {
        branchId: branch.id,
        photoId: branch.photos[0].id,
        hasThumb: Boolean(branch.photos[0].thumbByteSize),
      });
    }
    const services = await this.prisma.branchService.findMany({
      where: {
        isActive: true,
        medicalService: { isActive: true },
        branch: {
          isActive: true,
          organizationId: { in: organizationIds },
          organization: { verificationStatus: VerificationStatus.VERIFIED },
        },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
      },
      select: {
        id: true,
        bookingMode: true,
        price: true,
        currency: true,
        priceVerifiedAt: true,
        medicalService: { select: { nameAr: true } },
        branch: { select: { organizationId: true } },
      },
    });
    const serviceById = new Map(services.map((s) => [s.id, s]));
    // Two weeks ahead is the window the directory's day filter offers, so the days it counts are exactly the days it
    // can show a time for. Anything past that horizon is not asked for and not counted.
    const horizon = new Date(now.getTime() + 14 * 86_400_000);
    const slots = services.length
      ? await this.prisma.availabilitySlot.findMany({
          where: { branchServiceId: { in: services.map((s) => s.id) }, status: 'OPEN', startsAt: { gt: now, lt: horizon } },
          orderBy: { startsAt: 'asc' },
          take: SLOT_READ_CAP,
          select: { id: true, branchServiceId: true, startsAt: true, capacity: true, bookedCount: true },
        })
      : [];
    // The seats the live holds are keeping, counted once for the whole answer instead of once per time: the same rule
    // (slot-holds.ts), asked as one grouped statement. Every place that gets linked adds times to this list, so a count
    // per time is the cost that grows with the directory itself.
    const heldBySlot = await this.liveHeldSeats(slots, now);
    // A price reaches a patient only after the clinic's own price was verified. An unverified price is not a promise,
    // so the card is handed null and says nothing about money rather than a number nobody confirmed.
    const cardSlot = (slot: { id: string; branchServiceId: string; startsAt: Date }, service: (typeof services)[number]): CardSlot => ({
      id: slot.id,
      startsAt: slot.startsAt,
      serviceId: slot.branchServiceId,
      serviceNameAr: service.medicalService.nameAr,
      price: service.priceVerifiedAt ? Number(service.price) : null,
      currency: service.currency,
    });
    // The nearest time of any kind per place, up to three times a patient can book straight away, and every day the
    // place has a time on. Same rows, one pass: the card, the sheet and the day filter all read from here.
    const nearest = new Map<string, CardSlot & { mode: string }>();
    const nextThree = new Map<string, CardSlot[]>();
    const days = new Map<string, Set<string>>();
    for (const slot of slots) {
      if (!slotHasRoom({ ...slot, _count: { holds: heldBySlot.get(slot.id) ?? 0 } })) continue;
      const service = serviceById.get(slot.branchServiceId);
      if (!service) continue;
      const organizationId = service.branch.organizationId;
      const card = cardSlot(slot, service);
      if (!nearest.has(organizationId)) nearest.set(organizationId, { ...card, mode: service.bookingMode });
      // Only a service that books on the spot gets a button: a request service has a day, not a time to promise.
      if (service.bookingMode === 'DIRECT') {
        const list = nextThree.get(organizationId) ?? [];
        if (list.length < 3) {
          list.push(card);
          nextThree.set(organizationId, list);
        }
      }
      const openDays = days.get(organizationId) ?? new Set<string>();
      openDays.add(cairoDayKey(slot.startsAt));
      days.set(organizationId, openDays);
    }
    for (const organizationId of organizationIds) {
      const picture = withPhoto ? photo.get(organizationId) : undefined;
      const near = nearest.get(organizationId) ?? null;
      out.set(organizationId, {
        photoUrl: picture ? this.facility.photoPath(picture.branchId, picture.photoId) : null,
        // Without the small copy the card uses the full photo, which still renders; it is simply heavier.
        photoThumbUrl: picture ? this.facility.photoPath(picture.branchId, picture.photoId, picture.hasThumb ? 'thumb' : 'full') : null,
        nextSlotAt: near ? near.startsAt.toISOString() : null,
        bookingServiceId: near ? near.serviceId : null,
        bookingMode: near ? near.mode : null,
        nextSlots: nextThree.get(organizationId) ?? [],
        nearestSlot: near,
        // Sorted as words, not as bytes: the day keys are strings, and a plain sort would compare them as code points.
        openDays: [...(days.get(organizationId) ?? [])].sort((a, b) => a.localeCompare(b)),
      });
    }
    return out;
  }

  /**
   * The seats the live holds are keeping, per time, in one statement.
   *
   * The rule itself is not repeated here: it is `liveHold` in common/slot-holds.ts, the same one every screen that
   * offers a time reads. What changes is how it is asked: the holds are grouped by the time they keep, over the services
   * of this answer, so the cost is one query per answer rather than one count per time inside it.
   */
  private async liveHeldSeats(slots: { id: string; branchServiceId: string }[], now: Date): Promise<Map<string, number>> {
    if (!slots.length) return new Map();
    const rows = await this.prisma.slotHold.groupBy({
      by: ['slotId'],
      where: { ...liveHold(now), slot: { branchServiceId: { in: [...new Set(slots.map((slot) => slot.branchServiceId))] } } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.slotId, row._count._all]));
  }

  async listPublicPlaces() {
    const rows = await this.prisma.branch.findMany({
      where: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
      orderBy: [{ organization: { name: 'asc' } }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        organization: { select: { name: true, type: true, updatedAt: true } },
        village: { select: { nameAr: true } },
      },
    });
    return {
      count: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        organizationName: r.organization.name,
        type: r.organization.type,
        villageNameAr: r.village.nameAr,
        updatedAt: r.organization.updatedAt,
      })),
    };
  }
}
