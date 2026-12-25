import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { AnnouncementActiveDto, AnnouncementCreateDto, AnnouncementDeleteDto, AnnouncementUpdateDto } from './announcements.dto';

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** The audience a client asks as. Anything that is not the app reads as the website. */
export type PublicAudience = 'WEB' | 'APP';

export type PublicAnnouncement = {
  id: string;
  text: string;
  style: 'BAR' | 'MODAL';
  /** PAGE_LOAD: show it as the page opens. AFTER_BOOKING: only after a booking, on a phone, until dismissed. */
  trigger: 'PAGE_LOAD' | 'AFTER_BOOKING';
  dismissible: boolean;
  /** Both halves are present or the button is absent, so a client never renders a label with nowhere to go. */
  button: { label: string; url: string } | null;
};

/** The longest a visitor has to wait after the owner switches one off: the public read is cacheable for this long. */
export const ANNOUNCEMENT_CACHE_SECONDS = 30;
/** How many live announcements one client receives. One bar and one modal is the useful maximum; the rest is a queue. */
export const MAX_LIVE_ANNOUNCEMENTS = 5;
/** The window the admin panel counts a visitor's reaction over. */
export const COUNTED_DAYS = 30;
export const ANNOUNCEMENT_EVENT_TYPES = ['ANNOUNCEMENT_VIEW', 'ANNOUNCEMENT_DISMISS', 'ANNOUNCEMENT_CLICK'];

