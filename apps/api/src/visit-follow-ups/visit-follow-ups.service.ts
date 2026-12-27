import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { PatientPushService } from '../patient-push/patient-push.service';
import {
  FOLLOW_UP_SETTINGS_ID,
  SHIPPED_SETTINGS,
  buildFollowUpSettings,
  cairoDayKey,
  dueDateFrom,
  intervalProblem,
  renderFollowUpMessage,
  type FollowUpSettings,
} from './follow-ups.defaults';

/** Where a tapped follow-up reminder lands: the booking flow, one tap from the same clinic's services. */
export const FOLLOW_UP_URL = '/book';

const ROW = {
  id: true,
  bookingId: true,
  intervalDays: true,
  dueOn: true,
  noteAr: true,
  sentAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  booking: {
    select: {
      publicReference: true,
      patientNameSnapshot: true,
      patientPhoneSnapshot: true,
      status: true,
      confirmedStartAt: true,
      preferredStartAt: true,
      doctorId: true,
      branchService: {
        select: {
          medicalService: { select: { nameAr: true } },
          branch: { select: { name: true, organization: { select: { name: true } } } },
        },
      },
    },
  },
} as const;

/**
 * «تذكير المتابعة»: a doctor says a visit needs a follow-up after a number of days, and the patient gets one free
 * browser reminder on that day.
 *
 * The row is the whole promise: one per visit, editable after the visit is closed, cancellable by the clinic or by the
 * patient, and never sent twice for the same date. The job (visit-follow-up.jobs.ts) only asks "which rows are due and
 * not sent?", so a missed pass on the free server is caught up on the next one instead of being lost.
 */
