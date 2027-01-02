import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { RecordSubscriptionDto } from './subscriptions.dto';

/** Days before the end that the owner gets a reminder to renew. */
export const REMINDER_DAYS = [7, 3, 1] as const;

export interface SubscriptionSweep {
  movedToGrace: number;
  suspended: number;
}

/**
 * «الماكينة التجارية» — the record side only. One row per period a clinic was put on: when it starts, when it ends, how
 * many grace days follow, what was agreed and when it was paid. Nothing here charges, refunds or moves money.
 *
 * The states move on their own: an ACTIVE period that reaches its end goes to GRACE for the agreed days, and a GRACE
 * period that runs out goes to SUSPENDED. A suspended clinic keeps every row it ever wrote; only its period says so.
 */
@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every recorded period, newest first, with the clinic's name. */
  async list() {
    const rows = await this.prisma.clinicSubscription.findMany({
      orderBy: [{ endsAt: 'desc' }],
      take: 200,
      include: { organization: { select: { id: true, name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization.name,
      stageKey: row.stageKey,
      status: row.status,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      graceDays: row.graceDays,
      graceUntil: row.graceUntil,
      amountEgp: row.amountEgp,
      paidAt: row.paidAt,
      noteAr: row.noteAr,
    }));
  }

  /** Records a period for a clinic. An earlier ACTIVE or GRACE period for the same clinic is closed as ENDED. */
  async record(adminId: string, dto: RecordSubscriptionDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) throw new BadRequestException('التاريخ مش مفهوم.');
    if (endsAt <= startsAt) throw new BadRequestException('تاريخ الانتهاء لازم يكون بعد البداية.');
    const org = await this.prisma.organization.findUnique({ where: { id: dto.organizationId }, select: { id: true } });
    if (!org) throw new NotFoundException('العيادة مش موجودة.');
    return this.prisma.$transaction(async (tx) => {
      await tx.clinicSubscription.updateMany({
        where: { organizationId: dto.organizationId, status: { in: ['ACTIVE', 'GRACE'] } },
        data: { status: 'ENDED' },
      });
      return tx.clinicSubscription.create({
        data: {
          organizationId: dto.organizationId,
          stageKey: dto.stageKey.trim(),
          status: 'ACTIVE',
          startsAt,
          endsAt,
          graceDays: dto.graceDays ?? 7,
          amountEgp: dto.amountEgp ?? null,
          noteAr: dto.noteAr?.trim() || null,
          createdBy: adminId,
        },
      });
    });
  }

  /** Records that the agreed amount was paid. It writes the date and nothing else. */
  async markPaid(id: string, paidAt?: string) {
    const when = paidAt ? new Date(paidAt) : new Date();
    if (Number.isNaN(when.getTime())) throw new BadRequestException('التاريخ مش مفهوم.');
    const row = await this.prisma.clinicSubscription.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('الاشتراك مش موجود.');
    return this.prisma.clinicSubscription.update({ where: { id }, data: { paidAt: when } });
  }

  /** Ends a period by hand. */
  async end(id: string) {
    const row = await this.prisma.clinicSubscription.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('الاشتراك مش موجود.');
    return this.prisma.clinicSubscription.update({ where: { id }, data: { status: 'ENDED' } });
  }

  /** One pass: ACTIVE past its end goes to GRACE, GRACE past its grace days goes to SUSPENDED. */
  async sweep(now = new Date()): Promise<SubscriptionSweep> {
    const due = await this.prisma.clinicSubscription.findMany({
      where: { status: 'ACTIVE', endsAt: { lte: now } },
      select: { id: true, endsAt: true, graceDays: true },
    });
    let movedToGrace = 0;
    for (const row of due) {
      const graceUntil = new Date(row.endsAt.getTime() + row.graceDays * 86_400_000);
      const res = await this.prisma.clinicSubscription.updateMany({
        where: { id: row.id, status: 'ACTIVE' },
        data: { status: 'GRACE', graceUntil },
      });
      movedToGrace += res.count;
    }
    const expired = await this.prisma.clinicSubscription.updateMany({
      where: { status: 'GRACE', graceUntil: { lte: now } },
      data: { status: 'SUSPENDED' },
    });
    return { movedToGrace, suspended: expired.count };
  }

  /** Periods ending within the reminder window (7, 3 or 1 days), for the owner to call the clinic. */
  async reminders(now = new Date()) {
    const until = new Date(now.getTime() + 7 * 86_400_000);
    const rows = await this.prisma.clinicSubscription.findMany({
      where: { status: 'ACTIVE', endsAt: { gt: now, lte: until } },
      orderBy: { endsAt: 'asc' },
      include: { organization: { select: { id: true, name: true } } },
    });
    return rows.map((row) => {
      const daysLeft = Math.ceil((row.endsAt.getTime() - now.getTime()) / 86_400_000);
      return {
        id: row.id,
        organizationId: row.organizationId,
        organizationName: row.organization.name,
        stageKey: row.stageKey,
        endsAt: row.endsAt,
        daysLeft,
        reminder: (REMINDER_DAYS as readonly number[]).includes(daysLeft),
      };
    });
  }

  /** «تقرير المتأخرات»: every clinic in grace or suspended, with what it agreed to pay and whether it was paid. */
  async arrears() {
    const rows = await this.prisma.clinicSubscription.findMany({
      where: { status: { in: ['GRACE', 'SUSPENDED'] } },
      orderBy: [{ status: 'asc' }, { endsAt: 'asc' }],
      include: { organization: { select: { id: true, name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization.name,
      stageKey: row.stageKey,
      status: row.status,
      endsAt: row.endsAt,
      graceUntil: row.graceUntil,
      amountEgp: row.amountEgp,
      paidAt: row.paidAt,
    }));
  }
}
