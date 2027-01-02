import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { decodeImagePayload, hasImageSignature, IMAGE_MIME, MAX_IMAGE_BYTES } from '../common/image-payload';
import {
  FacilityItemCreateDto,
  FacilityItemUpdateDto,
  FacilityOfferCreateDto,
  FacilityOfferUpdateDto,
  FacilityPhotoUploadDto,
} from './facility.dto';
import { cairoDayKey } from '@motobas/contracts';
import { publishedHoursFromRules } from './published-hours';

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];
/** Who changed something: a signed-in facility user, or the platform admin. Both end up in the audit log. */
type Actor = { kind: 'USER'; userId: string } | { kind: 'ADMIN'; adminId: string };

/** One photo is capped well under the request body limit, so an upload can never be a way to fill the database. */
const MAX_PHOTO_BYTES = MAX_IMAGE_BYTES;
const MAX_PHOTOS = 8;
const PHOTO_MIME = IMAGE_MIME;
const MAX_ITEMS = 200;
const MAX_OFFERS = 20;

/** How a facility's public page is shaped: what its catalogue actually means for that kind of place. */
export type FacilityShape = 'SERVICES' | 'TESTS' | 'PRODUCTS' | 'DEPARTMENTS';

export function facilityShapeFor(type: string): FacilityShape {
  switch (type) {
    case 'LABORATORY':
    case 'RADIOLOGY':
      return 'TESTS';
    case 'PHARMACY':
    case 'OPTICS':
    case 'MEDICAL_SUPPLIES':
      return 'PRODUCTS';
    case 'HOSPITAL':
    case 'MEDICAL_COMPLEX':
      return 'DEPARTMENTS';
    default:
      return 'SERVICES';
  }
}

/** The first bytes of the three formats we accept; anything else is refused instead of stored. */
export { hasImageSignature };

/** Today's date in Cairo as YYYY-MM-DD: the offers on a page follow the clinic's own day, not the server's. */
/**
 * The facility's own page content: the catalogue of items, the offers, and the photos it uploaded.
 * Everything here belongs to one branch; the caller (staff controller or admin controller) has already decided
 * that this branch is the caller's to change.
 */
