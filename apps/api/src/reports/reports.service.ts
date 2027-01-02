import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { PlanStagesService } from '../plan-stages/plan-stages.service';
import { localDateTimeToUtc } from '../scheduling/scheduling.time';
import { HOURLY_ROW_LIMIT, buildHourlyReport, clampWindow } from './hourly-report';
import { buildBookingFunnel, buildPatientReport, buildPeriodComparison, previousWindow, type PatientReportRow } from './patient-reports';
import { cairoDayKey } from '../booking/booking-analytics';

/** What the reports page asks for: a window, a search, an age range and a diagnosis tag. */
export type PatientReportQuery = {
  from?: string;
  to?: string;
  q?: string;
  minAge?: string;
  maxAge?: string;
  tagId?: string;
};

/** The longest window the reports page may cover, and the most visits it reads. A year of a busy clinic is plenty. */
export const PATIENT_REPORT_MAX_DAYS = 366;
export const PATIENT_REPORT_DEFAULT_DAYS = 30;
export const PATIENT_REPORT_ROW_LIMIT = 20000;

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
    private readonly stages: PlanStagesService,
  ) {}

  /**
   * The bookings that already exist, grouped by the hour of the Cairo day they sit in. Bounded twice: the window is at
   * most a month, and the read stops at a row cap so one report can never pull the whole platform into memory.
   */
  async hourly(scope: ReportScope, actor: ReportActor, rangeIn: { from?: string; to?: string }) {
    // «الباقة»: the hourly report is sold in «مشترك ميعاد», so a clinic on «بداية ميعاد» does not get it — the switch
    // alone used to decide, which is how a free clinic saw a paid report.
    if (!(await this.features.featureOpenForClinic(scope.organizationId, 'HOURLY_REPORTS'))) return { enabled: false as const };
    const window = clampWindow(rangeIn);
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        branchService: scope.organizationId ? { branch: { organizationId: scope.organizationId } } : undefined,
        ...this.inRange(this.range(window.from, window.to)),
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
    await this.auditRead('HOURLY_REPORT_VIEWED', scope, actor, { from: window.from, to: window.to, clamped: window.clamped, truncated });
    return { enabled: true as const, ...report, clamped: window.clamped };
  }

  /**
   * «التقارير»: the clinic's visits, filtered once and counted once.
   *
   * A visit here is a booking that happened (COMPLETED). A request the clinic never confirmed, a cancellation and a
   * no-show are not visits, and the day report already answers «كام حجز» - this page answers «مين جه وإيه اللي اتقال».
   *
   * Every filter narrows the same read: the search on the name or the last digits of the number, the age range (turned
   * into a birth-date range so the database does the work), and the diagnosis tag. The counting is done in one place
   * (patient-reports.ts) over exactly those rows, so the headline, the charts and the list can never disagree.
   */
  async patientReport(scope: ReportScope, actor: ReportActor, query: PatientReportQuery) {
    // «خطة العيادة»: the reports and the data are the first level. A clinic on the free plan is listed and takes
    // bookings; its numbers open when the owner moves it up. This is the plan and nothing else - the switches that
    // decide what may be collected on a patient are a different list and are not touched here.
    // The refusal names the level that opens the reports, in the words he wrote for it in the panel, so renaming a
    // level or rewriting what it includes changes this sentence too instead of leaving it behind in the code.
    if (scope.organizationId) {
      const org = await this.prisma.organization.findUnique({ where: { id: scope.organizationId }, select: { plan: true } });
      if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
      // «التقارير في المجاني»: the full report is closed on the free plan, but the clinic is not shown an empty wall.
      // It reads its own real numbers for this month — visits, no-shows and the average wait — and the sentence that
      // says where the rest opens. The numbers are the clinic's own, counted the same way the full report counts them.
      if (org.plan === 'FREE') return this.freeReportSummary(scope.organizationId);
    }
    const window = this.patientWindow(query);
    const range = this.range(window.from, window.to);
    const q = (query.q ?? '').trim();
    const digits = q.replace(/\D/g, '');
    const minAge = this.ageBound(query.minAge);
    const maxAge = this.ageBound(query.maxAge);
    const todayKey = cairoDayKey(new Date());
    // The age range as a birth-date range: born on or before (today - minAge), and after (today - (maxAge + 1)).
    const bornOnOrBefore = minAge === null ? null : this.yearsBefore(todayKey, minAge);
    const bornAfter = maxAge === null ? null : this.yearsBefore(todayKey, maxAge + 1);
    const filtersWhere = this.patientWhere(scope, query, range, { q, digits, bornOnOrBefore, bornAfter });
    const rows = await this.prisma.booking.findMany({
      where: { ...filtersWhere, status: 'COMPLETED' },
      orderBy: [{ confirmedStartAt: 'desc' }, { preferredStartAt: 'desc' }],
      take: PATIENT_REPORT_ROW_LIMIT + 1,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        patientBirthDate: true,
        patientGender: true,
        branchService: { select: { medicalService: { select: { nameAr: true } }, branch: { select: { name: true } } } },
        doctor: { select: { fullName: true } },
        visitNote: { select: { diagnosisTag: { select: { nameAr: true } } } },
      },
    });
    const truncated = rows.length > PATIENT_REPORT_ROW_LIMIT;
    const visits: PatientReportRow[] = rows.slice(0, PATIENT_REPORT_ROW_LIMIT).map((row) => ({
      bookingId: row.id,
      publicReference: row.publicReference,
      patientName: row.patientNameSnapshot,
      // The last three digits only: the page is a list of visits, not a second way to read a phone book.
      phoneTail: row.patientPhoneSnapshot.slice(-3),
      status: row.status,
      at: (row.confirmedStartAt ?? row.preferredStartAt) as Date,
      serviceName: row.branchService.medicalService.nameAr,
      doctorName: row.doctor?.fullName ?? null,
      branchName: row.branchService.branch.name,
      birthDate: row.patientBirthDate,
      gender: (row.patientGender as 'MALE' | 'FEMALE' | null) ?? null,
      diagnosisTag: row.visitNote?.diagnosisTag?.nameAr ?? null,
    }));
    const tagName = query.tagId
      ? ((await this.prisma.diagnosisTag.findUnique({ where: { id: query.tagId }, select: { nameAr: true } }))?.nameAr ?? null)
      : null;
    const report = buildPatientReport(
      visits,
      window,
      { q: q || null, minAge, maxAge, tagId: query.tagId ?? null, tagName },
      new Date(),
      rows.length,
      truncated,
    );
    // «مسار الحجز»: one grouped read over the same window and the same filters, whatever the status. The database
    // counts, nothing is pulled into memory, and a booking that is still pending or was cancelled is in the first row
    // and out of the second - which is exactly the drop the owner is looking for.
    const statusCounts = await this.prisma.booking.groupBy({
      by: ['status'],
      where: filtersWhere,
      _count: { _all: true },
    });
    const funnel = buildBookingFunnel(Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all])));

    // «عن الفترة اللي قبلها»: the same filters over the window immediately before this one, counted the same way. A
    // second read rather than a second page: the earlier figures are only ever compared, never drawn.
    const before = previousWindow(window);
    const previousRows = await this.prisma.booking.findMany({
      where: {
        ...this.patientWhere(scope, query, this.range(before.from, before.to), { q, digits, bornOnOrBefore, bornAfter }),
        status: 'COMPLETED',
      },
      take: PATIENT_REPORT_ROW_LIMIT + 1,
      select: { patientNameSnapshot: true, patientPhoneSnapshot: true },
    });
    const previousPatients = new Set(
      previousRows.slice(0, PATIENT_REPORT_ROW_LIMIT).map((r) => `${r.patientNameSnapshot.trim()}|${r.patientPhoneSnapshot.slice(-3)}`),
    );
    const comparison = buildPeriodComparison(
      { visits: report.totals.visits, patients: report.totals.patients },
      {
        window: before,
        // A truncated earlier period would understate itself, so it is not compared at all rather than compared short.
        visits: previousRows.length > PATIENT_REPORT_ROW_LIMIT ? 0 : previousRows.length,
        patients: previousPatients.size,
      },
    );
    await this.auditRead('PATIENT_REPORT_VIEWED', scope, actor, {
      from: window.from,
      to: window.to,
      visits: visits.length,
      filtered: Boolean(q || minAge !== null || maxAge !== null || query.tagId),
    });
    return { ...report, comparison, funnel };
  }

  /**
   * The filters a patient report reads by, written once so the window and the window before it cannot drift apart.
   *
   * The status is not in here on purpose: this page counts visits (COMPLETED), and the funnel asks the same question
   * over every status, so the caller adds the status it wants.
   */
  private patientWhere(
    scope: ReportScope,
    query: PatientReportQuery,
    range: { from: Date; to: Date },
    narrowed: { q: string; digits: string; bornOnOrBefore: Date | null; bornAfter: Date | null },
  ) {
    const { q, digits, bornOnOrBefore, bornAfter } = narrowed;
    return {
      ...(scope.branchId ? { branchId: scope.branchId } : {}),
      ...(scope.organizationId ? { branchService: { branch: { organizationId: scope.organizationId } } } : {}),
      ...this.inRange(range),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { patientNameSnapshot: { contains: q, mode: 'insensitive' as const } },
                  ...(digits.length >= 3 ? [{ patientPhoneSnapshot: { contains: digits } }] : []),
                ],
              },
            ],
          }
        : {}),
      ...(bornOnOrBefore || bornAfter
        ? {
            patientBirthDate: {
              not: null,
              ...(bornOnOrBefore ? { lte: bornOnOrBefore } : {}),
              ...(bornAfter ? { gt: bornAfter } : {}),
            },
          }
        : {}),
      ...(query.tagId ? { visitNote: { is: { diagnosisTagId: query.tagId } } } : {}),
    };
  }

  /** The window the page asked for: never longer than a year, and the last month when nobody dated it. */
  /**
   * The window as an instant range: the first moment of its first day to the last moment of its last day, in Cairo.
   *
   * Both reports read the same way, so the range and the row filter are written once and cannot drift apart.
   */
  private range(fromKey: string, toKey: string) {
    const from = localDateTimeToUtc(fromKey, '00:00');
    return { from, to: new Date(localDateTimeToUtc(toKey, '00:00').getTime() + 86_400_000 - 1) };
  }

  /** A booking is in the window by its confirmed time, or by the time it asked for when it has no confirmation yet. */
  private inRange(range: { from: Date; to: Date }) {
    return {
      OR: [
        { confirmedStartAt: { gte: range.from, lte: range.to } },
        { confirmedStartAt: null, preferredStartAt: { gte: range.from, lte: range.to } },
      ],
    };
  }

  /** Every read of a report is in the audit log: who read it, and over what window. */
  /**
   * What a clinic on the free plan reads when it opens its reports: three real numbers for this month and the words
   * that say where the full report opens. Nothing here is invented — a month with no visits answers zeros, and a wait
   * nobody recorded answers null rather than a made-up average.
   */
  private async freeReportSummary(organizationId: string) {
    const message = await this.stages.reportsUpgradeMessage();
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const where = { branchService: { branch: { organizationId } }, confirmedStartAt: { gte: monthStart, lte: now } };
    const [visits, noShows, closed] = await Promise.all([
      this.prisma.booking.count({ where: { ...where, status: 'COMPLETED' } }),
      this.prisma.booking.count({ where: { ...where, status: 'NO_SHOW' } }),
      this.prisma.booking.findMany({ where: { ...where, status: 'COMPLETED' }, select: { id: true }, take: 2000 }),
    ]);
    // «متوسط الانتظار»: from the moment reception marked the patient arrived to the moment the visit was closed. A
    // visit with no check-in has no wait to average, so it is left out rather than counted as zero.
    const ids = closed.map((row) => row.id);
    const events = ids.length
      ? await this.prisma.bookingEvent.findMany({
          where: { bookingId: { in: ids }, eventType: { in: ['BOOKING_CHECKED_IN', 'BOOKING_COMPLETED'] } },
          select: { bookingId: true, eventType: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const waits: number[] = [];
    for (const id of ids) {
      const mine = events.filter((event) => event.bookingId === id);
      const inAt = mine.find((event) => event.eventType === 'BOOKING_CHECKED_IN')?.createdAt;
      const doneAt = mine.find((event) => event.eventType === 'BOOKING_COMPLETED')?.createdAt;
      if (inAt && doneAt && doneAt > inAt) waits.push((doneAt.getTime() - inAt.getTime()) / 60_000);
    }
    const avgWaitMinutes = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
    return {
      locked: true as const,
      message,
      summary: { month: monthStart.toISOString().slice(0, 7), visits, noShows, avgWaitMinutes },
    };
  }

  private auditRead(action: string, scope: ReportScope, actor: ReportActor, metadata: Record<string, string | number | boolean>) {
    return this.prisma.auditLog.create({
      data: {
        action,
        entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM',
        entityId: scope.branchId ?? scope.organizationId ?? 'all',
        actorType: actor.type === 'ADMIN' ? AuditActorType.ADMIN : AuditActorType.USER,
        actorUserId: actor.type === 'USER' ? actor.id : null,
        metadata,
      },
    });
  }

  private patientWindow(query: PatientReportQuery) {
    const isKey = (value?: string) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
    const today = cairoDayKey(new Date());
    const to = isKey(query.to) ? query.to! : today;
    const startOfTo = Date.parse(`${to}T12:00:00Z`);
    const fallback = new Date(startOfTo - (PATIENT_REPORT_DEFAULT_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    let from = isKey(query.from) ? query.from! : fallback;
    if (from > to) from = to;
    const days = Math.round((startOfTo - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
    if (days > PATIENT_REPORT_MAX_DAYS) from = new Date(startOfTo - (PATIENT_REPORT_MAX_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    return { from, to };
  }

  /** An age the page asked for, or null when it asked for none. Anything outside 0..120 is not a filter. */
  private ageBound(value?: string): number | null {
    if (value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= 120 ? n : null;
  }

  /** The Cairo day that was `years` years before this one, as YYYY-MM-DD, for turning an age into a birth date. */
  private yearsBefore(dayKey: string, years: number) {
    const [y, m, d] = dayKey.split('-');
    return new Date(`${Number(y) - years}-${m}-${d}T00:00:00Z`);
  }
}