@Injectable()
export class VisitFollowUpsService {
  private readonly logger = new Logger('VisitFollowUps');

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
    private readonly push: PatientPushService,
  ) {}

  private async open() {
    if (!(await this.features.isOn('VISIT_FOLLOW_UP')))
      throw new NotFoundException({ code: 'VISIT_FOLLOW_UP_OFF', message: 'تذكير المتابعة مقفول.' });
  }

  /** The panel's numbers and words, or the ones the code ships with when he has not written any. */
  async settings(): Promise<FollowUpSettings> {
    const row = await this.prisma.followUpSettings.findUnique({ where: { id: FOLLOW_UP_SETTINGS_ID } });
    return buildFollowUpSettings(row);
  }

  async settingsForAdmin() {
    return { ...(await this.settings()), shipped: SHIPPED_SETTINGS };
  }

  /** His save. A number outside the allowed range is refused here, so the stored row is always one the code can obey. */
  async saveSettings(adminId: string, body: Partial<FollowUpSettings>) {
    const current = await this.settings();
    const next = buildFollowUpSettings({ ...current, ...body });
    if (body.minIntervalDays !== undefined || body.maxIntervalDays !== undefined) {
      const min = Number(body.minIntervalDays ?? current.minIntervalDays);
      const max = Number(body.maxIntervalDays ?? current.maxIntervalDays);
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 365 || max < min)
        throw new BadRequestException('المدة الأقصر لازم تكون ١ يوم على الأقل، والأطول ٣٦٥ يوم، والأطول أكبر من الأقصر.');
      next.minIntervalDays = min;
      next.maxIntervalDays = max;
    }
    const problem = intervalProblem(next.defaultIntervalDays, next);
    if (problem) throw new BadRequestException(problem);
    const saved = await this.prisma.followUpSettings.upsert({
      where: { id: FOLLOW_UP_SETTINGS_ID },
      create: { id: FOLLOW_UP_SETTINGS_ID, ...next, updatedBy: adminId },
      update: { ...next, updatedBy: adminId },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'FOLLOW_UP_SETTINGS_SAVED',
        entityType: 'FollowUpSettings',
        entityId: FOLLOW_UP_SETTINGS_ID,
        metadata: { platformAdminId: adminId, ...next },
      },
    });
    return buildFollowUpSettings(saved);
  }

  /** The booking, when the caller is a clinic that owns it. */
  private async clinicBooking(organizationId: string, branchId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        branchId: true,
        doctorId: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    if (!booking || booking.branchId !== branchId || booking.branchService.branch.organizationId !== organizationId)
      throw new NotFoundException('الحجز مش موجود في المكان ده.');
    return booking;
  }

  /**
   * The doctor's own rule: set, change or clear the follow-up of one visit. Only a visit that actually happened, and
   * only after the visit log or the patient's file is on, because a reminder nobody can read is a message for nothing.
   */
  async setForBooking(userId: string, bookingId: string, days: number | null, noteAr?: string | null) {
    await this.open();
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        branchId: true,
        doctorId: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    if (!booking) throw new NotFoundException('الحجز مش موجود.');
    if (booking.status !== 'COMPLETED') throw new BadRequestException('المتابعة بتتحدد بعد ما الزيارة تخلص.');
    if (days === null) return this.cancel(userId, bookingId, 'اتشالت من شاشة الدكتور');
    const settings = await this.settings();
    const problem = intervalProblem(days, settings);
    if (problem) throw new BadRequestException(problem);
    const visitAt = booking.confirmedStartAt ?? booking.preferredStartAt ?? new Date();
    const dueOn = dueDateFrom(visitAt, days);
    const saved = await this.prisma.visitFollowUp.upsert({
      where: { bookingId },
      create: {
        bookingId,
        organizationId: booking.branchService.branch.organizationId,
        branchId: booking.branchId,
        doctorId: booking.doctorId,
        intervalDays: days,
        dueOn,
        noteAr: noteAr?.trim().slice(0, 300) || null,
        createdByUserId: userId,
      },
      // A new date is a new reminder: the sent marker is cleared so the patient is told on the day the clinic chose.
      update: {
        intervalDays: days,
        dueOn,
        noteAr: noteAr?.trim().slice(0, 300) || null,
        cancelledAt: null,
        cancelledByUserId: null,
        cancelReason: null,
        sentAt: null,
        doctorId: booking.doctorId,
      },
      select: ROW,
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.USER,
        actorUserId: userId,
        action: 'VISIT_FOLLOW_UP_SET',
        entityType: 'VisitFollowUp',
        entityId: saved.id,
        metadata: { bookingId, days, dueOn: dueOn.toISOString().slice(0, 10) },
      },
    });
    return this.shape(saved);
  }

  async cancel(userId: string, bookingId: string, reason?: string | null) {
    await this.open();
    const row = await this.prisma.visitFollowUp.findUnique({ where: { bookingId }, select: { id: true } });
    if (!row) return { cancelled: false };
    await this.prisma.visitFollowUp.update({
      where: { bookingId },
      data: { cancelledAt: new Date(), cancelledByUserId: userId, cancelReason: reason?.slice(0, 300) ?? null },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.USER,
        actorUserId: userId,
        action: 'VISIT_FOLLOW_UP_CANCELLED',
        entityType: 'VisitFollowUp',
        entityId: row.id,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { bookingId },
      },
    });
    return { cancelled: true };
  }

  private shape(row: {
    id: string;
    bookingId: string;
    intervalDays: number;
    dueOn: Date;
    noteAr: string | null;
    sentAt: Date | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    booking: {
      publicReference: string;
      patientNameSnapshot: string;
      patientPhoneSnapshot: string;
      status: string;
      confirmedStartAt: Date | null;
      preferredStartAt: Date | null;
      branchService: { medicalService: { nameAr: string }; branch: { name: string; organization: { name: string } } };
    };
  }) {
    const visitAt = row.booking.confirmedStartAt ?? row.booking.preferredStartAt;
    return {
      id: row.id,
      bookingId: row.bookingId,
      intervalDays: row.intervalDays,
      dueOn: row.dueOn.toISOString().slice(0, 10),
      noteAr: row.noteAr,
      sentAt: row.sentAt,
      cancelledAt: row.cancelledAt,
      state: row.cancelledAt ? 'CANCELLED' : row.sentAt ? 'SENT' : 'SCHEDULED',
      reference: row.booking.publicReference,
      patientName: row.booking.patientNameSnapshot,
      patientPhone: row.booking.patientPhoneSnapshot,
      visitStatus: row.booking.status,
      visitAt,
      clinicName: row.booking.branchService.branch.organization.name,
      branchName: row.booking.branchService.branch.name,
      serviceName: row.booking.branchService.medicalService.nameAr,
    };
  }

  /** The clinic's door: the booking must belong to this clinic and branch before anything is written. */
  async setForClinic(
    userId: string,
    organizationId: string,
    branchId: string,
    bookingId: string,
    days: number | null,
    noteAr?: string | null,
  ) {
    await this.open();
    await this.clinicBooking(organizationId, branchId, bookingId);
    return this.setForBooking(userId, bookingId, days, noteAr);
  }

  /** One visit's follow-up, as the clinic's screen reads it. */
  async forBooking(organizationId: string, branchId: string, bookingId: string) {
    await this.open();
    await this.clinicBooking(organizationId, branchId, bookingId);
    const row = await this.prisma.visitFollowUp.findUnique({ where: { bookingId }, select: ROW });
    return row ? this.shape(row) : null;
  }

  /** The clinic's list, for the manager's screen: what is scheduled, what went out, what was cancelled. */
  async listForOrganization(organizationId: string, filter: 'scheduled' | 'sent' | 'cancelled' = 'scheduled') {
    await this.open();
    const where =
      filter === 'sent'
        ? { organizationId, sentAt: { not: null } }
        : filter === 'cancelled'
          ? { organizationId, cancelledAt: { not: null } }
          : { organizationId, sentAt: null, cancelledAt: null };
    const rows = await this.prisma.visitFollowUp.findMany({ where, orderBy: { dueOn: 'asc' }, take: 200, select: ROW });
    return { count: rows.length, items: rows.map((row) => this.shape(row)) };
  }

  /** His list: every follow-up, with the clinic and the day, so a reminder that did not go out is visible. */
  async adminList(query: { status?: string; organizationId?: string; page?: number } = {}) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const take = 50;
    const where =
      query.status === 'sent'
        ? { sentAt: { not: null }, cancelledAt: null }
        : query.status === 'cancelled'
          ? { cancelledAt: { not: null } }
          : query.status === 'all'
            ? {}
            : { sentAt: null, cancelledAt: null };
    const scoped = query.organizationId ? { ...where, organizationId: query.organizationId } : where;
    const [total, rows] = await Promise.all([
      this.prisma.visitFollowUp.count({ where: scoped }),
      this.prisma.visitFollowUp.findMany({ where: scoped, orderBy: { dueOn: 'asc' }, skip: (page - 1) * take, take, select: ROW }),
    ]);
    return { total, page, pageSize: take, items: rows.map((row) => this.shape(row)) };
  }

  /** He can move a reminder to another day or cancel it, from the panel, without a code change. */
  async adminUpdate(adminId: string, id: string, body: { intervalDays?: number | null; cancel?: boolean; reason?: string | null }) {
    const row = await this.prisma.visitFollowUp.findUnique({
      where: { id },
      select: { id: true, bookingId: true, intervalDays: true, booking: { select: { confirmedStartAt: true, preferredStartAt: true } } },
    });
    if (!row) throw new NotFoundException('التذكير مش موجود.');
    if (body.cancel) {
      await this.prisma.visitFollowUp.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: body.reason?.slice(0, 300) ?? 'اتلغى من لوحة الإدارة' },
      });
      await this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'VISIT_FOLLOW_UP_CANCELLED',
          entityType: 'VisitFollowUp',
          entityId: id,
          reason: body.reason?.slice(0, 500) ?? null,
          metadata: { platformAdminId: adminId, bookingId: row.bookingId },
        },
      });
      return { ok: true };
    }
    const settings = await this.settings();
    const days = body.intervalDays ?? row.intervalDays;
    const problem = intervalProblem(days, settings);
    if (problem) throw new BadRequestException(problem);
    const visitAt = row.booking.confirmedStartAt ?? row.booking.preferredStartAt ?? new Date();
    await this.prisma.visitFollowUp.update({
      where: { id },
      data: { intervalDays: days, dueOn: dueDateFrom(visitAt, days), sentAt: null, cancelledAt: null, cancelReason: null },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'VISIT_FOLLOW_UP_RESCHEDULED',
        entityType: 'VisitFollowUp',
        entityId: id,
        metadata: { platformAdminId: adminId, days },
      },
    });
    return { ok: true };
  }

  /**
   * One pass of the job: every reminder that came due today or earlier, was never sent and was never cancelled.
   *
   * A reminder with no browser subscribed costs one query and sends nothing, and stays unsent for the next pass: the
   * patient may still open their page and turn reminders on. It is marked sent only when at least one push went out,
   * which is what keeps "sent" honest in the panel's list.
   */
  async sendDue(now = new Date()): Promise<{ checked: number; sent: number; skipped: number }> {
    if (!(await this.features.isOn('VISIT_FOLLOW_UP'))) return { checked: 0, sent: 0, skipped: 0 };
    const today = new Date(`${cairoDayKey(now)}T00:00:00.000Z`);
    const due = await this.prisma.visitFollowUp.findMany({
      where: { dueOn: { lte: today }, sentAt: null, cancelledAt: null, booking: { status: 'COMPLETED' } },
      orderBy: { dueOn: 'asc' },
      take: 200,
      select: ROW,
    });
    if (!due.length) return { checked: 0, sent: 0, skipped: 0 };
    const settings = await this.settings();
    let sent = 0;
    for (const row of due) {
      const clinic = row.booking.branchService.branch.organization.name;
      const service = row.booking.branchService.medicalService.nameAr;
      const message = renderFollowUpMessage(settings, { clinic, service, days: row.intervalDays });
      const pushed = await this.push.sendCustom(row.bookingId, {
        title: message.title,
        body: row.noteAr ? `${message.body}\n${row.noteAr}` : message.body,
        tag: `follow-up-${row.booking.publicReference}`,
        url: FOLLOW_UP_URL,
      });
      if (pushed > 0) {
        await this.prisma.visitFollowUp.update({ where: { id: row.id }, data: { sentAt: new Date() } });
        sent += 1;
        this.logger.log(
          `follow-up sent booking=${row.booking.publicReference} devices=${pushed} due=${row.dueOn.toISOString().slice(0, 10)}`,
        );
      }
    }
    return { checked: due.length, sent, skipped: due.length - sent };
  }

  /** The doctor's own screen: only a visit that is his, and only his own reminders. */
  async setForDoctor(userId: string, bookingId: string, days: number | null, noteAr?: string | null) {
    const doctor = await this.prisma.doctorProfile.findFirst({ where: { userId }, select: { id: true } });
    if (!doctor) throw new NotFoundException('الحساب ده مش مربوط بملف طبيب.');
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { doctorId: true } });
    if (!booking) throw new NotFoundException('الحجز مش موجود.');
    if (booking.doctorId !== doctor.id) throw new BadRequestException('الزيارة دي مش ليك.');
    return this.setForBooking(userId, bookingId, days, noteAr);
  }

  /** «متابعات مرضاك»: his own, so he can see what he promised and take it back. */
  async listForDoctor(userId: string) {
    await this.open();
    const doctor = await this.prisma.doctorProfile.findFirst({ where: { userId }, select: { id: true } });
    if (!doctor) return { count: 0, items: [] };
    const rows = await this.prisma.visitFollowUp.findMany({
      where: { doctorId: doctor.id },
      orderBy: [{ cancelledAt: 'asc' }, { dueOn: 'asc' }],
      take: 100,
      select: ROW,
    });
    return { count: rows.length, items: rows.map((row) => this.shape(row)) };
  }
}
