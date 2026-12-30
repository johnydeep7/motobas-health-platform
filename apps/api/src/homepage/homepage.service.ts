import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
// The price a slot may show a patient is the booking rule itself: common/patient-price decides it, once.
import { priceForPatient } from '../common/patient-price';
import { serviceIsBookable } from '../common/bookable-service';
import { liveHoldCount, slotHasRoom } from '../common/slot-holds';
import { cairoClock, cairoDate, cairoDayStart, openStateNow } from '../directory/open-now';
import { bookableWindows, toPublicHours, type DayHours } from '../directory/listing-hours';
import { SpecialtyTaxonomyService } from '../directory/specialty-taxonomy.service';
import { publicListingWhere } from '../directory/listing-visibility';
import { HomeBlocksService, type HomeBlocks } from './home-blocks.controller';
import {
  CHALLENGE_METRIC_DEFAULTS,
  CHALLENGE_METRIC_LABELS,
  CHALLENGE_METRICS,
  DEFAULT_CHIPS,
  DEFAULT_FAQS,
  DEFAULT_GREETING,
  DEFAULT_HEADLINE,
  DEFAULT_KICKER,
  DEFAULT_RANKING_NOTE,
  DEFAULT_SECTIONS,
  DEFAULT_SEARCH_PLACEHOLDER,
  DEFAULT_SUBLINE,
  DEFAULT_TILES,
  DEFAULT_TRUST_LINE,
  HOMEPAGE_ID,
  MAX_CHIPS,
  SECTION_KEYS,
  STAT_TILE_KEYS,
  STAT_TILE_LABELS,
  challengeProgress,
  chipHref,
  isSafeHref,
  normalizeChip,
  type ChallengeMetric,
  type HomepageSection,
  type QuickChip,
  type SectionKey,
  type StatTileKey,
} from './homepage.defaults';
import type { HomepageSectionDto, UpdateHomepageDto } from './homepage.dto';
import { invalidatePublicCache } from '../common/public-cache';
import { publicConfirmedBookingsSince } from '../common/public-booking';

/** The town the directory is named after. It is not one of the villages, so the villages figure never counts it. */
const TOWN = 'مطوبس';

/** How long a visitor's browser may keep the composed page: short, so a place he adds shows up on the next visit. */
export const HOMEPAGE_CACHE_SECONDS = 60;

/** How far ahead «مواعيد متاحة النهاردة» looks when the owner has not said, and the widest he may set it. */
const DEFAULT_HORIZON_HOURS = 72;
const MAX_HORIZON_HOURS = 336;

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Every figure on this page is written the way the rest of it is written: with Arabic-Indic digits. */
const arabicDigits = (value: string): string => value.replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);

export type HomepageSettingsView = {
  greetingAr: string;
  headlineAr: string;
  sublineAr: string;
  /** The directory line «دليل مطوبس الطبي»: the fourth and smallest of the four lines above the field. */
  kickerAr: string;
  searchPlaceholderAr: string;
  /** The quick words under the box, in his order, each with the address it opens already worked out. */
  quickChips: Array<QuickChip & { href: string }>;
  sections: HomepageSection[];
  trustLineAr: string;
  rankingNoteAr: string;
};

/** One figure in the strip, already counted and already worded: the page draws what it is given and adds nothing. */
export type HomepageStatTile = { key: StatTileKey; labelAr: string; value: number };

export type HomepageStats = {
  places: number;
  villages: number;
  phones: number;
  /** Places that published opening hours, which is how many «مفتوح الآن» can ever speak about. */
  publishedHours: number;
  /** Clinics with a free appointment inside the horizon. The figure that says the platform can be used today. */
  bookableClinics: number;
  /** Confirmed bookings this month, or null when there are too few to say out loud. Never a zero dressed as news. */
  bookingsThisMonth: number | null;
  minBookings: number;
  /** The tiles to draw: only the ones he left on and only the ones whose figure is above zero. */
  tiles: HomepageStatTile[];
};

export type OpenNowCard = {
  id: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  kind: string;
  /** The published number, so «اتصل» is a real call and not a second trip to the place page. */
  phone: string | null;
  /** «يقفل ١٠:٠٠ م» while it is open, «يفتح ١٠:٠٠ ص» while the section is in its later-today state. */
  clock: string;
};

export type OfferCard = {
  id: string;
  titleAr: string;
  details: string | null;
  placeName: string;
  kind: string;
  villageNameAr: string;
  /** Both prices or neither: a card with one price would read as a discount the patient cannot check. */
  priceBefore: number | null;
  priceAfter: number | null;
  endsOn: string;
  href: string;
};

/** One free appointment, as a chip the patient can press. The service travels with it, because booking needs both. */
export type SlotTime = { slotId: string; serviceId: string; startsAt: string };

/** One clinic with something free to book, and the soonest times it has. */
export type SlotCard = {
  branchId: string;
  nameAr: string;
  kind: string;
  villageNameAr: string;
  serviceName: string;
  durationMinutes: number | null;
  price: number | null;
  currency: string;
  /** AUTO books on the spot; REQUEST goes to the clinic to confirm, and the card says which. */
  bookingMode: 'DIRECT' | 'REQUEST';
  times: SlotTime[];
  href: string;
};

export type HomepageSlots = {
  /** OPEN when there is a real time to show. NONE hides the section instead of drawing an empty box. */
  mode: 'OPEN' | 'NONE';
  horizonHours: number;
  /** True when the soonest appointment is today, which is what lets the page say «النهاردة» and mean it. */
  today: boolean;
  items: SlotCard[];
};

