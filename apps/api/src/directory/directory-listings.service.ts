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
import { liveHoldCount, liveHoldSeatsSql, slotHasRoom, slotSeatsLeft } from '../common/slot-holds';

/**
 * The places side of the directory: pharmacies, labs and clinics as places, browsed by speciality, area, village
 * or kind, plus the card extras (photo, open now, next free time) those lists draw.
 */
import { KIND_SEARCH_LABEL, NO_CARD, type CardSlot, type PlaceCardExtras } from './directory.constants';

/** The earlier of two ISO times, either of which may be missing. */
function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(b).getTime() < new Date(a).getTime() ? b : a;
}

/** One line of the grouped statement behind a place's card: a time, and which of the place's times it is. */
type PlaceCardSlotRow = {
  organizationId: string;
  slotId: string;
  startsAt: Date;
  serviceId: string;
  serviceNameAr: string;
  /** The clinic's own price, and only while the clinic verified it: an unverified price is not a promise. */
  price: Prisma.Decimal | null;
  currency: string;
  bookingMode: string;
  /** 1 on the place's nearest time of any kind. */
  rnAny: bigint;
  /** 1..3 on the times a patient can book on the spot, and above 3 on the rest of them. */
  rnMode: bigint;
  /** Every Cairo day the place has a time on, the same answer for each of its lines. */
  days: string[] | null;
};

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
    // The card's photo is the place's own picture, so it stays for a suspended facility; its times do not, because a
    // suspended facility takes no bookings and a card promising one is a button that cannot work.
    const statuses = await this.prisma.organization.findMany({
      where: { id: { in: organizationIds } },
      select: { id: true, verificationStatus: true },
    });
    const bookingOrgs = new Set(statuses.filter((o) => o.verificationStatus === VerificationStatus.VERIFIED).map((o) => o.id));
    const branches = await this.prisma.branch.findMany({
      where: {
        organizationId: { in: organizationIds },
        isActive: true,
        organization: { verificationStatus: { in: [VerificationStatus.VERIFIED, VerificationStatus.SUSPENDED] } },
      },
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
    // The times are the part that grows with the directory: every linked place adds its own week of open times, and a
    // list that asked for all of those rows only to keep the nearest of each would grow with the places themselves.
    // So the nearest time, the three a patient can book on the spot and the days the place has times on come back as
    // one grouped statement (placeCardSlots), and the rows behind the answer stay in the database.
    // An empty list is not "no times": the statement joins its ids into one row of parameters, and no ids is a
    // statement it refuses to build. A page where every place is suspended is a page with no times at all.
    const slots = bookingOrgs.size > 0 ? await this.placeCardSlots([...bookingOrgs], now) : [];
    // A price reaches a patient only after the clinic's own price was verified. An unverified price is not a promise,
    // so the card is handed null and says nothing about money rather than a number nobody confirmed. The statement
    // hands that price back with each time it belongs to.
    const cardSlot = (row: PlaceCardSlotRow): CardSlot => ({
      id: row.slotId,
      startsAt: row.startsAt,
      serviceId: row.serviceId,
      serviceNameAr: row.serviceNameAr,
      price: row.price === null ? null : Number(row.price),
      currency: row.currency,
    });
    // The nearest time of any kind per place, up to three times a patient can book straight away, and every day the
    // place has a time on: the same answer as before, read off the grouped statement instead of the rows behind it.
    const nearest = new Map<string, CardSlot & { mode: string }>();
    const nextThree = new Map<string, CardSlot[]>();
    const days = new Map<string, Set<string>>();
    for (const row of slots) {
      const card = cardSlot(row);
      if (Number(row.rnAny) === 1) nearest.set(row.organizationId, { ...card, mode: row.bookingMode });
      // Only a service that books on the spot gets a button: a request service has a day, not a time to promise.
      if (row.bookingMode === 'DIRECT' && Number(row.rnMode) <= 3) {
        const list = nextThree.get(row.organizationId) ?? [];
        list.push(card);
        nextThree.set(row.organizationId, list);
      }
      if (row.days?.length) days.set(row.organizationId, new Set(row.days));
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
        // Ordered by the time a patient would take, not by the order the statement happened to answer in.
        nextSlots: [...(nextThree.get(organizationId) ?? [])].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
        nearestSlot: near,
        // Sorted as words, not as bytes: the day keys are strings, and a plain sort would compare them as code points.
        openDays: [...(days.get(organizationId) ?? [])].sort((a, b) => a.localeCompare(b)),
      });
    }
    return out;
  }

  /**
   * The card's times for every linked place, in one grouped statement.
   *
   * A linked place adds its own week of open times, and asking for every one of those rows only to keep the nearest of
   * each is the cost that grows with the directory itself. The rows stay here: the statement answers with the place's
   * nearest time, the three a patient can book on the spot, and the days it has times on, however many places are
   * linked. Two weeks ahead is the window the directory's day filter offers, so the days it counts are exactly the
   * days it can show a time for.
   *
   * The rule about a seat a hold is keeping is not repeated: it is `liveHoldSeatsSql` (common/slot-holds.ts), the same
   * statement the booking screens read, so a time a card offers is never one the booking page refuses.
   */
  private async placeCardSlots(organizationIds: string[], now: Date): Promise<PlaceCardSlotRow[]> {
    const horizon = new Date(now.getTime() + 14 * 86_400_000);
    const ids = Prisma.join(organizationIds.map((id) => Prisma.sql`${id}::uuid`));
    return this.prisma.$queryRaw<PlaceCardSlotRow[]>`
      -- MATERIALIZED, not inlined: the three steps read the same set, and an inlined CTE would be asked for again
      -- once per line of the answer (measured: 460 ms against 85 ms for 154 places).
      WITH candidate AS MATERIALIZED (
        SELECT
          b.organization_id AS org_id,
          s.id AS slot_id,
          s.starts_at,
          bs.id AS service_id,
          ms.name_ar AS service_name_ar,
          CASE WHEN bs.price_verified_at IS NOT NULL THEN bs.price END AS price,
          bs.currency,
          bs.booking_mode::text AS booking_mode,
          to_char(s.starts_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day_key
        FROM availability_slots s
        JOIN branch_services bs ON bs.id = s.branch_service_id
        JOIN medical_services ms ON ms.id = bs.medical_service_id
        JOIN branches b ON b.id = bs.branch_id
        JOIN organizations o ON o.id = b.organization_id
        LEFT JOIN doctor_profiles d ON d.id = bs.doctor_id
        WHERE b.organization_id IN (${ids})
          AND s.status = 'OPEN'
          AND s.starts_at > ${now}
          AND s.starts_at < ${horizon}
          AND bs.is_active
          AND ms.is_active
          AND b.is_active
          AND o.verification_status = 'VERIFIED'
          AND (bs.doctor_id IS NULL OR d.verification = 'VERIFIED')
          AND s.booked_count + ${Prisma.raw(liveHoldSeatsSql('s', 'slot_holds'))} < s.capacity
      ),
      ranked AS MATERIALIZED (
        SELECT
          c.*,
          row_number() OVER (PARTITION BY c.org_id ORDER BY c.starts_at) AS rn_any,
          -- The times a patient can book on the spot come first, so their row numbers are 1, 2, 3 in time order.
          row_number() OVER (PARTITION BY c.org_id ORDER BY (c.booking_mode <> 'DIRECT'), c.starts_at) AS rn_mode
        FROM candidate c
      ),
      -- The days a place has a time on, counted once for every place rather than once per line of the answer.
      days AS MATERIALIZED (
        SELECT c.org_id, jsonb_agg(DISTINCT c.day_key) AS days
        FROM candidate c
        GROUP BY c.org_id
      )
      SELECT
        r.org_id AS "organizationId",
        r.slot_id AS "slotId",
        r.starts_at AS "startsAt",
        r.service_id AS "serviceId",
        r.service_name_ar AS "serviceNameAr",
        r.price,
        r.currency,
        r.booking_mode AS "bookingMode",
        r.rn_any AS "rnAny",
        r.rn_mode AS "rnMode",
        d.days
      FROM ranked r
      JOIN days d ON d.org_id = r.org_id
      WHERE r.rn_any = 1 OR (r.booking_mode = 'DIRECT' AND r.rn_mode <= 3)
    `;
  }

  async listPublicPlaces() {
    const rows = await this.prisma.branch.findMany({
      // The sitemap lists a place exactly when its page answers, so a suspended facility is in it: its page still works.
      where: {
        isActive: true,
        organization: { verificationStatus: { in: [VerificationStatus.VERIFIED, VerificationStatus.SUSPENDED] } },
      },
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
