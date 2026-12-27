import { BadRequestException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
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

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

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
          branch: { select: { name: true, organizationId: true, organization: { select: { name: true } } } },
        },
      },
    },
  },
} as const;

/**
 * «تذكير المتابعة»: a doctor says a visit needs a follow-up after a number of days, and the patient gets one free
 * browser reminder on that day.
 *
 * The row is the whole promise: one per visit, editable after the visit is closed, cancellable by the clinic, by the
 * patient or by the owner, and never sent twice for the same date. The job only asks "which rows are due and not
 * sent?", so a pass the free server slept through is caught up on the next one instead of being lost.
 *
 * Two switches, like every feature here: the platform's VISIT_FOLLOW_UP and the clinic's own `followUpsEnabled`.
 */
@Injectable()
export class VisitFollowUpsService {
  private readonly logger = new Logger('VisitFollowUps');

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
    private readonly push: PatientPushService,
  ) {}

  private async openForClinic(organizationId: string) {
    if (!(await this.features.isOn('VISIT_FOLLOW_UP')))
      throw new NotFoundException({ code: 'VISIT_FOLLOW_UP_OFF', message: 'تذكير المتابعة مقفول.' });
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { followUpsEnabled: true },
    });
    if (!organization?.followUpsEnabled)
      throw new NotFoundException({ code: 'VISIT_FOLLOW_UP_CLOSED_FOR_CLINIC', message: 'تذكير المتابعة مش مفتوح للمكان ده.' });
  }

  /** The panel's numbers and words, or the ones the code ships with when the owner has not written any. */
  async settings(): Promise<FollowUpSettings> {
    const row = await this.prisma.followUpSettings.findUnique({ where: { id: FOLLOW_UP_SETTINGS_ID } });
    return buildFollowUpSettings(row);
  }

  async settingsForAdmin() {
    return { ...(await this.settings()), shipped: SHIPPED_SETTINGS };
  }

  /** The owner's save. A number outside the allowed range is refused here, so the stored row is always one the code obeys. */
  async saveSettings(adminId: string, body: Partial<FollowUpSettings>) {
    const current = await this.settings();
    const min = Number(body.minIntervalDays ?? current.minIntervalDays);
    const max = Number(body.maxIntervalDays ?? current.maxIntervalDays);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 365 || max < min)
      throw new BadRequestException('المدة الأقصر لازم تكون ١ يوم على الأقل، والأطول ٣٦٥ يوم، والأطول أكبر من الأقصر.');
    const next = buildFollowUpSettings({ ...current, ...body, minIntervalDays: min, maxIntervalDays: max });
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
      visitAt: row.booking.confirmedStartAt ?? row.booking.preferredStartAt,
      clinicName: row.booking.branchService.branch.organization.name,
      branchName: row.booking.branchService.branch.name,
      serviceName: row.booking.branchService.medicalService.nameAr,
    };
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
   * Set, change or take off the follow-up of one visit. Only a visit that actually happened: a reminder about a visit
   * nobody attended is a message for nothing.
   */
  async set(userId: string, organizationId: string, branchId: string, bookingId: string, days: number | null, noteAr?: string | null) {
    await this.openForClinic(organizationId);
    const booking = await this.clinicBooking(organizationId, branchId, bookingId);
    if (days === null) return this.cancel(userId, organizationId, branchId, bookingId, 'اتشالت من شاشة العيادة');
    if (booking.status !== 'COMPLETED') throw new BadRequestException('المتابعة بتتحدد بعد ما الزيارة تخلص.');
    const settings = await this.settings();
    const problem = intervalProblem(days, settings);
    if (problem) throw new BadRequestException(problem);
    const visitAt = booking.confirmedStartAt ?? booking.preferredStartAt ?? new Date();
    const dueOn = dueDateFrom(visitAt, days);
    const saved = await this.prisma.visitFollowUp.upsert({
      where: { bookingId },
      create: {
        bookingId,
        organizationId,
        branchId,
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

  async cancel(userId: string, organizationId: string, branchId: string, bookingId: string, reason?: string | null) {
    await this.openForClinic(organizationId);
    await this.clinicBooking(organizationId, branchId, bookingId);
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

  /** One visit's follow-up, as the clinic's screen reads it. */
  async forBooking(organizationId: string, branchId: string, bookingId: string) {
    await this.openForClinic(organizationId);
    await this.clinicBooking(organizationId, branchId, bookingId);
    const row = await this.prisma.visitFollowUp.findUnique({ where: { bookingId }, select: ROW });
    return row ? this.shape(row) : null;
  }

  /** The clinic's list: what is scheduled, what went out, what was cancelled. */
  async listForOrganization(organizationId: string, branchId: string, filter: 'scheduled' | 'sent' | 'cancelled' = 'scheduled') {
    await this.openForClinic(organizationId);
    const scope = { organizationId, branchId };
    const where =
      filter === 'sent'
        ? { ...scope, sentAt: { not: null } }
        : filter === 'cancelled'
          ? { ...scope, cancelledAt: { not: null } }
          : { ...scope, sentAt: null, cancelledAt: null };
    const rows = await this.prisma.visitFollowUp.findMany({ where, orderBy: { dueOn: 'asc' }, take: 200, select: ROW });
    return { count: rows.length, items: rows.map((row) => this.shape(row)) };
  }

  /** The owner's list: every follow-up, with the clinic and the day, so a reminder that did not go out is visible. */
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

  /** The owner moves a reminder to another day or cancels it, from the panel, without a code change. */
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
   * patient may still open their page and turn reminders on. It is marked sent only when a push actually went out, which
   * is what keeps «اتبعت» honest in the panel's list.
   */
  async sendDue(now = new Date()): Promise<{ checked: number; sent: number; skipped: number }> {
    if (!(await this.features.isOn('VISIT_FOLLOW_UP'))) return { checked: 0, sent: 0, skipped: 0 };
    const today = new Date(`${cairoDayKey(now)}T00:00:00.000Z`);
    const due = await this.prisma.visitFollowUp.findMany({
      where: {
        dueOn: { lte: today },
        sentAt: null,
        cancelledAt: null,
        booking: { status: 'COMPLETED' },
        // The clinic's own switch, read in the same query: closing it stops that clinic's reminders too.
        organizationId: { in: await this.openClinics() },
      },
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
      const pushed = await this.push.sendMessage(row.bookingId, {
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

  /** The clinics that have the feature open, so a clinic the owner closed stops sending at once. */
  private async openClinics(): Promise<string[]> {
    const rows = await this.prisma.organization.findMany({ where: { followUpsEnabled: true }, select: { id: true }, take: 5000 });
    return rows.map((row) => row.id);
  }

  /** The patient's own view of their reminder: the day and the clinic, with the pair the page already asked for. */
  async forPatient(reference: string, token: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    const row = await this.prisma.visitFollowUp.findUnique({ where: { bookingId: booking.id }, select: ROW });
    if (!row || row.cancelledAt) return null;
    return {
      dueOn: row.dueOn.toISOString().slice(0, 10),
      intervalDays: row.intervalDays,
      noteAr: row.noteAr,
      sentAt: row.sentAt,
      clinicName: row.booking.branchService.branch.organization.name,
      serviceName: row.booking.branchService.medicalService.nameAr,
    };
  }

  /** The patient takes the reminder off. Their own visit, their own code, and the row stays as the record. */
  async cancelForPatient(reference: string, token: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    const row = await this.prisma.visitFollowUp.findUnique({ where: { bookingId: booking.id }, select: { id: true, cancelledAt: true } });
    if (!row || row.cancelledAt) return { cancelled: false };
    await this.prisma.visitFollowUp.update({
      where: { bookingId: booking.id },
      data: { cancelledAt: new Date(), cancelReason: 'المريض لغى التذكير من صفحته' },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.SYSTEM,
        action: 'VISIT_FOLLOW_UP_CANCELLED',
        entityType: 'VisitFollowUp',
        entityId: row.id,
        metadata: { by: 'PATIENT_PAGE', reference },
      },
    });
    return { cancelled: true };
  }

  /** The booking, only if the caller holds its management code. The same check the manage page makes. */
  private async managed(reference: string, token: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { publicReference: reference },
      select: {
        id: true,
        manageTokenHash: true,
        manageTokenExpiresAt: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    if (!booking || booking.manageTokenExpiresAt <= new Date())
      throw new UnauthorizedException({
        code: 'BOOKING_MANAGE_CREDENTIALS_INVALID',
        message: 'Invalid or expired booking management credentials',
      });
    const candidate = Buffer.from(hash(token), 'hex');
    const stored = Buffer.from(booking.manageTokenHash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored))
      throw new UnauthorizedException({
        code: 'BOOKING_MANAGE_CREDENTIALS_INVALID',
        message: 'Invalid or expired booking management credentials',
      });
    return booking;
  }
}
