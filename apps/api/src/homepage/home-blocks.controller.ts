import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { DeleteDto } from '../platform-admin/dto/manage.dto';

/**
 * The managed area above the categories: «الأفضل» and what customers said.
 *
 * Both are the owner's own writing, and both are free-form on purpose. «أفضل منتج»، «أفضل خدمة»، «أفضل عيادة» — or any
 * words he likes — are titles he types, not a fixed set of slots; the platform does not decide what a "best" is, and it
 * never publishes a customer's comment nobody confirmed.
 *
 * The same rows reach the web home and the app from one answer, so the two surfaces cannot disagree.
 */
export type HomeBlocks = {
  highlights: Array<{
    id: string;
    titleAr: string;
    bodyAr: string | null;
    imageUrl: string | null;
    linkUrl: string | null;
    paidLabelAr: string | null;
  }>;
  testimonials: Array<{ id: string; nameAr: string; quoteAr: string; sourceAr: string | null; rating: number | null }>;
};

const PAID_LABELS = ['مميز', 'إعلان'] as const;
/** Only a path on this site or a plain https link: a title must never carry a `javascript:` link to a visitor. */
const safeHref = (href: string) => href.startsWith('/') || href.startsWith('https://');

export class HighlightDto {
  @IsString() @Length(2, 120) titleAr!: string;
  @IsOptional() @IsString() @MaxLength(400) bodyAr?: string;
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(500) linkUrl?: string;
  @IsOptional() @IsIn(PAID_LABELS) paidLabelAr?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class TestimonialDto {
  @IsString() @Length(1, 80) nameAr!: string;
  @IsString() @Length(5, 600) quoteAr!: string;
  @IsOptional() @IsString() @MaxLength(120) sourceAr?: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** The whole list in the order he dragged it into, for one list at a time. */
export class BlocksReorderDto {
  @IsIn(['highlights', 'testimonials']) list!: 'highlights' | 'testimonials';
  @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids!: string[];
}

@Injectable()
export class HomeBlocksService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the page and the app draw: only the rows he switched on, in his order. */
  async public(): Promise<HomeBlocks> {
    const [highlights, testimonials] = await Promise.all([
      this.prisma.homeHighlight.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, titleAr: true, bodyAr: true, imageUrl: true, linkUrl: true, paidLabelAr: true },
      }),
      this.prisma.homeTestimonial.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, nameAr: true, quoteAr: true, sourceAr: true, rating: true },
      }),
    ]);
    return { highlights, testimonials };
  }

  /** His side: every row, including the hidden ones, because hiding something is a decision he must be able to undo. */
  async list() {
    const [highlights, testimonials] = await Promise.all([
      this.prisma.homeHighlight.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.homeTestimonial.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    return { highlights, testimonials };
  }

  async createHighlight(adminId: string, dto: HighlightDto) {
    this.assertLinks(dto.linkUrl, dto.imageUrl);
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.homeHighlight.aggregate({ _max: { sortOrder: true } });
      const row = await tx.homeHighlight.create({ data: this.highlightData(dto, (last._max.sortOrder ?? 0) + 10) });
      await this.audit(tx, adminId, 'HOME_HIGHLIGHT_CREATED', row.id, { titleAr: row.titleAr });
      return row;
    });
  }

  async updateHighlight(adminId: string, id: string, dto: HighlightDto) {
    this.assertLinks(dto.linkUrl, dto.imageUrl);
    await this.mustExist('homeHighlight', id);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.homeHighlight.update({ where: { id }, data: this.highlightData(dto) });
      await this.audit(tx, adminId, 'HOME_HIGHLIGHT_UPDATED', id, { titleAr: row.titleAr, isActive: row.isActive });
      return row;
    });
  }

  async createTestimonial(adminId: string, dto: TestimonialDto) {
    return this.prisma.$transaction(async (tx) => {
      const last = await tx.homeTestimonial.aggregate({ _max: { sortOrder: true } });
      const row = await tx.homeTestimonial.create({ data: this.testimonialData(dto, (last._max.sortOrder ?? 0) + 10) });
      await this.audit(tx, adminId, 'HOME_TESTIMONIAL_CREATED', row.id, { nameAr: row.nameAr });
      return row;
    });
  }

  async updateTestimonial(adminId: string, id: string, dto: TestimonialDto) {
    await this.mustExist('homeTestimonial', id);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.homeTestimonial.update({ where: { id }, data: this.testimonialData(dto) });
      await this.audit(tx, adminId, 'HOME_TESTIMONIAL_UPDATED', id, { nameAr: row.nameAr, isActive: row.isActive });
      return row;
    });
  }

  /** The order he dragged them into, written in one step so no half-reordered list is ever shown to a patient. */
  async reorder(adminId: string, dto: BlocksReorderDto) {
    const ids = [...new Set(dto.ids)];
    const found =
      dto.list === 'highlights'
        ? await this.prisma.homeHighlight.count({ where: { id: { in: ids } } })
        : await this.prisma.homeTestimonial.count({ where: { id: { in: ids } } });
    if (found !== ids.length)
      throw new NotFoundException({ code: 'HOMEPAGE_ONE_OF_THESE_ROWS_NO_LONGER', message: 'One of these rows no longer exists' });
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        const data = { sortOrder: (index + 1) * 10 };
        if (dto.list === 'highlights') await tx.homeHighlight.update({ where: { id }, data });
        else await tx.homeTestimonial.update({ where: { id }, data });
      }
      await this.audit(tx, adminId, 'HOME_BLOCKS_REORDERED', ids[0], { list: dto.list, count: ids.length });
      return { reordered: ids.length };
    });
  }

  async remove(adminId: string, list: 'highlights' | 'testimonials', id: string, dto: DeleteDto) {
    if (list === 'highlights') {
      const row = await this.prisma.homeHighlight.findUnique({ where: { id }, select: { titleAr: true } });
      if (!row) throw new NotFoundException({ code: 'HOMEPAGE_HOME_HIGHLIGHT_NOT_FOUND', message: 'Home highlight not found' });
      this.assertConfirm(dto.confirmName, row.titleAr);
      return this.prisma.$transaction(async (tx) => {
        await tx.homeHighlight.delete({ where: { id } });
        await this.audit(tx, adminId, 'HOME_HIGHLIGHT_DELETED', id, { titleAr: row.titleAr });
        return { deleted: true };
      });
    }
    const row = await this.prisma.homeTestimonial.findUnique({ where: { id }, select: { nameAr: true } });
    if (!row) throw new NotFoundException({ code: 'HOMEPAGE_HOME_TESTIMONIAL_NOT_FOUND', message: 'Home testimonial not found' });
    this.assertConfirm(dto.confirmName, row.nameAr);
    return this.prisma.$transaction(async (tx) => {
      await tx.homeTestimonial.delete({ where: { id } });
      await this.audit(tx, adminId, 'HOME_TESTIMONIAL_DELETED', id, { nameAr: row.nameAr });
      return { deleted: true };
    });
  }

  private highlightData(dto: HighlightDto, sortOrder?: number) {
    return {
      titleAr: dto.titleAr.trim(),
      bodyAr: dto.bodyAr?.trim() || null,
      imageUrl: dto.imageUrl?.trim() || null,
      linkUrl: dto.linkUrl?.trim() || null,
      paidLabelAr: dto.paidLabelAr ?? null,
      ...(sortOrder === undefined ? {} : { sortOrder }),
      ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
    };
  }

  private testimonialData(dto: TestimonialDto, sortOrder?: number) {
    return {
      nameAr: dto.nameAr.trim(),
      quoteAr: dto.quoteAr.trim(),
      sourceAr: dto.sourceAr?.trim() || null,
      rating: dto.rating ?? null,
      ...(sortOrder === undefined ? {} : { sortOrder }),
      ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
    };
  }

  private assertLinks(...links: Array<string | undefined>) {
    for (const link of links) {
      const value = link?.trim();
      if (value && !safeHref(value)) throw new BadRequestException('الرابط لازم يبدأ بـ / أو https://.');
    }
  }

  private assertConfirm(given: string, actual: string) {
    if (given.trim() !== actual.trim()) throw new BadRequestException('اكتب الاسم بالظبط زي ما هو مكتوب.');
  }

  private async mustExist(model: 'homeHighlight' | 'homeTestimonial', id: string) {
    const found =
      model === 'homeHighlight'
        ? await this.prisma.homeHighlight.findUnique({ where: { id }, select: { id: true } })
        : await this.prisma.homeTestimonial.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'HOMEPAGE_NOT_FOUND', message: 'Not found' });
  }

  private audit(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    adminId: string,
    action: string,
    entityId: string,
    metadata: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action,
        entityType: 'HomeBlock',
        entityId,
        reason: 'تعديل بلوكات الصفحة الرئيسية من لوحة التحكم',
        metadata: { platformAdminId: adminId, ...metadata } as never,
      },
    });
  }
}

