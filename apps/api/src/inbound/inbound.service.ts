import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { AdminPushService } from '../admin-alerts/admin-push.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone } from '../booking/phone';
import { InboundDeleteDto, InboundNoteDto, InboundStatusDto, InboundSubmissionDto } from './inbound.dto';

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** A message shorter than this was not typed by a person reading the form. */
export const MIN_FILL_MS = 2500;
/** The same phone sending the same words twice inside this window is one message, not two. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000;
/** One address may write this many messages an hour before the rest are stored as spam. */
export const MAX_PER_SENDER_PER_HOUR = 6;
/** The same number, overridable so a test environment's single address is not treated as a flood. */
const maxPerSenderPerHour = () => {
  const raw = Number(process.env.INBOUND_MAX_PER_SENDER_PER_HOUR);
  return Number.isFinite(raw) && raw > 0 ? raw : MAX_PER_SENDER_PER_HOUR;
};
/** How many rows the inbox returns at once. Older ones are reached with `before`. */
export const INBOX_PAGE_SIZE = 100;

export type SubmissionMeta = { ip: string | null; userAgent?: string | null };

/**
 * The public forms write here and the owner reads them in the panel. Everything a submission needs is decided in one
 * place: what is trimmed, what is refused, what is spam, and what the person is told they can expect.
 */