/** One place the owner put in «المتميزين», with the label a paid one carries. */
export type FeaturedCard = {
  id: string;
  nameAr: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  href: string;
  /** «مميز» for a paid placement. Never printed on a place he did not mark. */
  labelAr: string | null;
};

/**
 * «تحدي الشهر»: one figure the platform counted, the goal the owner set, and how full the bar is.
 *
 * The page draws what is here and counts nothing of its own, the same rule as the numbers strip: a bar that moved on
 * its own would be an invented number with a nicer face.
 */
export type HomepageChallenge = {
  metric: ChallengeMetric;
  /** What the number counts, in his words or the label that ships with the metric. */
  unitAr: string;
  value: number;
  target: number;
  remaining: number;
  percent: number;
  reached: boolean;
  titleAr: string;
  /** The sentence under the bar; may carry {value}, {target}, {remaining}, {percent} and {unit}. */
  sublineAr: string;
  buttonAr: string | null;
  href: string | null;
};

export type HomepagePayload = {
  settings: HomepageSettingsView;
  stats: HomepageStats;
  /** «تحدي الشهر»: one real figure against the goal he set. Null means the section is not drawn. */
  challenge: HomepageChallenge | null;
  featured: FeaturedCard[];
  blocks: HomeBlocks;
  specialities: Array<{ key: string; nameAr: string; count: number; kind: string; href: string }>;
  openNow: { mode: 'OPEN' | 'LATER' | 'NONE'; publishedHours: number; items: OpenNowCard[] };
  slots: HomepageSlots;
  offers: OfferCard[];
  faqs: Array<{ q: string; a: string }>;
};

const toMinutes = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};