const trimOrNull = (value: string | null | undefined) => {
  const trimmed = (value ?? '').trim();
  return trimmed.length ? trimmed : null;
};

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: PlatformRulesService,
  ) {}

  private audit(tx: Tx, adminId: string, action: string, id: string, reason?: string, metadata?: Record<string, unknown>) {
    return tx.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action,
        entityType: 'Announcement',
        entityId: id,
        reason: reason?.slice(0, 500),
        metadata: { platformAdminId: adminId, ...metadata },
      },
    });
  }

  /**
   * What a visitor or the app is allowed to see right now: switched on, inside its dates, and meant for this client.
   * One indexed read that returns nothing when there is nothing live, so a page load with no announcement costs the
   * free instance one empty query.
   */
  async listLive(audience: PublicAudience): Promise<PublicAnnouncement[]> {
    const now = new Date();
    const rows = await this.prisma.announcement.findMany({
      where: {
        isActive: true,
        audience: { in: [audience, 'BOTH'] },
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      orderBy: { createdAt: 'desc' },
      take: (await this.rules.get()).maxLiveAnnouncements,
      select: { id: true, bodyAr: true, style: true, trigger: true, dismissible: true, buttonLabel: true, buttonUrl: true },
    });
    return rows.map((row) => ({
      id: row.id,
      text: row.bodyAr,
      style: row.style === 'MODAL' ? 'MODAL' : 'BAR',
      trigger: row.trigger === 'AFTER_BOOKING' ? 'AFTER_BOOKING' : 'PAGE_LOAD',
      dismissible: row.dismissible,
      button: row.buttonLabel && row.buttonUrl ? { label: row.buttonLabel, url: row.buttonUrl } : null,
    }));
  }

  // ---------- Admin: everything he writes, including the ones that are off or out of date ----------

  /**
   * Everything he has written, newest first, with the counters he judges the wording by: how many visitors saw it, how
   * many closed it and how many pressed its button, over the last 30 days.
   */
  async list() {
    const rows = await this.prisma.announcement.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      select: {
        id: true,
        bodyAr: true,
        audience: true,
        style: true,
        trigger: true,
        buttonLabel: true,
        buttonUrl: true,
        startsAt: true,
        endsAt: true,
        isActive: true,
        dismissible: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    const since = new Date(Date.now() - COUNTED_DAYS * 86_400_000);
    const counts = rows.length
      ? await this.prisma.analyticsEvent.groupBy({
          by: ['type', 'detail'],
          where: { type: { in: ANNOUNCEMENT_EVENT_TYPES }, detail: { in: rows.map((r) => r.id) }, createdAt: { gte: since } },
          _count: { _all: true },
        })
      : [];
    const stat = (id: string) => ({
      seen: counts.find((c) => c.detail === id && c.type === 'ANNOUNCEMENT_VIEW')?._count._all ?? 0,
      dismissed: counts.find((c) => c.detail === id && c.type === 'ANNOUNCEMENT_DISMISS')?._count._all ?? 0,
      clicked: counts.find((c) => c.detail === id && c.type === 'ANNOUNCEMENT_CLICK')?._count._all ?? 0,
    });
    return rows.map((row) => ({ ...row, counts: stat(row.id), countedDays: COUNTED_DAYS }));
  }

  async create(adminId: string, dto: AnnouncementCreateDto) {
    const bodyAr = dto.bodyAr.trim();
    const { buttonLabel, buttonUrl } = this.buttonParts(dto.buttonLabel, dto.buttonUrl);
    const { startsAt, endsAt } = this.window(dto.startsAt, dto.endsAt);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({
        data: {
          bodyAr,
          audience: dto.audience ?? 'BOTH',
          style: dto.style ?? 'BAR',
          trigger: dto.trigger ?? 'PAGE_LOAD',
          buttonLabel,
          buttonUrl,
          startsAt,
          endsAt,
          isActive: dto.isActive ?? true,
          dismissible: dto.dismissible ?? true,
        },
        select: { id: true, bodyAr: true, audience: true, style: true, trigger: true, isActive: true },
      });
      await this.audit(tx, adminId, 'ANNOUNCEMENT_CREATED', created.id, 'إعلان جديد من لوحة التحكم', {
        bodyAr,
        audience: created.audience,
        style: created.style,
        trigger: created.trigger,
      });
      return created;
    });
  }

  async update(adminId: string, id: string, dto: AnnouncementUpdateDto) {
    const current = await this.prisma.announcement.findUnique({
      where: { id },
      select: { id: true, bodyAr: true, buttonLabel: true, buttonUrl: true, startsAt: true, endsAt: true },
    });
    if (!current) throw new NotFoundException({ code: 'ANNOUNCEMENT_ANNOUNCEMENT_NOT_FOUND', message: 'Announcement not found' });
    const data: Prisma.AnnouncementUpdateInput = {};
    if (dto.bodyAr !== undefined) data.bodyAr = dto.bodyAr.trim();
    if (dto.audience !== undefined) data.audience = dto.audience;
    if (dto.style !== undefined) data.style = dto.style;
    if (dto.trigger !== undefined) data.trigger = dto.trigger;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.dismissible !== undefined) data.dismissible = dto.dismissible;
    // The button is edited as a pair: sending either half replaces both, and sending an empty one clears both.
    if (dto.buttonLabel !== undefined || dto.buttonUrl !== undefined) {
      const { buttonLabel, buttonUrl } = this.buttonParts(
        dto.buttonLabel === undefined ? current.buttonLabel : dto.buttonLabel,
        dto.buttonUrl === undefined ? current.buttonUrl : dto.buttonUrl,
      );
      data.buttonLabel = buttonLabel;
      data.buttonUrl = buttonUrl;
    }
    if (dto.startsAt !== undefined || dto.endsAt !== undefined) {
      const { startsAt, endsAt } = this.window(
        dto.startsAt === undefined ? current.startsAt?.toISOString() : dto.startsAt,
        dto.endsAt === undefined ? current.endsAt?.toISOString() : dto.endsAt,
      );
      data.startsAt = startsAt;
      data.endsAt = endsAt;
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id },
        data,
        select: {
          id: true,
          bodyAr: true,
          audience: true,
          style: true,
          trigger: true,
          buttonLabel: true,
          buttonUrl: true,
          startsAt: true,
          endsAt: true,
          isActive: true,
          dismissible: true,
        },
      });
      await this.audit(tx, adminId, 'ANNOUNCEMENT_UPDATED', id, 'تعديل إعلان من لوحة التحكم', {
        bodyAr: updated.bodyAr,
        audience: updated.audience,
        style: updated.style,
      });
      return updated;
    });
  }

  /** The switch he asked for: one call turns an announcement off everywhere, and nothing is lost. */
  async setActive(adminId: string, id: string, dto: AnnouncementActiveDto) {
    const current = await this.prisma.announcement.findUnique({ where: { id }, select: { id: true, bodyAr: true, isActive: true } });
    if (!current) throw new NotFoundException({ code: 'ANNOUNCEMENT_ANNOUNCEMENT_NOT_FOUND', message: 'Announcement not found' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id },
        data: { isActive: dto.active },
        select: { id: true, bodyAr: true, isActive: true },
      });
      await this.audit(
        tx,
        adminId,
        dto.active ? 'ANNOUNCEMENT_ACTIVATED' : 'ANNOUNCEMENT_DEACTIVATED',
        id,
        dto.reason?.trim() || (dto.active ? 'تشغيل الإعلان من لوحة التحكم' : 'إيقاف الإعلان من لوحة التحكم'),
        { bodyAr: current.bodyAr, previousActive: current.isActive, newActive: dto.active },
      );
      return updated;
    });
  }

  async remove(adminId: string, id: string, dto: AnnouncementDeleteDto) {
    const current = await this.prisma.announcement.findUnique({ where: { id }, select: { id: true, bodyAr: true } });
    if (!current) throw new NotFoundException({ code: 'ANNOUNCEMENT_ANNOUNCEMENT_NOT_FOUND', message: 'Announcement not found' });
    if (dto.confirmName.trim() !== current.bodyAr.trim())
      throw new BadRequestException({ code: 'ANNOUNCEMENT_CONFIRMATION_NAME_DOES_NOT_MATCH', message: 'Confirmation name does not match' });
    return this.prisma.$transaction(async (tx) => {
      await tx.announcement.delete({ where: { id } });
      // The words go into the audit log, so a deleted announcement can always be written again exactly as it was.
      await this.audit(tx, adminId, 'ANNOUNCEMENT_DELETED', id, dto.reason, { bodyAr: current.bodyAr });
      return { deleted: true };
    });
  }

  /** A button needs both halves; half a button is refused instead of being stored and silently dropped at render. */
  private buttonParts(label?: string | null, url?: string | null) {
    const buttonLabel = trimOrNull(label);
    const buttonUrl = trimOrNull(url);
    if (Boolean(buttonLabel) !== Boolean(buttonUrl))
      throw new BadRequestException({
        code: 'ANNOUNCEMENT_A_BUTTON_NEEDS_BOTH_A_LABEL',
        message: 'A button needs both a label and a link',
      });
    return { buttonLabel, buttonUrl };
  }

  private window(startsAt?: string | null, endsAt?: string | null) {
    const from = startsAt ? new Date(startsAt) : null;
    const to = endsAt ? new Date(endsAt) : null;
    if (from && Number.isNaN(from.getTime()))
      throw new BadRequestException({ code: 'ANNOUNCEMENT_STARTSAT_IS_NOT_A_DATE', message: 'startsAt is not a date' });
    if (to && Number.isNaN(to.getTime()))
      throw new BadRequestException({ code: 'ANNOUNCEMENT_ENDSAT_IS_NOT_A_DATE', message: 'endsAt is not a date' });
    if (from && to && to.getTime() <= from.getTime())
      throw new BadRequestException({ code: 'ANNOUNCEMENT_ENDSAT_MUST_BE_AFTER_STARTSAT', message: 'endsAt must be after startsAt' });
    return { startsAt: from, endsAt: to };
  }
}
