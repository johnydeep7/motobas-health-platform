import { Injectable } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { localDateTimeToUtc } from '../scheduling/scheduling.time';
import { HOURLY_ROW_LIMIT, buildHourlyReport, clampWindow } from './hourly-report';

/** Who is reading: a member of one facility, or the platform's owner. */
export type ReportActor = { type: 'USER' | 'ADMIN'; id: string };
/** What the report covers: one branch, one facility, or the whole platform. */
export type ReportScope = { organizationId?: string; branchId?: string };

/**
 * The hourly report, at the two levels the platform has: one facility (its own screen) and the whole platform (the
 * owner's screen). Both read the same bookings and the same grouping, so the numbers cannot disagree, and both answer
 * nothing at all while the switch is off.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /**
   * The bookings that already exist, grouped by the hour of the Cairo day they sit in. Bounded twice: the window is at
   * most a month, and the read stops at a row cap so one report can never pull the whole platform into memory.
   */
  async hourly(scope: ReportScope, actor: ReportActor, rangeIn: { from?: string; to?: string }) {
    if (!(await this.features.isOn('HOURLY_REPORTS'))) return { enabled: false as const };
    const window = clampWindow(rangeIn);
    const from = localDateTimeToUtc(window.from, '00:00');
    const to = new Date(localDateTimeToUtc(window.to, '00:00').getTime() + 86_400_000 - 1);
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        branchService: scope.organizationId ? { branch: { organizationId: scope.organizationId } } : undefined,
        OR: [{ confirmedStartAt: { gte: from, lte: to } }, { confirmedStartAt: null, preferredStartAt: { gte: from, lte: to } }],
      },
      take: HOURLY_ROW_LIMIT + 1,
      select: { status: true, confirmedStartAt: true, preferredStartAt: true },
    });
    const truncated = rows.length > HOURLY_ROW_LIMIT;
    const report = buildHourlyReport(
      rows.slice(0, HOURLY_ROW_LIMIT).map((r) => ({ status: r.status, at: (r.confirmedStartAt ?? r.preferredStartAt) as Date })),
      window,
      truncated,
    );
    await this.prisma.auditLog.create({
      data: {
        action: 'HOURLY_REPORT_VIEWED',
        entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM',
        entityId: scope.branchId ?? scope.organizationId ?? 'all',
        actorType: actor.type === 'ADMIN' ? AuditActorType.ADMIN : AuditActorType.USER,
        actorUserId: actor.type === 'USER' ? actor.id : null,
        metadata: { from: window.from, to: window.to, clamped: window.clamped, truncated },
      },
    });
    return { enabled: true as const, ...report, clamped: window.clamped };
  }
}