@Injectable()
export class InboundService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminPush: AdminPushService,
  ) {}

  /**
   * The sender's address as a stable, non-reversible handle. It is used for one thing: recognising that the same
   * caller is flooding a form. It is never shown to him and cannot be turned back into a visitor.
   */
  private senderHash(ip: string | null): string | null {
    if (!ip) return null;
    const secret = process.env.INBOUND_HASH_SECRET ?? process.env.OTP_SECRET ?? process.env.INTERNAL_PROXY_SECRET ?? 'motobas-local-only';
    return createHash('sha256').update(`${secret}:${ip}`).digest('hex');
  }

  /** The short code a person can quote on the phone. It is derived from the row, never guessed or reused. */
  private reference(id: string): string {
    return `TB-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  }

  async submit(kind: 'CONTACT' | 'PARTNER', dto: InboundSubmissionDto, meta: SubmissionMeta) {
    let phone: string;
    try {
      phone = normalizePhone(dto.phone);
    } catch {
      throw new BadRequestException('رقم الموبايل مش صحيح. اكتبه زي 01012345678.');
    }
    const name = dto.name.trim();
    const message = dto.message.trim();
    if (message.length < 4) throw new BadRequestException('اكتب رسالتك في الخانة (4 حروف على الأقل).');

    // The contact form always carries a topic and the partner form always carries a type; the panel sorts on them, so
    // a missing one would silently land in the wrong list. Unknown values were already refused by the DTO.
    const topic = kind === 'CONTACT' ? (dto.topic ?? 'OTHER') : null;
    const partnerType = kind === 'PARTNER' ? (dto.partnerType ?? 'OTHER') : null;
    const city = kind === 'PARTNER' ? dto.city?.trim() || null : null;
    if (kind === 'PARTNER' && !city) throw new BadRequestException('اكتب المدينة أو القرية.');

    const senderHash = this.senderHash(meta.ip);
    const now = new Date();

    // Spam signals, cheapest first. Nothing here blocks a person: a flagged message is still stored, so a false
    // positive costs him one glance in the spam list instead of a lost partner.
    let score = 0;
    const reasons: string[] = [];
    if ((dto.honeypot ?? '').trim() !== '') {
      score += 100;
      reasons.push('حقل مخفي ممتلئ');
    }
    if (dto.elapsedMs !== undefined && dto.elapsedMs < MIN_FILL_MS) {
      score += 60;
      reasons.push('اترسلت أسرع من إنسان');
    }
    // A phone that is a run of one digit, or a message with no Arabic or Latin letter in it, is what a script sends.
    if (/^(\+?)(\d)\2{5,}$/.test(phone.replace(/\D/g, ''))) {
      score += 40;
      reasons.push('رقم غير واقعي');
    }
    // A message with no letter in it at all cannot be answered, so it is enough on its own to keep it out of the inbox.
    if (!/[\u0600-\u06FFa-zA-Z]/.test(message)) {
      score += 50;
      reasons.push('رسالة من غير كلام');
    }

    const recentFromSender = senderHash
      ? await this.prisma.inboundMessage.count({ where: { senderHash, createdAt: { gte: new Date(now.getTime() - 60 * 60_000) } } })
      : 0;
    if (recentFromSender >= maxPerSenderPerHour()) {
      score += 80;
      reasons.push('رسائل كتير من نفس المصدر');
    }

    // The same person pressing send twice (a slow connection, a double tap) is one message. This is checked after the
    // spam scoring because a duplicate is not spam: it is the same message, and it must not fill the inbox twice.
    const duplicate = await this.prisma.inboundMessage.findFirst({
      where: { kind, phone, message, createdAt: { gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) } },
      select: { id: true, createdAt: true },
    });
    if (duplicate) {
      return { id: duplicate.id, reference: this.reference(duplicate.id), receivedAt: duplicate.createdAt, duplicate: true };
    }

    const row = await this.prisma.inboundMessage.create({
      data: {
        kind,
        name,
        phone,
        city,
        partnerType,
        topic,
        message,
        status: score >= 50 ? 'SPAM' : 'NEW',
        spamScore: score,
        spamReason: reasons.length ? reasons.join('، ').slice(0, 200) : null,
        senderHash,
      },
      select: { id: true, createdAt: true, status: true },
    });
    // The bell on his phone. Sent after the row is stored and never awaited: a push that fails, or a phone with no
    // Expo service reachable, must not make the person's message look like it did not go through.
    if (row.status === 'NEW') void this.adminPush.inboundArrived({ id: row.id, kind });
    return { id: row.id, reference: this.reference(row.id), receivedAt: row.createdAt, duplicate: false };
  }

  /**
   * The inbox. Newest first, filterable by kind and status, and searchable on the three things he reads: a name, a
   * phone number, or a word from the message.
   */
  async list(params: { kind?: string; status?: string; q?: string; before?: string; limit?: number }) {
    const where: Prisma.InboundMessageWhereInput = {};
    if (params.kind === 'CONTACT' || params.kind === 'PARTNER') where.kind = params.kind;
    if (params.status && ['NEW', 'READ', 'ANSWERED', 'CLOSED', 'SPAM'].includes(params.status)) {
      where.status = params.status as Prisma.InboundMessageWhereInput['status'];
    }
    const q = params.q?.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q.replace(/\s+/g, '') } },
        { city: { contains: q, mode: 'insensitive' } },
        { message: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (params.before) {
      const before = new Date(params.before);
      if (!Number.isNaN(before.getTime())) where.createdAt = { lt: before };
    }
    const take = Math.min(Math.max(params.limit ?? INBOX_PAGE_SIZE, 1), INBOX_PAGE_SIZE);
    const rows = await this.prisma.inboundMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        kind: true,
        name: true,
        phone: true,
        city: true,
        partnerType: true,
        topic: true,
        message: true,
        status: true,
        adminNote: true,
        spamScore: true,
        spamReason: true,
        readAt: true,
        answeredAt: true,
        createdAt: true,
      },
    });
    const [byStatus, byKind] = await Promise.all([
      this.prisma.inboundMessage.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.inboundMessage.groupBy({ by: ['kind'], _count: { _all: true } }),
    ]);
    return {
      items: rows.map((row) => ({ ...row, reference: this.reference(row.id) })),
      counts: {
        byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
        byKind: Object.fromEntries(byKind.map((r) => [r.kind, r._count._all])),
        new: byStatus.find((r) => r.status === 'NEW')?._count._all ?? 0,
      },
    };
  }

  /**
   * What the panel badges on open: how many messages are waiting, and the newest one in a line. One query, so the
   * panel can ask on every load without costing the free instance anything worth counting.
   */
  async unread() {
    const [count, latest] = await Promise.all([
      this.prisma.inboundMessage.count({ where: { status: 'NEW' } }),
      this.prisma.inboundMessage.findFirst({
        where: { status: 'NEW' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, kind: true, name: true, city: true, partnerType: true, topic: true, createdAt: true },
      }),
    ]);
    return { new: count, latest: latest ? { ...latest, reference: this.reference(latest.id) } : null };
  }

  /** Read it, answer it, close it, or mark it as spam. Every change is in the audit log with his own words. */
  async setStatus(adminId: string, id: string, dto: InboundStatusDto) {
    const current = await this.prisma.inboundMessage.findUnique({
      where: { id },
      select: { id: true, status: true, name: true, kind: true, adminNote: true },
    });
    if (!current) throw new NotFoundException({ code: 'INBOUND_MESSAGE_NOT_FOUND', message: 'Message not found' });
    const now = new Date();
    const data: Prisma.InboundMessageUpdateInput = { status: dto.status };
    if (dto.status === 'READ' || dto.status === 'ANSWERED') data.readAt = current.status === 'NEW' ? now : undefined;
    if (dto.status === 'ANSWERED') data.answeredAt = now;
    if (dto.note !== undefined) data.adminNote = dto.note.trim() || null;
    return this.prisma.$transaction(async (tx: Tx) => {
      const updated = await tx.inboundMessage.update({
        where: { id },
        data,
        select: { id: true, status: true, adminNote: true, readAt: true, answeredAt: true },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'INBOUND_MESSAGE_STATUS',
          entityType: 'InboundMessage',
          entityId: id,
          reason: (dto.note ?? '').trim().slice(0, 500) || `تغيير حالة رسالة إلى ${dto.status}`,
          metadata: { platformAdminId: adminId, from: current.status, to: dto.status, name: current.name, kind: current.kind },
        },
      });
      return updated;
    });
  }

  /**
   * Delete a message for good, because the person who sent it asked. Irreversible, so the caller has to type the
   * tracking number: a stray click must not be able to destroy the only copy of somebody's request.
   *
   * The audit row says a message was deleted and which reference it was, and deliberately carries no name, no phone
   * and no words: keeping the content in the audit log would defeat the deletion it is recording.
   */
  async remove(adminId: string, id: string, dto: InboundDeleteDto) {
    const current = await this.prisma.inboundMessage.findUnique({
      where: { id },
      select: { id: true, kind: true, status: true },
    });
    if (!current) throw new NotFoundException({ code: 'INBOUND_MESSAGE_NOT_FOUND', message: 'Message not found' });
    const reference = this.reference(current.id);
    if (dto.confirmReference.trim().toUpperCase() !== reference) {
      throw new BadRequestException({
        code: 'INBOUND_TRACKING_MISMATCH',
        message: 'The tracking number does not match; nothing was deleted',
      });
    }
    return this.prisma.$transaction(async (tx: Tx) => {
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'INBOUND_MESSAGE_DELETED',
          entityType: 'InboundMessage',
          entityId: id,
          reason: (dto.reason ?? '').trim().slice(0, 500) || 'حذف رسالة بناءً على طلب صاحبها',
          metadata: { platformAdminId: adminId, reference, kind: current.kind, previousStatus: current.status },
        },
      });
      await tx.inboundMessage.delete({ where: { id } });
      return { deleted: true, reference };
    });
  }

  /** A note without a status change: "اتصلت، قال هيرد بكرة". */
  async setNote(adminId: string, id: string, dto: InboundNoteDto) {
    const current = await this.prisma.inboundMessage.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!current) throw new NotFoundException({ code: 'INBOUND_MESSAGE_NOT_FOUND', message: 'Message not found' });
    return this.prisma.$transaction(async (tx: Tx) => {
      const updated = await tx.inboundMessage.update({
        where: { id },
        data: { adminNote: dto.note.trim() },
        select: { id: true, adminNote: true },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'INBOUND_MESSAGE_NOTE',
          entityType: 'InboundMessage',
          entityId: id,
          reason: dto.note.trim().slice(0, 500),
          metadata: { platformAdminId: adminId, name: current.name },
        },
      });
      return updated;
    });
  }
}