/** What the web home and the app read. Open to visitors, carries nothing about them, caches for a minute. */
@Controller('public/home/blocks')
export class HomeBlocksPublicController {
  constructor(private readonly blocks: HomeBlocksService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  read() {
    return this.blocks.public();
  }
}

/** His side of the same rows: every row, add, edit, hide, reorder, delete. Guarded and audited like every panel action. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/home-blocks')
export class HomeBlocksAdminController {
  constructor(private readonly blocks: HomeBlocksService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.blocks.list();
  }

  @Post('highlights')
  createHighlight(@Req() req: PlatformAdminRequest, @Body() body: HighlightDto) {
    return this.blocks.createHighlight(req.platformAdmin!.id, body);
  }

  @Patch('highlights/:id')
  updateHighlight(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: HighlightDto) {
    return this.blocks.updateHighlight(req.platformAdmin!.id, id, body);
  }

  @Post('testimonials')
  createTestimonial(@Req() req: PlatformAdminRequest, @Body() body: TestimonialDto) {
    return this.blocks.createTestimonial(req.platformAdmin!.id, body);
  }

  @Patch('testimonials/:id')
  updateTestimonial(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: TestimonialDto) {
    return this.blocks.updateTestimonial(req.platformAdmin!.id, id, body);
  }

  @Post('reorder')
  reorder(@Req() req: PlatformAdminRequest, @Body() body: BlocksReorderDto) {
    return this.blocks.reorder(req.platformAdmin!.id, body);
  }

  @Delete(':list/:id')
  remove(
    @Req() req: PlatformAdminRequest,
    @Param('list') list: 'highlights' | 'testimonials',
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    if (list !== 'highlights' && list !== 'testimonials')
      throw new BadRequestException({ code: 'HOMEPAGE_UNKNOWN_LIST', message: 'Unknown list' });
    return this.blocks.remove(req.platformAdmin!.id, list, id, body);
  }
}