@Injectable()
export class FacilityPageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** «العروض والمنتجات على صفحة المكان» بقت ليها مفتاح: مقفولة = مش بتظهر ومش بتتقبل جديدة، والمحفوظ بيفضل مكانه. */
  private async assertOffersOpen() {
    if (!(await this.features.isOn('PLACE_OFFERS'))) throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
  }

  private async assertBranch(branchId: string, organizationId?: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, ...(organizationId ? { organizationId } : {}) },
      select: { id: true, name: true, organizationId: true },
    });
    if (!branch) throw new NotFoundException({ code: 'FACILITY_BRANCH_NOT_FOUND', message: 'Branch not found' });
    return branch;
  }

  private audit(
    tx: Tx,
    actor: Actor,
    action: string,
    entityType: string,
    entityId: string,
    reason?: string,
    metadata?: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        ...(actor.kind === 'USER' ? { actorUserId: actor.userId, actorType: AuditActorType.USER } : { actorType: AuditActorType.ADMIN }),
        action,
        entityType,
        entityId,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { ...(actor.kind === 'ADMIN' ? { platformAdminId: actor.adminId } : {}), ...metadata },
      },
    });
  }

  private cleanText(value: string | null | undefined, max: number): string | null {
    const text = (value ?? '').trim().replace(/\s+/g, ' ');
    return text ? text.slice(0, max) : null;
  }

  private offerDate(value: string | null | undefined): Date | null {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw new BadRequestException({ code: 'FACILITY_INVALID_DATE', message: 'Invalid date' });
    return date;
  }

  private offerDates(startsOn?: string | null, endsOn?: string | null) {
    const start = this.offerDate(startsOn);
    const end = this.offerDate(endsOn);
    if (start && end && end < start)
      throw new BadRequestException({ code: 'FACILITY_OFFER_END_BEFORE_START', message: 'An offer cannot end before it starts' });
    return { start, end };
  }

  // ---------- Catalogue ----------

  async listItems(branchId: string) {
    const rows = await this.prisma.facilityItem.findMany({
      where: { branchId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        nameAr: true,
        description: true,
        categoryAr: true,
        price: true,
        currency: true,
        isAvailable: true,
        isVisible: true,
        position: true,
        sampleType: true,
        turnaroundHours: true,
      },
    });
    return rows.map((r) => ({ ...r, price: r.price === null ? null : Number(r.price) }));
  }

  async createItem(branchId: string, dto: FacilityItemCreateDto, actor: Actor) {
    await this.assertBranch(branchId);
    const count = await this.prisma.facilityItem.count({ where: { branchId } });
    if (count >= MAX_ITEMS)
      throw new BadRequestException({
        code: 'FACILITY_ITEMS_LIMIT',
        message: `A facility can keep up to ${MAX_ITEMS} items`,
        max: MAX_ITEMS,
      });
    const last = await this.prisma.facilityItem.findFirst({
      where: { branchId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.facilityItem.create({
        data: {
          branchId,
          nameAr: this.cleanText(dto.nameAr, 180)!,
          description: this.cleanText(dto.description, 600),
          categoryAr: this.cleanText(dto.categoryAr, 60),
          price: dto.price === undefined || dto.price === null ? null : new Prisma.Decimal(dto.price),
          isAvailable: dto.isAvailable ?? true,
          isVisible: dto.isVisible ?? true,
          sampleType: dto.sampleType ?? null,
          turnaroundHours: dto.turnaroundHours ?? null,
          position: (last?.position ?? -1) + 1,
        },
        select: { id: true },
      });
      await this.audit(tx, actor, 'FACILITY_ITEM_CREATED', 'FacilityItem', item.id, undefined, { branchId });
      return { id: item.id };
    });
  }

  async updateItem(branchId: string, itemId: string, dto: FacilityItemUpdateDto, actor: Actor) {
    const current = await this.prisma.facilityItem.findFirst({ where: { id: itemId, branchId }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'FACILITY_ITEM_NOT_FOUND', message: 'Item not found in this branch' });
    const data: Prisma.FacilityItemUpdateInput = {};
    if (dto.nameAr !== undefined) data.nameAr = this.cleanText(dto.nameAr, 180)!;
    if (dto.description !== undefined) data.description = this.cleanText(dto.description, 600);
    if (dto.categoryAr !== undefined) data.categoryAr = this.cleanText(dto.categoryAr, 60);
    if (dto.price !== undefined) data.price = dto.price === null ? null : new Prisma.Decimal(dto.price);
    if (dto.isAvailable !== undefined) data.isAvailable = dto.isAvailable;
    if (dto.isVisible !== undefined) data.isVisible = dto.isVisible;
    if (dto.position !== undefined) data.position = dto.position;
    if (dto.sampleType !== undefined) data.sampleType = dto.sampleType;
    if (dto.turnaroundHours !== undefined) data.turnaroundHours = dto.turnaroundHours;
    return this.prisma.$transaction(async (tx) => {
      await tx.facilityItem.update({ where: { id: itemId }, data });
      await this.audit(tx, actor, 'FACILITY_ITEM_UPDATED', 'FacilityItem', itemId, undefined, { branchId, fields: Object.keys(dto) });
      return { id: itemId, updated: true };
    });
  }

  async deleteItem(branchId: string, itemId: string, actor: Actor, reason?: string) {
    const current = await this.prisma.facilityItem.findFirst({ where: { id: itemId, branchId }, select: { id: true, nameAr: true } });
    if (!current) throw new NotFoundException({ code: 'FACILITY_ITEM_NOT_FOUND', message: 'Item not found in this branch' });
    return this.prisma.$transaction(async (tx) => {
      await tx.facilityItem.delete({ where: { id: itemId } });
      await this.audit(tx, actor, 'FACILITY_ITEM_DELETED', 'FacilityItem', itemId, reason, { branchId, name: current.nameAr });
      return { id: itemId, deleted: true };
    });
  }

  /**
   * The catalogue's order, as one write.
   *
   * The panel drags a row and sends the whole list back in its new order, so a stale screen cannot half-apply: the ids
   * have to be exactly this branch's items, once each, or nothing moves. Positions are rewritten from zero in one
   * transaction, which is the same numbering `createItem` appends to.
   */
  async reorderItems(branchId: string, ids: string[], actor: Actor) {
    await this.assertBranch(branchId);
    const rows = await this.prisma.facilityItem.findMany({ where: { branchId }, select: { id: true } });
    if (rows.length === 0)
      throw new BadRequestException({ code: 'FACILITY_HAS_NO_ITEMS', message: 'This branch has no items to order yet' });
    const known = new Set(rows.map((row) => row.id));
    const wanted = [...new Set(ids)];
    if (wanted.length !== ids.length || wanted.length !== rows.length || wanted.some((id) => !known.has(id)))
      throw new ConflictException({
        code: 'FACILITY_ITEM_ORDER_STALE',
        message: 'ترتيب البنود اتغير من مكان تاني. حدّث الصفحة وجرّب تاني.',
        stored: rows.length,
        sent: ids.length,
      });
    const first = wanted[0] as string;
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of wanted.entries()) {
        await tx.facilityItem.update({ where: { id }, data: { position: index } });
      }
      await this.audit(tx, actor, 'FACILITY_ITEMS_REORDERED', 'FacilityItem', first, undefined, { branchId, count: wanted.length });
      return { reordered: wanted.length };
    });
  }

  // ---------- Offers ----------

  async listOffers(branchId: string) {
    if (!(await this.features.isOn('PLACE_OFFERS'))) return [];
    const rows = await this.prisma.facilityOffer.findMany({
      where: { branchId },
      orderBy: [{ createdAt: 'desc' }],
      select: { id: true, titleAr: true, details: true, startsOn: true, endsOn: true, isVisible: true },
    });
    return rows.map((r) => ({
      id: r.id,
      titleAr: r.titleAr,
      details: r.details,
      isVisible: r.isVisible,
      startsOn: r.startsOn === null ? null : r.startsOn.toISOString().slice(0, 10),
      endsOn: r.endsOn === null ? null : r.endsOn.toISOString().slice(0, 10),
    }));
  }

  async createOffer(branchId: string, dto: FacilityOfferCreateDto, actor: Actor) {
    await this.assertOffersOpen();
    await this.assertBranch(branchId);
    const count = await this.prisma.facilityOffer.count({ where: { branchId } });
    if (count >= MAX_OFFERS)
      throw new BadRequestException({
        code: 'FACILITY_OFFERS_LIMIT',
        message: `A facility can keep up to ${MAX_OFFERS} offers`,
        max: MAX_OFFERS,
      });
    const { start, end } = this.offerDates(dto.startsOn, dto.endsOn);
    return this.prisma.$transaction(async (tx) => {
      const offer = await tx.facilityOffer.create({
        data: {
          branchId,
          titleAr: this.cleanText(dto.titleAr, 160)!,
          details: this.cleanText(dto.details, 400),
          startsOn: start,
          endsOn: end,
          isVisible: dto.isVisible ?? true,
        },
        select: { id: true },
      });
      await this.audit(tx, actor, 'FACILITY_OFFER_CREATED', 'FacilityOffer', offer.id, undefined, { branchId });
      return { id: offer.id };
    });
  }

  async updateOffer(branchId: string, offerId: string, dto: FacilityOfferUpdateDto, actor: Actor) {
    await this.assertOffersOpen();
    const current = await this.prisma.facilityOffer.findFirst({ where: { id: offerId, branchId }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'FACILITY_OFFER_NOT_FOUND', message: 'Offer not found in this branch' });
    const data: Prisma.FacilityOfferUpdateInput = {};
    if (dto.titleAr !== undefined) data.titleAr = this.cleanText(dto.titleAr, 160)!;
    if (dto.details !== undefined) data.details = this.cleanText(dto.details, 400);
    if (dto.startsOn !== undefined || dto.endsOn !== undefined) {
      const { start, end } = this.offerDates(dto.startsOn, dto.endsOn);
      if (dto.startsOn !== undefined) data.startsOn = start;
      if (dto.endsOn !== undefined) data.endsOn = end;
    }
    if (dto.isVisible !== undefined) data.isVisible = dto.isVisible;
    return this.prisma.$transaction(async (tx) => {
      await tx.facilityOffer.update({ where: { id: offerId }, data });
      await this.audit(tx, actor, 'FACILITY_OFFER_UPDATED', 'FacilityOffer', offerId, undefined, { branchId, fields: Object.keys(dto) });
      return { id: offerId, updated: true };
    });
  }

  async deleteOffer(branchId: string, offerId: string, actor: Actor, reason?: string) {
    await this.assertOffersOpen();
    const current = await this.prisma.facilityOffer.findFirst({ where: { id: offerId, branchId }, select: { id: true, titleAr: true } });
    if (!current) throw new NotFoundException({ code: 'FACILITY_OFFER_NOT_FOUND', message: 'Offer not found in this branch' });
    return this.prisma.$transaction(async (tx) => {
      await tx.facilityOffer.delete({ where: { id: offerId } });
      await this.audit(tx, actor, 'FACILITY_OFFER_DELETED', 'FacilityOffer', offerId, reason, { branchId, title: current.titleAr });
      return { id: offerId, deleted: true };
    });
  }

  // ---------- Photos ----------

  /** The address a page uses for one uploaded photo. Relative to the API, so the web app prefixes its own base. */
  photoPath(branchId: string, photoId: string, variant: 'full' | 'thumb' = 'full') {
    return `/directory/branches/${branchId}/photos/${photoId}${variant === 'thumb' ? '?size=thumb' : ''}`;
  }

  async listPhotos(branchId: string) {
    const rows = await this.prisma.branchPhoto.findMany({
      where: { branchId },
      orderBy: [{ isCover: 'desc' }, { position: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        position: true,
        width: true,
        height: true,
        byteSize: true,
        createdAt: true,
        isCover: true,
        thumbByteSize: true,
        thumbWidth: true,
        thumbHeight: true,
      },
    });
    return rows.map(({ thumbByteSize, ...r }) => ({
      ...r,
      // The small copy exists only for photos uploaded since the cards were added; older ones keep the one address.
      thumbUrl: thumbByteSize ? this.photoPath(branchId, r.id, 'thumb') : null,
      url: this.photoPath(branchId, r.id),
    }));
  }

  async addPhoto(branchId: string, dto: FacilityPhotoUploadDto, actor: Actor) {
    await this.assertBranch(branchId);
    if (!PHOTO_MIME.has(dto.mimeType))
      throw new BadRequestException({ code: 'FACILITY_PHOTO_TYPE', message: 'Only JPEG, PNG or WebP photos are accepted' });
    const count = await this.prisma.branchPhoto.count({ where: { branchId } });
    if (count >= MAX_PHOTOS)
      throw new BadRequestException({
        code: 'FACILITY_PHOTOS_LIMIT',
        message: `A facility can keep up to ${MAX_PHOTOS} photos`,
        max: MAX_PHOTOS,
      });
    // Base64 carries 4 bytes for every 3 it encodes; check the decoded size before touching the database.
    const bytes = Math.floor((dto.data.length * 3) / 4);
    if (bytes > MAX_PHOTO_BYTES)
      throw new BadRequestException({ code: 'FACILITY_PHOTO_TOO_LARGE', message: 'The photo is too large; it must be under 1.4 MB' });
    let buffer: Buffer;
    try {
      buffer = Buffer.from(dto.data, 'base64');
    } catch {
      throw new BadRequestException({ code: 'FACILITY_PHOTO_BASE64', message: 'The photo data is not valid base64' });
    }
    if (buffer.length < 100) throw new BadRequestException({ code: 'FACILITY_PHOTO_EMPTY', message: 'The photo data is empty' });
    if (buffer.length > MAX_PHOTO_BYTES)
      throw new BadRequestException({ code: 'FACILITY_PHOTO_TOO_LARGE', message: 'The photo is too large; it must be under 1.4 MB' });
    // The bytes must really be the image the browser said they were, so a page can never serve something else.
    if (!hasImageSignature(buffer, dto.mimeType))
      throw new BadRequestException({ code: 'FACILITY_PHOTO_MISMATCH', message: 'The photo data does not match its type' });
    // The small copy is optional and only ever a convenience: a photo without one still uploads and still shows.
    const thumb = dto.thumb ? decodeImagePayload(dto.thumb, { label: 'The small photo' }) : null;
    const last = await this.prisma.branchPhoto.findFirst({
      where: { branchId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    // The first photo a facility uploads becomes its cover, so a card has something to show without extra steps.
    const hasCover = await this.prisma.branchPhoto.count({ where: { branchId, isCover: true } });
    return this.prisma.$transaction(async (tx) => {
      const photo = await tx.branchPhoto.create({
        data: {
          branchId,
          mimeType: dto.mimeType,
          byteSize: buffer.length,
          data: new Uint8Array(buffer),
          width: dto.width ?? null,
          height: dto.height ?? null,
          isCover: hasCover === 0,
          thumbMimeType: thumb?.mimeType ?? null,
          thumbByteSize: thumb?.buffer.length ?? null,
          thumbWidth: thumb?.width ?? null,
          thumbHeight: thumb?.height ?? null,
          thumbData: thumb ? new Uint8Array(thumb.buffer) : null,
          position: dto.position ?? (last?.position ?? -1) + 1,
        },
        select: { id: true, isCover: true, thumbByteSize: true },
      });
      await this.audit(tx, actor, 'BRANCH_PHOTO_ADDED', 'BranchPhoto', photo.id, undefined, { branchId, byteSize: buffer.length });
      return {
        id: photo.id,
        url: this.photoPath(branchId, photo.id),
        byteSize: buffer.length,
        isCover: photo.isCover,
        thumbUrl: photo.thumbByteSize ? this.photoPath(branchId, photo.id, 'thumb') : null,
      };
    });
  }

  /**
   * The photo the search card shows for this facility. One per branch: setting a new one clears the old one in the same
   * transaction, so a branch can never have two covers and a card can never pick one at random.
   */
  async setCover(branchId: string, photoId: string, actor: Actor) {
    const photo = await this.prisma.branchPhoto.findFirst({ where: { id: photoId, branchId }, select: { id: true } });
    if (!photo) throw new NotFoundException({ code: 'FACILITY_PHOTO_NOT_FOUND', message: 'Photo not found in this branch' });
    return this.prisma.$transaction(async (tx) => {
      await tx.branchPhoto.updateMany({ where: { branchId, isCover: true }, data: { isCover: false } });
      await tx.branchPhoto.update({ where: { id: photoId }, data: { isCover: true } });
      await this.audit(tx, actor, 'BRANCH_PHOTO_COVER_SET', 'BranchPhoto', photoId, undefined, { branchId });
      return { id: photoId, isCover: true };
    });
  }

  async deletePhoto(branchId: string, photoId: string, actor: Actor, reason?: string) {
    const current = await this.prisma.branchPhoto.findFirst({ where: { id: photoId, branchId }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'FACILITY_PHOTO_NOT_FOUND', message: 'Photo not found in this branch' });
    return this.prisma.$transaction(async (tx) => {
      await tx.branchPhoto.delete({ where: { id: photoId } });
      await this.audit(tx, actor, 'BRANCH_PHOTO_DELETED', 'BranchPhoto', photoId, reason, { branchId });
      return { id: photoId, deleted: true };
    });
  }

  /** Public read of one photo. The id is a UUID nobody can guess, and it is only ever rendered as an image. */
  async readPhoto(branchId: string, photoId: string, variant: 'full' | 'thumb' = 'full') {
    const photo = await this.prisma.branchPhoto.findFirst({
      where: { id: photoId, branchId },
      select: { mimeType: true, data: true, byteSize: true, thumbMimeType: true, thumbData: true, thumbByteSize: true },
    });
    if (!photo) throw new NotFoundException({ code: 'FACILITY_PHOTO_NOT_FOUND', message: 'Photo not found' });
    // An older photo has no small copy, and a page that asked for one gets the real picture rather than a 404.
    if (variant === 'thumb' && photo.thumbData && photo.thumbMimeType) {
      return { mimeType: photo.thumbMimeType, data: Buffer.from(photo.thumbData), byteSize: photo.thumbByteSize ?? photo.thumbData.length };
    }
    return { mimeType: photo.mimeType, data: Buffer.from(photo.data), byteSize: photo.byteSize };
  }

  // ---------- The public page ----------

  /**
   * What the public page shows of the facility's own content: its catalogue, the offers running today, its uploaded
   * photos and the opening hours its published schedule rules add up to. Nothing here is invented; a facility that
   * published nothing gets empty lists and the page says so in its own words.
   */
  /**
   * What Google reads on a facility's page, and which of those the facility has not filled in yet. The
   * facility screen shows this as a checklist, so a place knows exactly what to add to be findable.
   */
  async seoReadiness(branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        addressLine: true,
        phone: true,
        latitude: true,
        longitude: true,
        organization: { select: { description: true } },
        hours: { select: { weekday: true } },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'FACILITY_BRANCH_NOT_FOUND', message: 'Branch not found' });
    const [pricedServices, pricedItems] = await Promise.all([
      this.prisma.branchService.count({ where: { branchId, isActive: true, price: { not: null }, priceVerifiedAt: { not: null } } }),
      this.prisma.facilityItem.count({ where: { branchId, price: { not: null } } }),
    ]);
    const fields = [
      {
        key: 'about',
        label: 'تعريف بالمكان',
        hint: 'جملتين عن المكان. بتظهر تحت اسم المكان في نتايج جوجل.',
        done: (branch.organization.description ?? '').trim().length >= 40,
      },
      {
        key: 'address',
        label: 'العنوان',
        hint: 'الشارع والقرية. جوجل بيستخدمه عشان المكان يظهر في البحث عن المنطقة.',
        done: branch.addressLine.trim().length >= 5,
      },
      { key: 'phone', label: 'تليفون', hint: 'الرقم اللي المرضى بيكلموه. جوجل بيعرضه مع نتيجة البحث.', done: !!branch.phone },
      {
        key: 'location',
        label: 'الموقع على الخريطة',
        hint: 'الإحداثيات من لينك جوجل ماب. بيها المكان بيظهر على خرائط البحث.',
        done: branch.latitude !== null && branch.longitude !== null,
      },
      {
        key: 'hours',
        label: 'مواعيد العمل',
        hint: 'أيام وساعات العمل. جوجل بيعرض «مفتوح دلوقتي» من المواعيد دي.',
        done: branch.hours.length > 0,
      },
      {
        key: 'prices',
        label: 'خدمات أو منتجات بأسعارها',
        hint: 'كل خدمة أو منتج بسعره. الأسعار دي اللي بتظهر في نتيجة البحث.',
        done: pricedServices + pricedItems > 0,
      },
    ];
    return {
      fields,
      done: fields.filter((f) => f.done).length,
      total: fields.length,
      ready: fields.every((f) => f.done),
      // The current values, so the facility's own screen can show what it already filled in and let it fix it in place.
      values: {
        about: branch.organization.description ?? '',
        address: branch.addressLine,
        phone: branch.phone ?? '',
        latitude: branch.latitude === null ? null : Number(branch.latitude),
        longitude: branch.longitude === null ? null : Number(branch.longitude),
      },
    };
  }

  async publicPage(branchId: string, organizationType: string, now: Date = new Date()) {
    const today = cairoDayKey(now);
    const [items, offers, photos] = await Promise.all([
      this.prisma.facilityItem.findMany({
        where: { branchId, isVisible: true },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          nameAr: true,
          description: true,
          categoryAr: true,
          price: true,
          currency: true,
          isAvailable: true,
          sampleType: true,
          turnaroundHours: true,
        },
      }),
      this.prisma.facilityOffer.findMany({
        where: { branchId, isVisible: true },
        orderBy: [{ createdAt: 'desc' }],
        select: { id: true, titleAr: true, details: true, startsOn: true, endsOn: true },
      }),
      this.prisma.branchPhoto.findMany({
        where: { branchId },
        orderBy: [{ isCover: 'desc' }, { position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, isCover: true, thumbByteSize: true },
      }),
    ]);
    const todayYmd = today;
    const publishedHours = await this.publishedHours(branchId, now);
    return {
      shape: facilityShapeFor(organizationType),
      photos: photos.map((p) => ({
        id: p.id,
        url: this.photoPath(branchId, p.id),
        thumbUrl: p.thumbByteSize ? this.photoPath(branchId, p.id, 'thumb') : null,
        isCover: p.isCover,
      })),
      items: items.map((i) => ({ ...i, price: i.price === null ? null : Number(i.price) })),
      offers: offers
        .filter((o) => this.offerIsRunning(o, todayYmd))
        .map((o) => ({
          id: o.id,
          titleAr: o.titleAr,
          details: o.details,
          startsOn: o.startsOn === null ? null : o.startsOn.toISOString().slice(0, 10),
          endsOn: o.endsOn === null ? null : o.endsOn.toISOString().slice(0, 10),
        })),
      publishedHours,
      hasPublishedSchedule: publishedHours.length > 0,
    };
  }

  /**
   * The hours a patient can actually book, added up from the published schedule rules rather than from the free-text
   * hours. Overlapping service windows are combined, but a real break between windows stays visible instead of being
   * displayed as if the facility stayed open through it.
   *
   * This is the one source of a place's hours. The facility's own page and the directory place page both read it, so
   * the two can never show a different closing time for the same place.
   */
  async publishedHours(branchId: string, now: Date = new Date()): Promise<Array<{ weekday: number; opensAt: string; closesAt: string }>> {
    const todayYmd = cairoDayKey(now);
    const rules = await this.prisma.scheduleRule.findMany({
      where: { isActive: true, branchService: { branchId, isActive: true, medicalService: { isActive: true } } },
      select: { weekday: true, startTime: true, endTime: true, effectiveTo: true },
    });
    return publishedHoursFromRules(
      rules
        .filter((rule) => rule.effectiveTo === null || rule.effectiveTo.toISOString().slice(0, 10) >= todayYmd)
        .map(({ weekday, startTime, endTime }) => ({ weekday, startTime, endTime })),
    );
  }

  /** An offer with no dates runs until it is hidden; one with dates runs inside them, in the facility's own day. */
  private offerIsRunning(offer: { startsOn: Date | null; endsOn: Date | null }, today: string) {
    const start = offer.startsOn === null ? null : offer.startsOn.toISOString().slice(0, 10);
    const end = offer.endsOn === null ? null : offer.endsOn.toISOString().slice(0, 10);
    if (start && start > today) return false;
    if (end && end < today) return false;
    return true;
  }
}
