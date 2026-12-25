import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { decodeImagePayload, ImagePayload } from '../common/image-payload';
import { AdCreateDto, AdImageDto, AdUpdateDto } from './ads.dto';
import { FeaturesService } from './features.service';
import { cairoDayKey } from '@motobas/contracts';

/**
 * The spaces the platform can carry an ad in. HOME_CHIPS_BANNER is the block under the quick words at the top of the
 * home page, added when the owner asked to put a ready-made banner there; HOME_BANNER is the same kind of banner inside
 * the page's own section order, which is where it was before.
 */
export type AdPlacement = 'SEARCH_TOP' | 'HOME_BANNER' | 'HOME_CHIPS_BANNER';

/** Today in Cairo as YYYY-MM-DD: an ad's dates follow the town's day, not the server's. */
/** A date-only column read at UTC midnight, the same way the offers read theirs. */
function dayValue(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

/** One space holds one ad at a time; the rest wait, so a slot can never become a wall of banners. */
const MAX_PER_PLACEMENT = 6;

@Injectable()
export class AdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** The address a page uses for one ad image. The version keeps a replaced picture from being served from a cache. */
  imagePath(id: string, version: number, variant: 'full' | 'small' = 'full') {
    return `/public/ads/${id}/image?v=${version}${variant === 'small' ? '&size=small' : ''}`;
  }

  private store(payload: ImagePayload, label: string) {
    return decodeImagePayload(payload, { label });
  }

  private shape(row: {
    id: string;
    placement: string;
    titleAr: string;
    linkUrl: string;
    imageWidth: number;
    imageHeight: number;
    smallWidth: number | null;
    smallHeight: number | null;
    smallData: Uint8Array | null;
    startsOn: Date | null;
    endsOn: Date | null;
    isActive: boolean;
    position: number;
    updatedAt: Date;
    createdAt: Date;
    imageByteSize: number;
  }) {
    const version = row.updatedAt.getTime();
    return {
      id: row.id,
      placement: row.placement,
      titleAr: row.titleAr,
      linkUrl: row.linkUrl,
      imageUrl: this.imagePath(row.id, version),
      width: row.imageWidth,
      height: row.imageHeight,
      smallUrl: row.smallData ? this.imagePath(row.id, version, 'small') : null,
      smallWidth: row.smallWidth,
      smallHeight: row.smallHeight,
      startsOn: row.startsOn ? row.startsOn.toISOString().slice(0, 10) : null,
      endsOn: row.endsOn ? row.endsOn.toISOString().slice(0, 10) : null,
      isActive: row.isActive,
      position: row.position,
      byteSize: row.imageByteSize,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * What a public page may show in one space right now: the ad whose dates are running and whose own switch is on.
   * An empty list is the normal answer, and the page renders nothing at all.
   */
  async listPublic(placement: AdPlacement) {
    if (!(await this.features.placementOn(placement))) return { placement, items: [] };
    const today = dayValue(cairoDayKey());
    const rows = await this.prisma.adSlot.findMany({
      where: {
        placement,
        isActive: true,
        AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: today } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: today } }] }],
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      take: 1,
    });
    return { placement, items: rows.map((row) => this.shape(row)) };
  }

  /** One image, by id. Only ever served as an image, and cached hard because the address carries its version. */
  async readImage(id: string, variant: 'full' | 'small') {
    const row = await this.prisma.adSlot.findUnique({
      where: { id },
      select: {
        imageMimeType: true,
        imageData: true,
        smallMimeType: true,
        smallData: true,
        isActive: true,
      },
    });
    if (!row) throw new NotFoundException({ code: 'GROWTH_AD_NOT_FOUND', message: 'Ad not found' });
    const useSmall = variant === 'small' && row.smallData && row.smallMimeType;
    return {
      mimeType: useSmall ? row.smallMimeType! : row.imageMimeType,
      data: Buffer.from(useSmall ? row.smallData! : row.imageData),
    };
  }

  // ---------- The admin panel ----------

  async list() {
    const rows = await this.prisma.adSlot.findMany({ orderBy: [{ placement: 'asc' }, { position: 'asc' }, { createdAt: 'desc' }] });
    return { items: rows.map((row) => this.shape(row)) };
  }

  private audited(adminId: string, action: string, id: string, reason?: string | null, metadata?: Prisma.InputJsonValue) {
    return this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action,
        entityType: 'AdSlot',
        entityId: id,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { platformAdminId: adminId, ...(metadata as Record<string, unknown> | undefined) },
      },
    });
  }

  async create(adminId: string, dto: AdCreateDto) {
    this.assertDates(dto.startsOn ?? null, dto.endsOn ?? null);
    const count = await this.prisma.adSlot.count({ where: { placement: dto.placement } });
    if (count >= MAX_PER_PLACEMENT)
      throw new BadRequestException({
        code: 'GROWTH_ONE_SPACE_KEEPS_UP_TO_X',
        message: `One space keeps up to ${MAX_PER_PLACEMENT} ads`,
        MAX_PER_PLACEMENT: MAX_PER_PLACEMENT,
      });
    const image = this.store(dto.image, 'The image');
    const small = dto.small ? this.store(dto.small, 'The small image') : null;
    const row = await this.prisma.adSlot.create({
      data: {
        placement: dto.placement,
        titleAr: dto.titleAr.trim(),
        linkUrl: dto.linkUrl.trim(),
        imageMimeType: image.mimeType,
        imageByteSize: image.buffer.length,
        imageWidth: image.width ?? 0,
        imageHeight: image.height ?? 0,
        imageData: new Uint8Array(image.buffer),
        smallMimeType: small?.mimeType ?? null,
        smallByteSize: small?.buffer.length ?? null,
        smallWidth: small?.width ?? null,
        smallHeight: small?.height ?? null,
        smallData: small ? new Uint8Array(small.buffer) : null,
        startsOn: dto.startsOn ? dayValue(dto.startsOn) : null,
        endsOn: dto.endsOn ? dayValue(dto.endsOn) : null,
        isActive: dto.isActive ?? true,
        position: dto.position ?? 0,
      },
    });
    await this.audited(adminId, 'AD_CREATED', row.id, null, { placement: dto.placement, byteSize: image.buffer.length });
    return this.shape(row);
  }

  async update(adminId: string, id: string, dto: AdUpdateDto) {
    const current = await this.prisma.adSlot.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'GROWTH_AD_NOT_FOUND', message: 'Ad not found' });
    this.assertDates(
      dto.startsOn !== undefined ? dto.startsOn : current.startsOn ? current.startsOn.toISOString().slice(0, 10) : null,
      dto.endsOn !== undefined ? dto.endsOn : current.endsOn ? current.endsOn.toISOString().slice(0, 10) : null,
    );
    const image = dto.image ? this.store(dto.image, 'The image') : null;
    const small = dto.small ? this.store(dto.small, 'The small image') : null;
    const row = await this.prisma.adSlot.update({
      where: { id },
      data: {
        ...(dto.titleAr !== undefined ? { titleAr: dto.titleAr.trim() } : {}),
        ...(dto.linkUrl !== undefined ? { linkUrl: dto.linkUrl.trim() } : {}),
        ...(dto.startsOn !== undefined ? { startsOn: dto.startsOn ? dayValue(dto.startsOn) : null } : {}),
        ...(dto.endsOn !== undefined ? { endsOn: dto.endsOn ? dayValue(dto.endsOn) : null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(image
          ? {
              imageMimeType: image.mimeType,
              imageByteSize: image.buffer.length,
              imageWidth: image.width ?? 0,
              imageHeight: image.height ?? 0,
              imageData: new Uint8Array(image.buffer),
            }
          : {}),
        ...(small
          ? {
              smallMimeType: small.mimeType,
              smallByteSize: small.buffer.length,
              smallWidth: small.width ?? null,
              smallHeight: small.height ?? null,
              smallData: new Uint8Array(small.buffer),
            }
          : {}),
      },
    });
    await this.audited(adminId, 'AD_UPDATED', id, dto.reason, {
      fields: Object.keys(dto).filter((k) => k !== 'reason'),
      imageReplaced: Boolean(image),
    });
    return this.shape(row);
  }

  async remove(adminId: string, id: string, reason: string) {
    const current = await this.prisma.adSlot.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'GROWTH_AD_NOT_FOUND', message: 'Ad not found' });
    await this.prisma.adSlot.delete({ where: { id } });
    await this.audited(adminId, 'AD_DELETED', id, reason);
    return { id, deleted: true };
  }

  /** The admin's image preview, before the ad is saved: the same bytes the public page would get. */
  async preview(payload: AdImageDto) {
    const image = this.store(payload, 'The image');
    return { byteSize: image.buffer.length, width: image.width, height: image.height };
  }

  /** An end date before its start date would run for ever, so it is refused rather than guessed. */
  private assertDates(startsOn: string | null, endsOn: string | null) {
    if (startsOn && endsOn && endsOn < startsOn)
      throw new BadRequestException({ code: 'GROWTH_ENDSON_MUST_BE_ON_OR_AFTER', message: 'endsOn must be on or after startsOn' });
  }
}