/** «١٠:٠٠ م» for a stored "22:00", so the card says the closing time the way the page says every other time. */
function clockAr(hhmm: string): string {
  const minutes = toMinutes(hhmm);
  const hour24 = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const suffix = hour24 < 12 ? 'ص' : 'م';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${arabicDigits(String(hour12))}:${arabicDigits(String(minute).padStart(2, '0'))} ${suffix}`;
}

/** The window a place is inside right now, including one that started yesterday and ends after midnight. */
function openWindow(days: DayHours[], now: Date): { closesAt: string } | null {
  const { weekday, minutes } = cairoClock(now);
  const yesterday = days.find((d) => d.weekday === (weekday + 6) % 7);
  const overnight = bookableWindows(yesterday).find((w) => w.endsNextDay && minutes < toMinutes(w.closesAt));
  if (overnight) return { closesAt: overnight.closesAt };
  const today = days.find((d) => d.weekday === weekday);
  // Only a day that is open with a real window can close later; a day nobody published has no closing time.
  const current = bookableWindows(today).find((w) => minutes >= toMinutes(w.opensAt) && minutes < toMinutes(w.closesAt));
  return current ? { closesAt: current.closesAt } : null;
}

/** The next time a place opens within the window the owner set, today only: «تفتح لاحقًا اليوم» must not promise tomorrow. */
function opensLater(days: DayHours[], now: Date, withinHours: number): string | null {
  const { weekday, minutes } = cairoClock(now);
  const today = days.find((d) => d.weekday === weekday);
  if (!today || today.closed) return null;
  const horizon = minutes + withinHours * 60;
  const next = bookableWindows(today)
    .map((w) => toMinutes(w.opensAt))
    .filter((m) => m > minutes && m <= horizon)
    .sort((a, b) => a - b)[0];
  if (next === undefined) return null;
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

/** The tiles he saved, or the approved four when he never touched them; anything that is not a known tile is dropped. */
function readTiles(value: Prisma.JsonValue | null | undefined): Array<{ key: StatTileKey; enabled: boolean; labelAr?: string }> {
  const rows = Array.isArray(value) ? value : [];
  const tiles: Array<{ key: StatTileKey; enabled: boolean; labelAr?: string }> = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const key = String((row as Prisma.JsonObject).key ?? '');
    if (!(STAT_TILE_KEYS as readonly string[]).includes(key)) continue;
    if (tiles.some((tile) => tile.key === key)) continue;
    const enabled = typeof (row as Prisma.JsonObject).enabled === 'boolean' ? Boolean((row as Prisma.JsonObject).enabled) : true;
    const label = typeof (row as Prisma.JsonObject).labelAr === 'string' ? String((row as Prisma.JsonObject).labelAr).trim() : '';
    tiles.push({ key: key as StatTileKey, enabled, ...(label ? { labelAr: label } : {}) });
  }
  // A tile he never saved is still on the strip: the approved design does not lose a figure because an older panel
  // saved the section before the tile existed.
  for (const fallback of DEFAULT_TILES) if (!tiles.some((tile) => tile.key === fallback.key)) tiles.push({ ...fallback });
  return tiles;
}

/** The questions he wrote, or nothing: an empty list means the page shows the approved set. */
function readFaqs(value: Prisma.JsonValue | null | undefined): Array<{ q: string; a: string }> {
  const rows = Array.isArray(value) ? value : [];
  const faqs: Array<{ q: string; a: string }> = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const q = String((row as Prisma.JsonObject).q ?? '').trim();
    const a = String((row as Prisma.JsonObject).a ?? '').trim();
    if (q && a) faqs.push({ q: q.slice(0, 200), a: a.slice(0, 600) });
    if (faqs.length >= 12) break;
  }
  return faqs;
}

/** Anything that is not a section the page knows is dropped, and a section the owner left out is added back disabled. */
function readSections(value: Prisma.JsonValue | null | undefined): HomepageSection[] {
  const rows = Array.isArray(value) ? value : [];
  const byKey = new Map<string, Prisma.JsonObject>();
  for (const row of rows) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      const key = String((row as Prisma.JsonObject).key ?? '');
      if ((SECTION_KEYS as readonly string[]).includes(key) && !byKey.has(key)) byKey.set(key, row as Prisma.JsonObject);
    }
  }
  const merged: HomepageSection[] = [];
  for (const [key, row] of byKey) {
    const fallback = DEFAULT_SECTIONS.find((s) => s.key === key)!;
    const section: HomepageSection = { ...fallback, key: key as SectionKey };
    if (typeof row.enabled === 'boolean') section.enabled = row.enabled;
    if (typeof row.limit === 'number' && Number.isInteger(row.limit) && row.limit >= 0) section.limit = row.limit;
    if (typeof row.minCards === 'number') section.minCards = row.minCards;
    if (typeof row.minBookings === 'number') section.minBookings = row.minBookings;
    if (typeof row.showBookings === 'boolean') section.showBookings = row.showBookings;
    if (typeof row.laterHours === 'number') section.laterHours = row.laterHours;
    if (typeof row.horizonHours === 'number' && Number.isInteger(row.horizonHours) && row.horizonHours >= 1)
      section.horizonHours = Math.min(row.horizonHours, MAX_HORIZON_HOURS);
    if (Array.isArray(row.kinds)) section.kinds = row.kinds.map(String);
    if (Array.isArray(row.steps)) section.steps = row.steps.map(String).filter(Boolean);
    if (key === 'stats') section.tiles = readTiles(row.tiles);
    if (key === 'challenge') {
      if ((CHALLENGE_METRICS as readonly string[]).includes(String(row.metric))) section.metric = row.metric as ChallengeMetric;
      if (typeof row.target === 'number' && Number.isFinite(row.target)) section.target = Math.max(0, Math.floor(row.target));
      if (typeof row.minValue === 'number' && Number.isFinite(row.minValue)) section.minValue = Math.max(0, Math.floor(row.minValue));
      const unit = typeof row.unitAr === 'string' ? row.unitAr.trim().slice(0, 60) : '';
      if (unit) section.unitAr = unit;
    }
    if (key === 'faq') section.faqs = readFaqs(row.faqs);
    for (const field of ['titleAr', 'sublineAr', 'hintAr', 'buttonAr', 'href'] as const) {
      if (typeof row[field] === 'string' && (row[field] as string).trim()) section[field] = (row[field] as string).trim();
    }
    merged.push(section);
  }
  // A section the owner never touched is still on the page: the design he approved does not lose a section because the
  // settings row was saved by an older panel.
  for (const fallback of DEFAULT_SECTIONS) if (!byKey.has(fallback.key)) merged.push({ ...fallback });
  return merged;
}

/**
 * The quick words as the page draws them.
 *
 * A row that was never saved comes back as the four approved words, and so does every row written by the older panel:
 * they are read into the current shape instead of being thrown away. A list he emptied stays empty, because hiding or
 * deleting every word is a decision, not a missing setting.
 */
function readChips(value: Prisma.JsonValue | null | undefined): Array<QuickChip & { href: string }> {
  const rows = Array.isArray(value) ? value : DEFAULT_CHIPS;
  const chips = rows
    .map((row) => normalizeChip(row))
    .filter((chip): chip is QuickChip => chip !== null)
    .slice(0, MAX_CHIPS);
  return chips.map((chip) => ({ ...chip, href: chipHref(chip) }));
}

/** Why a quick word could not be saved, in the words the panel shows him. */
function chipProblem(label: string, kind: string | undefined, target: string): string {
  const name = label ? `«${label}»` : 'الكلمة السريعة';
  if (kind === 'section') {
    return `${name}: القسم «${target}» مش موجود في الرئيسية. اختر قسمًا من القائمة.`;
  }
  if (kind === 'search') return `${name}: اكتب كلمة البحث.`;
  if (kind === 'link') return `${name}: الرابط لازم يبدأ بـ / أو https.`;
  if (target && !isSafeHref(target)) return `${name}: الرابط لازم يبدأ بـ / أو https، أو يكون قسمًا من الصفحة.`;
  return `${name}: ناقصة. اكتب الكلمة وحدد بتودي على إيه.`;
}

/** One free slot as the query returns it, before it is grouped into a clinic card. */
type FreeSlot = {
  slotId: string;
  startsAt: Date;
  serviceId: string;
  bookingMode: 'DIRECT' | 'REQUEST';
  serviceName: string;
  durationMinutes: number | null;
  price: number | null;
  currency: string;
  branchId: string;
  organizationName: string;
  organizationType: string;
  villageNameAr: string;
};

/**
 * The home page: its own copy and layout from the panel, and every number on it counted from the directory and the
 * bookings at the moment the page is built. Nothing is stored as a figure, so a number on the page cannot outlive the
 * data behind it.
 */
@Injectable()
export class HomepageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taxonomy: SpecialtyTaxonomyService,
    private readonly homeBlocks: HomeBlocksService,
  ) {}

  /** What the page reads. A line he never saved reads as the approved default; a line he cleared stays cleared. */
  async read(): Promise<HomepageSettingsView> {
    const row = await this.prisma.homepageSettings.findUnique({ where: { id: HOMEPAGE_ID } });
    // Only null is a field that was never saved: an empty string is a line he emptied, and falling back on it put every
    // deleted line back on the page at the next load. Every line he can clear above the search box follows this one rule.
    const kept = (value: string | null | undefined, fallback: string) =>
      value === null || value === undefined ? fallback : value.trim();
    return {
      greetingAr: kept(row?.greetingAr, DEFAULT_GREETING),
      headlineAr: kept(row?.headlineAr, DEFAULT_HEADLINE),
      sublineAr: kept(row?.sublineAr, DEFAULT_SUBLINE),
      kickerAr: kept(row?.kickerAr, DEFAULT_KICKER),
      searchPlaceholderAr: kept(row?.searchPlaceholderAr, DEFAULT_SEARCH_PLACEHOLDER),
      quickChips: readChips(row?.quickChips),
      sections: readSections(row?.sections),
      trustLineAr: kept(row?.trustLineAr, DEFAULT_TRUST_LINE),
      rankingNoteAr: kept(row?.rankingNoteAr, DEFAULT_RANKING_NOTE),
    };
  }

  /** The panel's read: the same values it can edit, plus when it last changed. */
  async readForAdmin() {
    const [settings, row] = await Promise.all([
      this.read(),
      this.prisma.homepageSettings.findUnique({
        where: { id: HOMEPAGE_ID },
        select: {
          updatedAt: true,
          featuredSlotPriceEgp: true,
          bannerPriceEgp: true,
          featuredSlotYearlyPriceEgp: true,
          bannerYearlyPriceEgp: true,
          bookingFeeEgp: true,
          bookingFeeCapEgp: true,
          freeBookingUntilClinics: true,
        },
      }),
    ]);
    // The prices stay on his side: the public payload never carries them, so no figure reaches a patient until he
    // decides to sell something, and nothing here turns a placement on.
    return {
      ...settings,
      updatedAt: row?.updatedAt?.toISOString() ?? null,
      pricing: {
        featuredSlotPriceEgp: row?.featuredSlotPriceEgp ?? null,
        bannerPriceEgp: row?.bannerPriceEgp ?? null,
        featuredSlotYearlyPriceEgp: row?.featuredSlotYearlyPriceEgp ?? null,
        bannerYearlyPriceEgp: row?.bannerYearlyPriceEgp ?? null,
        bookingFeeEgp: row?.bookingFeeEgp ?? null,
        bookingFeeCapEgp: row?.bookingFeeCapEgp ?? null,
        freeBookingUntilClinics: row?.freeBookingUntilClinics ?? null,
      },
    };
  }

  /**
   * One save from the panel. Only the fields in the request change, every change lands in the audit log, and the
   * section list keeps the order it was sent in, which is how the owner arranges the page.
   */
  async update(adminId: string, dto: UpdateHomepageDto): Promise<HomepageSettingsView> {
    const before = await this.read();
    const data: Prisma.HomepageSettingsUpdateInput = { updatedBy: adminId };

    if (dto.greetingAr !== undefined) data.greetingAr = dto.greetingAr.trim();
    for (const field of ['headlineAr', 'sublineAr', 'kickerAr', 'searchPlaceholderAr', 'trustLineAr', 'rankingNoteAr'] as const) {
      // An empty string is stored as an empty string: the line he cleared has to stay cleared, so this is not written
      // as null (which the read takes to mean "never saved" and answers with the approved default).
      if (dto[field] !== undefined) data[field] = (dto[field] ?? '').trim();
    }
    for (const field of [
      'featuredSlotPriceEgp',
      'bannerPriceEgp',
      'featuredSlotYearlyPriceEgp',
      'bannerYearlyPriceEgp',
      'bookingFeeEgp',
      'bookingFeeCapEgp',
      'freeBookingUntilClinics',
    ] as const) {
      if (dto[field] !== undefined) data[field] = dto[field] ?? null;
    }
    if (dto.quickChips !== undefined) {
      // A row he left blank is not a word: it is dropped, which is what an empty row on the panel means. A row he filled
      // but that points nowhere is an error he has to see, not something the API quietly discards.
      const chips: QuickChip[] = [];
      for (const row of dto.quickChips.slice(0, MAX_CHIPS)) {
        const label = (row.label ?? '').trim();
        const target = (row.target ?? row.href ?? '').trim();
        if (!label && !target) continue;
        const chip = normalizeChip({ label, kind: row.kind, target, enabled: row.enabled, href: row.href });
        if (!chip) throw new BadRequestException(chipProblem(label, row.kind, target));
        chips.push(chip);
      }
      data.quickChips = chips as unknown as Prisma.InputJsonValue;
    }
    if (dto.sections !== undefined) {
      const seen = new Set<string>();
      const sections = dto.sections.map((section: HomepageSectionDto) => {
        if (seen.has(section.key)) throw new BadRequestException(`القسم «${section.key}» مكرر في الترتيب.`);
        seen.add(section.key);
        return this.cleanSection(section);
      });
      data.sections = sections as unknown as Prisma.InputJsonValue;
    }

    const after = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.homepageSettings.upsert({
        where: { id: HOMEPAGE_ID },
        create: {
          id: HOMEPAGE_ID,
          greetingAr: (data.greetingAr as string | null) ?? null,
          headlineAr: (data.headlineAr as string | null) ?? null,
          sublineAr: (data.sublineAr as string | null) ?? null,
          kickerAr: (data.kickerAr as string | null) ?? null,
          searchPlaceholderAr: (data.searchPlaceholderAr as string | null) ?? null,
          quickChips: (data.quickChips as Prisma.InputJsonValue) ?? Prisma.DbNull,
          sections: (data.sections as Prisma.InputJsonValue) ?? Prisma.DbNull,
          trustLineAr: (data.trustLineAr as string | null) ?? null,
          rankingNoteAr: (data.rankingNoteAr as string | null) ?? null,
          featuredSlotPriceEgp: (data.featuredSlotPriceEgp as number | null) ?? null,
          bannerPriceEgp: (data.bannerPriceEgp as number | null) ?? null,
          featuredSlotYearlyPriceEgp: (data.featuredSlotYearlyPriceEgp as number | null) ?? null,
          bannerYearlyPriceEgp: (data.bannerYearlyPriceEgp as number | null) ?? null,
          bookingFeeEgp: (data.bookingFeeEgp as number | null) ?? null,
          bookingFeeCapEgp: (data.bookingFeeCapEgp as number | null) ?? null,
          freeBookingUntilClinics: (data.freeBookingUntilClinics as number | null) ?? null,
          updatedBy: adminId,
        },
        update: data,
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'HOMEPAGE_UPDATED',
          entityType: 'HomepageSettings',
          entityId: HOMEPAGE_ID,
          reason: 'تعديل الصفحة الرئيسية من لوحة التحكم',
          metadata: {
            platformAdminId: adminId,
            from: before as unknown as Prisma.InputJsonValue,
            to: this.view(saved) as unknown as Prisma.InputJsonValue,
          },
        },
      });
      return saved;
    });
    // The home page renders this from a cached read, so the copy it holds is dropped with the write that changed it.
    invalidatePublicCache();
    return this.view(after);
  }

  /** One section as it will be stored: only the fields that belong to its key, so nothing stray rides along. */
  private cleanSection(section: HomepageSectionDto): HomepageSection {
    const fallback = DEFAULT_SECTIONS.find((s) => s.key === section.key)!;
    const out: HomepageSection = { ...fallback, key: section.key as SectionKey };
    if (section.enabled !== undefined) out.enabled = section.enabled;
    if (section.limit !== undefined) out.limit = section.limit;
    if (section.minCards !== undefined && section.key === 'openNow') out.minCards = section.minCards;
    if (section.minBookings !== undefined && section.key === 'stats') out.minBookings = section.minBookings;
    if (section.showBookings !== undefined && section.key === 'stats') out.showBookings = section.showBookings;
    if (section.laterHours !== undefined && section.key === 'openNow') out.laterHours = section.laterHours;
    if (section.horizonHours !== undefined && section.key === 'slots') out.horizonHours = section.horizonHours;
    if (section.kinds !== undefined && section.key === 'openNow') out.kinds = section.kinds;
    if (section.tiles !== undefined && section.key === 'stats') {
      out.tiles = readTiles(section.tiles as unknown as Prisma.JsonValue);
    }
    if (section.faqs !== undefined && section.key === 'faq') {
      // An empty list is how he asks for the approved questions back, so it is stored as nothing at all.
      const faqs = readFaqs(section.faqs as unknown as Prisma.JsonValue);
      if (faqs.length) out.faqs = faqs;
      else delete out.faqs;
    }
    if (section.steps !== undefined && section.key === 'steps') out.steps = section.steps.map((s) => s.trim()).filter(Boolean);
    if (section.key === 'challenge') {
      if (section.metric !== undefined && (CHALLENGE_METRICS as readonly string[]).includes(section.metric)) {
        out.metric = section.metric as ChallengeMetric;
      }
      if (section.target !== undefined) out.target = Math.max(0, Math.floor(section.target));
      if (section.minValue !== undefined) out.minValue = Math.max(0, Math.floor(section.minValue));
      if (section.unitAr !== undefined) out.unitAr = section.unitAr.trim() || undefined;
    }
    for (const field of ['titleAr', 'sublineAr', 'hintAr', 'buttonAr', 'href'] as const) {
      if (section[field] === undefined) continue;
      const value = (section[field] ?? '').trim();
      if (field === 'href' && value && !isSafeHref(value)) {
        throw new BadRequestException('رابط الزر لازم يبدأ بـ / أو https، أو يكون # لجزء من الصفحة.');
      }
      out[field] = value || undefined;
    }
    return out;
  }

  private view(row: {
    greetingAr?: string | null;
    headlineAr: string | null;
    sublineAr: string | null;
    kickerAr?: string | null;
    searchPlaceholderAr: string | null;
    quickChips: Prisma.JsonValue;
    sections: Prisma.JsonValue;
    trustLineAr: string | null;
    rankingNoteAr: string | null;
  }): HomepageSettingsView {
    // The same rule as read(): a null field was never saved and reads as the approved line, an empty string is a line he
    // cleared and stays empty. The answer he gets after a save is the one the page will read, or the panel would show a
    // line he had just deleted.
    const kept = (value: string | null | undefined, fallback: string) =>
      value === null || value === undefined ? fallback : value.trim();
    return {
      greetingAr: kept(row.greetingAr, DEFAULT_GREETING),
      headlineAr: kept(row.headlineAr, DEFAULT_HEADLINE),
      sublineAr: kept(row.sublineAr, DEFAULT_SUBLINE),
      kickerAr: kept(row.kickerAr, DEFAULT_KICKER),
      searchPlaceholderAr: kept(row.searchPlaceholderAr, DEFAULT_SEARCH_PLACEHOLDER),
      quickChips: readChips(row.quickChips),
      sections: readSections(row.sections),
      trustLineAr: kept(row.trustLineAr, DEFAULT_TRUST_LINE),
      rankingNoteAr: kept(row.rankingNoteAr, DEFAULT_RANKING_NOTE),
    };
  }

  /**
   * Everything the page needs, in one answer: the settings, the numbers counted now, the specialities that actually
   * hold places, the free appointments, the places open at this minute (or opening later today), and the offers running.
   */
  async page(now: Date = new Date()): Promise<HomepagePayload> {
    const settings = await this.read();
    const section = (key: SectionKey) => settings.sections.find((s) => s.key === key) ?? DEFAULT_SECTIONS.find((s) => s.key === key)!;
    const listings = await this.prisma.directoryListing.findMany({
      where: publicListingWhere(),
      select: {
        id: true,
        kind: true,
        nameAr: true,
        specialtyAr: true,
        villageNameAr: true,
        phone: true,
        hoursNote: true,
        hoursCheckedAt: true,
        hours: { select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true } },
      },
    });

    const villages = new Set(listings.map((l) => (l.villageNameAr ?? '').trim()).filter((v) => v && v !== TOWN));
    const minBookings = Math.max(0, section('stats').minBookings ?? 5);
    // Its own switch, off until he turns it on: while it is off the page does not read the booking count at all, so a
    // month of test bookings cannot reach a visitor.
    const showBookings = section('stats').showBookings === true;
    const monthStart = this.cairoMonthStart(now);
    const bookingsThisMonth = showBookings
      ? await this.prisma.booking.count({
          where: {
            createdAt: { gte: monthStart },
            status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
          },
        })
      : 0;

    const openNow = this.openNow(listings, section('openNow'), now);

    // One read of the free slots answers two questions: which clinics can take a booking today, and what times the
    // page may offer. It is the same table the booking page reads, so the times on the home page are real.
    const slotsSection = section('slots');
    const horizonHours = Math.min(Math.max(slotsSection.horizonHours ?? DEFAULT_HORIZON_HOURS, 1), MAX_HORIZON_HOURS);
    const free = await this.freeSlots(now, horizonHours);
    const bookableClinics = new Set(free.map((slot) => slot.branchId)).size;

    const values: Record<StatTileKey, number> = {
      places: listings.length,
      villages: villages.size,
      hours: openNow.publishedHours,
      bookable: bookableClinics,
    };
    const tiles: HomepageStatTile[] = (section('stats').tiles ?? DEFAULT_TILES)
      .filter((tile) => tile.enabled !== false && (STAT_TILE_KEYS as readonly string[]).includes(tile.key))
      .map((tile) => ({ key: tile.key, labelAr: (tile.labelAr ?? '').trim() || STAT_TILE_LABELS[tile.key], value: values[tile.key] ?? 0 }))
      .filter((tile) => tile.value > 0);

    const stats: HomepageStats = {
      places: listings.length,
      villages: villages.size,
      phones: listings.filter((l) => (l.phone ?? '').trim().length > 0).length,
      publishedHours: openNow.publishedHours,
      bookableClinics,
      bookingsThisMonth: showBookings && bookingsThisMonth >= minBookings ? bookingsThisMonth : null,
      minBookings,
      tiles,
    };

    // Every section the owner keeps, in his order, with how many places each one holds today. The whole list and not
    // only the busy part: a patient looking for «علاج طبيعي» has to find it even on a day when nobody practises it here
    // yet, and a section with nothing in it carries no number rather than a zero.
    const nodes = await this.taxonomy.nodes();
    const matcher = await this.taxonomy.matcher();
    const counts = new Map<string, number>();
    for (const listing of listings) {
      const group = matcher(listing.specialtyAr);
      if (group) counts.set(group.key, (counts.get(group.key) ?? 0) + 1);
    }
    const specialities = nodes.map((node) => ({
      key: node.key,
      nameAr: node.nameAr,
      count: counts.get(node.key) ?? 0,
      kind: node.kind,
      // The tile goes to the section's own page, which carries its own title, its villages and its own address in
      // Google, instead of to the directory filtered by a query string.
      href: `/specialty/${encodeURIComponent(node.nameAr.replace(/\s+/g, '-'))}`,
    }));

    // «المتميزين»: the places he marked, in the order he gave them. A paid one carries its label; a place he never
    // marked is not here at all, so nothing looks paid that is not.
    const featuredLimit = Math.max(0, section('featured').limit);
    const featuredRows =
      featuredLimit > 0
        ? await this.prisma.directoryListing.findMany({
            where: { isFeatured: true, ...publicListingWhere() },
            orderBy: [{ featuredRank: 'asc' }, { nameAr: 'asc' }],
            take: featuredLimit,
            select: { id: true, nameAr: true, kind: true, specialtyAr: true, villageNameAr: true, organizationId: true },
          })
        : [];
    const featured: FeaturedCard[] = featuredRows.map((row) => ({
      id: row.id,
      nameAr: row.nameAr,
      kind: row.kind,
      specialtyAr: row.specialtyAr,
      villageNameAr: row.villageNameAr,
      href: row.organizationId ? `/clinic/${row.organizationId}` : `/place/${row.id}`,
      labelAr: 'مميز',
    }));

    const slots = this.slotCards(free, slotsSection, horizonHours);
    const offers = await this.offers(section('offers').limit, now);
    const faqs = (section('faq').faqs ?? []).length ? section('faq').faqs! : DEFAULT_FAQS;
    // «تحدي الشهر»: the last thing counted, because it may reuse the directory count already in hand.
    const challenge = await this.challenge(section('challenge'), listings.length, now);

    const blocks = await this.homeBlocks.public();
    return { settings, stats, challenge, featured, blocks, specialities, openNow, slots, offers, faqs };
  }

  /**
   * «تحدي الشهر»: one goal, one figure the platform counted, and the bar between them.
   *
   * Every figure behind the bar is a count this service already keeps for another screen — confirmed bookings, page
   * views, places in the directory — so there is no counter here to be filled by hand and nothing to inflate. What is
   * his is the goal, the words and the switch: a goal nobody can reach is not a lie about the platform, but a bar drawn
   * over a figure too small to mean anything is, so the section stays off below the floor he set.
   */
  private async challenge(section: HomepageSection, listings: number, now: Date): Promise<HomepageChallenge | null> {
    if (!section.enabled) return null;
    const metric: ChallengeMetric = (CHALLENGE_METRICS as readonly string[]).includes(String(section.metric))
      ? (section.metric as ChallengeMetric)
      : 'BOOKINGS_MONTH';
    const shipped = CHALLENGE_METRIC_DEFAULTS[metric];
    const target = Math.max(0, Math.floor(section.target ?? shipped.target));
    const minValue = Math.max(0, Math.floor(section.minValue ?? shipped.minValue));
    const value = await this.challengeValue(metric, listings, now);
    const progress = challengeProgress(value, target, minValue);
    if (!progress) return null;
    return {
      metric,
      unitAr: (section.unitAr ?? '').trim() || CHALLENGE_METRIC_LABELS[metric],
      value,
      target,
      remaining: progress.remaining,
      percent: progress.percent,
      reached: progress.reached,
      titleAr: (section.titleAr ?? '').trim() || 'تحدي الشهر',
      sublineAr: (section.sublineAr ?? '').trim(),
      buttonAr: (section.buttonAr ?? '').trim() || null,
      href: (section.href ?? '').trim() || null,
    };
  }

  /** The figure behind «تحدي الشهر», counted from the table that already owns it rather than from a second counter. */
  private async challengeValue(metric: ChallengeMetric, listings: number, now: Date): Promise<number> {
    if (metric === 'PLACES') return listings;
    const monthStart = this.cairoMonthStart(now);
    if (metric === 'BOOKINGS_MONTH') {
      // Real bookings only: a public figure is a promise, and the test bookings this platform made while it was being
      // built are not visits anybody got. common/public-booking owns what "real" means, once.
      return this.prisma.booking.count({ where: publicConfirmedBookingsSince(monthStart) });
    }
    // The same counter the admin panel reads for its visits chart: one page view is one row, written by the public site.
    return this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: { gte: monthStart } } });
  }

  /**
   * Every free appointment in the horizon, from the table the booking page itself reads. A slot that is full is not
   * free, and a doctor the admin has not verified is not offered to a patient anywhere else, so not here either.
   */
  private async freeSlots(now: Date, horizonHours: number): Promise<FreeSlot[]> {
    const until = new Date(now.getTime() + horizonHours * 3_600_000);
    const rows = await this.prisma.availabilitySlot.findMany({
      // Whether a patient may book the offering behind a slot is decided by serviceIsBookable below, the same function
      // the booking endpoint calls: the home page cannot offer a time the booking page would refuse.
      where: {
        status: 'OPEN',
        startsAt: { gt: now, lte: until },
      },
      orderBy: { startsAt: 'asc' },
      take: 500,
      select: {
        id: true,
        startsAt: true,
        capacity: true,
        bookedCount: true,
        // Seats a hold is keeping for the person at the front of that day's waiting list are not free seats.
        _count: liveHoldCount(now),
        branchService: {
          select: {
            id: true,
            isActive: true,
            bookingMode: true,
            durationMinutes: true,
            price: true,
            currency: true,
            priceVerifiedAt: true,
            medicalService: { select: { nameAr: true, isActive: true } },
            doctor: { select: { verification: true } },
            branch: {
              select: {
                id: true,
                isActive: true,
                village: { select: { nameAr: true } },
                organization: { select: { name: true, type: true, verificationStatus: true } },
              },
            },
          },
        },
      },
    });
    const free: FreeSlot[] = [];
    for (const row of rows) {
      if (!slotHasRoom(row)) continue;
      const service = row.branchService;
      if (!serviceIsBookable(service)) continue;
      free.push({
        slotId: row.id,
        startsAt: row.startsAt,
        serviceId: service.id,
        bookingMode: service.bookingMode === 'DIRECT' ? 'DIRECT' : 'REQUEST',
        serviceName: service.medicalService.nameAr,
        durationMinutes: service.durationMinutes,
        price: priceForPatient(service),
        currency: service.currency,
        branchId: service.branch.id,
        organizationName: service.branch.organization.name,
        organizationType: service.branch.organization.type,
        villageNameAr: service.branch.village?.nameAr ?? '',
      });
    }
    return free;
  }

  /**
   * The free appointments grouped into one card per clinic, soonest first: a patient decides on a clinic, and the three
   * times under it are the same service so the card never mixes two prices. When nothing is free the section is absent
   * rather than empty.
   */
  private slotCards(free: FreeSlot[], section: HomepageSection, horizonHours: number): HomepageSlots {
    const limit = Math.min(Math.max(section.limit ?? 3, 0), 6);
    if (!section.enabled || limit === 0 || !free.length) return { mode: 'NONE', horizonHours, today: false, items: [] };

    const byBranch = new Map<string, FreeSlot[]>();
    for (const slot of free) {
      const list = byBranch.get(slot.branchId) ?? [];
      list.push(slot);
      byBranch.set(slot.branchId, list);
    }
    const items: SlotCard[] = [...byBranch.values()]
      .map((list) => {
        // The card leads with its soonest appointment, and the other two are that same service, so one price and one
        // booking mode describe every time on it.
        const first = list[0];
        const times = list
          .filter((slot) => slot.serviceId === first.serviceId)
          .slice(0, 3)
          .map((slot) => ({ slotId: slot.slotId, serviceId: slot.serviceId, startsAt: slot.startsAt.toISOString() }));
        return {
          branchId: first.branchId,
          nameAr: first.organizationName,
          kind: first.organizationType,
          villageNameAr: first.villageNameAr,
          serviceName: first.serviceName,
          durationMinutes: first.durationMinutes,
          price: first.price,
          currency: first.currency,
          bookingMode: first.bookingMode,
          times,
          href: `/clinic/${first.branchId}`,
        };
      })
      .sort((a, b) => String(a.times[0]?.startsAt).localeCompare(String(b.times[0]?.startsAt)))
      .slice(0, limit);
    const todayKey = cairoDate(new Date());
    const today = items.some((item) => item.times[0] && cairoDate(new Date(item.times[0].startsAt)) === todayKey);
    return { mode: items.length ? 'OPEN' : 'NONE', horizonHours, today, items };
  }

  /**
   * The places open at this minute, from the hours they published. When none is open, the same section lists the ones
   * opening later today; when neither holds, it says so and the page leaves it out rather than showing an empty shell.
   */
  private openNow(
    listings: Array<{
      id: string;
      kind: string;
      nameAr: string;
      specialtyAr: string;
      villageNameAr: string;
      phone: string | null;
      hoursNote: string | null;
      hoursCheckedAt: Date | null;
      hours: Array<{ weekday: number; isClosed: boolean; opensAt: string | null; closesAt: string | null; endsNextDay: boolean }>;
    }>,
    section: HomepageSection,
    now: Date,
  ): HomepagePayload['openNow'] {
    const kinds = section.kinds?.length ? section.kinds : DEFAULT_SECTIONS.find((s) => s.key === 'openNow')!.kinds!;
    const limit = Math.max(0, section.limit);
    const laterHours = Math.max(0, section.laterHours ?? 6);
    const prepared = listings
      .filter((l) => kinds.includes(l.kind))
      .map((l) => {
        const days = toPublicHours(l.hours, l.hoursNote, l.hoursCheckedAt)?.days ?? null;
        return { listing: l, days, state: openStateNow(days, now) };
      });
    const publishedHours = prepared.filter((p) => p.days).length;

    const open = prepared
      .filter((p): p is typeof p & { days: DayHours[] } => !!p.days && p.state === 'OPEN')
      .map((p) => ({ p, window: openWindow(p.days, now) }))
      .filter((x): x is { p: (typeof prepared)[number] & { days: DayHours[] }; window: { closesAt: string } } => !!x.window)
      .sort((a, b) => toMinutes(a.window.closesAt) - toMinutes(b.window.closesAt))
      .slice(0, limit)
      .map(({ p, window }) => ({
        id: p.listing.id,
        nameAr: p.listing.nameAr,
        specialtyAr: p.listing.specialtyAr,
        villageNameAr: p.listing.villageNameAr,
        kind: p.listing.kind,
        phone: (p.listing.phone ?? '').trim() || null,
        clock: clockAr(window.closesAt),
      }));

    if (open.length >= Math.max(1, section.minCards ?? 1)) return { mode: 'OPEN', publishedHours, items: open };

    const later = prepared
      .filter((p): p is typeof p & { days: DayHours[] } => !!p.days && p.state === 'CLOSED')
      .map((p) => ({ p, opensAt: opensLater(p.days, now, laterHours) }))
      .filter((x): x is { p: (typeof prepared)[number] & { days: DayHours[] }; opensAt: string } => !!x.opensAt)
      .sort((a, b) => toMinutes(a.opensAt) - toMinutes(b.opensAt))
      .slice(0, limit)
      .map(({ p, opensAt }) => ({
        id: p.listing.id,
        nameAr: p.listing.nameAr,
        specialtyAr: p.listing.specialtyAr,
        villageNameAr: p.listing.villageNameAr,
        kind: p.listing.kind,
        phone: (p.listing.phone ?? '').trim() || null,
        clock: clockAr(opensAt),
      }));

    if (later.length >= Math.max(1, section.minCards ?? 1)) return { mode: 'LATER', publishedHours, items: later };
    return { mode: 'NONE', publishedHours, items: [] };
  }

  /**
   * The offers running today. An offer with no end date is not one of them: a promotion without a deadline is a
   * standing claim, and the page only carries dated ones. A price is shown only when both prices are there.
   */
  private async offers(limit: number, now: Date): Promise<OfferCard[]> {
    if (limit <= 0) return [];
    const today = new Date(`${cairoDate(now)}T00:00:00.000Z`);
    const rows = await this.prisma.facilityOffer.findMany({
      where: {
        isVisible: true,
        endsOn: { gte: today },
        OR: [{ startsOn: null }, { startsOn: { lte: today } }],
      },
      orderBy: [{ endsOn: 'asc' }, { createdAt: 'desc' }],
      take: limit,
      select: {
        id: true,
        titleAr: true,
        details: true,
        priceBefore: true,
        priceAfter: true,
        endsOn: true,
        branch: {
          select: { id: true, name: true, village: { select: { nameAr: true } }, organization: { select: { name: true, type: true } } },
        },
      },
    });
    return rows.map((row) => {
      const before = row.priceBefore === null ? null : Number(row.priceBefore);
      const after = row.priceAfter === null ? null : Number(row.priceAfter);
      const both = before !== null && after !== null;
      return {
        id: row.id,
        titleAr: row.titleAr,
        details: row.details ?? null,
        placeName: row.branch.organization.name || row.branch.name,
        kind: row.branch.organization.type,
        villageNameAr: row.branch.village?.nameAr ?? '',
        priceBefore: both ? before : null,
        priceAfter: both ? after : null,
        endsOn: (row.endsOn ?? today).toISOString().slice(0, 10),
        href: `/clinic/${row.branch.id}`,
      };
    });
  }

  /** The instant Cairo's own month started, worked out from the day it is there rather than from the server's clock. */
  private cairoMonthStart(now: Date): Date {
    const dayStart = cairoDayStart(now);
    const day = Number(cairoDate(now).slice(8, 10));
    return new Date(dayStart.getTime() - (Math.max(1, day) - 1) * 86_400_000);
  }
}
