import { buildAnalytics } from './booking-analytics';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';
import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { BookingMode, BookingStatus, Prisma } from '../generated/prisma/client';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto, PublicBookingMode, PublicPaymentMethod } from './create-booking.dto';
import { normalizePhone } from './phone';
import { OtpService, otpRequired } from '../messaging/otp.service';
import { assertTransition } from './booking.state';
import { PaymentsService } from '../payments/payments.service';
import { getRateStore } from '../common/rate-limit';
import { SERVICE_HOUR_WINDOW_MS, serviceHourKey } from './booking-abuse.guard';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const DAY_MS = 24 * 60 * 60 * 1000;
const CANCELLABLE: BookingStatus[] = [BookingStatus.PENDING, BookingStatus.CONFIRMED];
export const MAX_ACTIVE_BOOKINGS_PER_PHONE = 5;
export const MAX_BOOKINGS_PER_PHONE_PER_HOUR = 5;
export const PENDING_REQUEST_TTL_MS = 48 * 60 * 60 * 1000;

/** Management token stays valid until 7 days after the appointment (at least 7 days from now). */
export function computeManageTokenExpiry(now: Date, appointmentAt?: Date | null): Date {
  const base = Math.max(now.getTime(), appointmentAt ? appointmentAt.getTime() : 0);
  return new Date(base + 7 * DAY_MS);
}
/** A pending request expires 48h after creation, or at the preferred time if that comes first. */
export function computePendingExpiry(now: Date, preferredStartAt?: Date | null): Date {
  const ttl = now.getTime() + PENDING_REQUEST_TTL_MS;
  return new Date(preferredStartAt ? Math.min(ttl, preferredStartAt.getTime()) : ttl);
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);
  constructor(private readonly prisma: PrismaService, private readonly otp: OtpService, private readonly payments: PaymentsService) {}

  async create(input: CreateBookingDto & { idempotencyKey: string; clientTier?: string }, staff = false) {
    const phone = normalizePhone(input.patientPhone);
    const existing = await this.prisma.booking.findUnique({
      where: { patientPhoneSnapshot_idempotencyKey: { patientPhoneSnapshot: phone, idempotencyKey: input.idempotencyKey } },
      select: { id: true, publicReference: true, status: true, mode: true },
    });
    if (existing) return { ...existing, replayed: true };
    if (input.mode === PublicBookingMode.DIRECT && !input.slotId) throw new BadRequestException('DIRECT booking requires slotId');
    if (input.mode === PublicBookingMode.REQUEST && input.slotId) throw new BadRequestException('REQUEST booking cannot reserve a slot');
    if (input.mode === PublicBookingMode.REQUEST && !input.preferredStartAt) throw new BadRequestException('REQUEST booking requires preferredStartAt');
    if (input.preferredStartAt && new Date(input.preferredStartAt).getTime() <= Date.now()) throw new BadRequestException('preferredStartAt must be in the future');

    const manageToken = randomBytes(32).toString('base64url');
    const manageTokenHash = hash(manageToken);
    const now = new Date();
    const preferredAt = input.preferredStartAt ? new Date(input.preferredStartAt) : null;
    const publicReference = `MTB-${randomBytes(5).toString('hex').toUpperCase()}`;
    try {
      let manageTokenExpiresAt = computeManageTokenExpiry(now, preferredAt);
      const created = await this.prisma.$transaction(async (tx) => {
        // Serialize per-phone limit checks so parallel requests cannot bypass them.
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${phone}))`);
        if (otpRequired() && !staff) await this.otp.consume(tx, phone, input.verificationToken);
        const [active, recent] = await Promise.all([
          tx.booking.count({ where: { patientPhoneSnapshot: phone, status: { in: CANCELLABLE } } }),
          tx.booking.count({ where: { patientPhoneSnapshot: phone, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
        ]);
        if (active >= MAX_ACTIVE_BOOKINGS_PER_PHONE || recent >= MAX_BOOKINGS_PER_PHONE_PER_HOUR) throw new HttpException('Too many bookings for this phone number; contact the clinic directly', HttpStatus.TOO_MANY_REQUESTS);
        const service = await tx.branchService.findUnique({
          where: { id: input.branchServiceId },
          select: { id: true, branchId: true, isActive: true, bookingMode: true, acceptsOnlinePayment: true, price: true, priceVerifiedAt: true, doctor: { select: { verification: true } }, branch: { select: { isActive: true, organizationId: true, organization: { select: { verificationStatus: true } } } } },
        });
        if (!service || !service.isActive || !service.branch.isActive || service.branch.organization.verificationStatus !== 'VERIFIED' || (service.doctor && service.doctor.verification !== 'VERIFIED')) throw new NotFoundException('Service is not available for public booking');
        if (service.bookingMode === 'CONTACT_ONLY') throw new BadRequestException('This service does not accept online bookings');
        if (service.bookingMode !== (input.mode as unknown as BookingMode)) throw new BadRequestException(`This service accepts ${service.bookingMode} bookings only`);

        const wantsOnline = input.paymentMethod === 'ONLINE';
        if (wantsOnline && !this.payments.canPayOnline(service, (await this.payments.organizationsWithOnline([service.branch.organizationId])).has(service.branch.organizationId))) throw new BadRequestException({ code: 'ONLINE_PAYMENT_UNAVAILABLE', message: 'Online payment is not available for this service. Choose cash at the clinic.' });
        let slot: { id: string; startsAt: Date; endsAt: Date } | null = null;
        if (input.mode === PublicBookingMode.DIRECT) {
          const allocated = await tx.$queryRaw<Array<{ id: string; starts_at: Date; ends_at: Date }>>(Prisma.sql`
            UPDATE availability_slots SET booked_count = booked_count + 1
            WHERE id = ${input.slotId}::uuid AND branch_service_id = ${input.branchServiceId}::uuid
              AND status = 'OPEN' AND starts_at > NOW() AND booked_count < capacity
            RETURNING id, starts_at, ends_at`);
          if (allocated.length !== 1) throw new ConflictException('Selected time is no longer available');
          slot = { id: allocated[0].id, startsAt: allocated[0].starts_at, endsAt: allocated[0].ends_at };
          manageTokenExpiresAt = computeManageTokenExpiry(now, slot.startsAt);
        }
        const booking = await tx.booking.create({
          data: {
            publicReference, patientNameSnapshot: input.patientName.trim(), patientPhoneSnapshot: phone,
            branchId: service.branchId, branchServiceId: service.id, slotId: slot?.id,
            status: input.mode === PublicBookingMode.DIRECT ? BookingStatus.CONFIRMED : BookingStatus.PENDING,
            mode: input.mode as unknown as BookingMode, source: staff ? 'PHONE' : 'WEBSITE', paymentMethod: wantsOnline ? 'ONLINE' : 'CASH_AT_CLINIC',
            preferredStartAt: input.preferredStartAt ? new Date(input.preferredStartAt) : undefined,
            confirmedStartAt: slot?.startsAt, confirmedEndAt: slot?.endsAt,
            operationalNote: input.operationalNote?.trim(), idempotencyKey: input.idempotencyKey,
            manageTokenHash, manageTokenExpiresAt,
            expiresAt: input.mode === PublicBookingMode.REQUEST ? computePendingExpiry(now, preferredAt) : undefined,
          }, select: { id: true, publicReference: true, status: true, mode: true },
        });
        await tx.bookingEvent.create({ data: { bookingId: booking.id, eventType: 'BOOKING_CREATED', newStatus: booking.status, metadata: { source: staff ? 'STAFF_PHONE' : 'PUBLIC_WEB', bookingMode: booking.mode } } });
        await tx.auditLog.create({ data: { action: 'BOOKING_CREATED', entityType: 'BOOKING', entityId: booking.id, actorType: 'SYSTEM', metadata: { source: 'PUBLIC_WEB', clientTier: staff ? 'STAFF' : input.clientTier ?? 'UNKNOWN' } } });
        await tx.notificationOutbox.create({ data: { eventKey: `booking-created:${booking.id}`, eventType: 'BOOKING_CREATED', aggregateType: 'BOOKING', aggregateId: booking.id, payload: { bookingId: booking.id, publicReference: booking.publicReference } } });
        return booking;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 });
      // One-time secret: only the original HTTPS response receives it; only its hash is persisted.
      let payment: Awaited<ReturnType<PaymentsService['startOnlinePayment']>> | undefined;
      if (input.paymentMethod === 'ONLINE') {
        try { payment = await this.payments.startOnlinePayment(created.id); }
        catch (e) { await this.cancelInternal(created.id, null, 'Online payment could not be started').catch(() => undefined); throw e; }
      }
      // Only a booking that really took a slot fills this bucket, so the per-service ceiling can never be used to
      // lock real patients out of a clinic: it counts bookings created, not attempts.
      if (!staff) await getRateStore((m) => console.warn(m)).hit(serviceHourKey(input.branchServiceId), SERVICE_HOUR_WINDOW_MS);
      return { ...created, paymentMethod: input.paymentMethod === 'ONLINE' ? 'ONLINE' : 'CASH_AT_CLINIC', payment, manageToken, manageTokenExpiresAt: manageTokenExpiresAt.toISOString(), replayed: false };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const replay = await this.prisma.booking.findUnique({ where: { patientPhoneSnapshot_idempotencyKey: { patientPhoneSnapshot: phone, idempotencyKey: input.idempotencyKey } }, select: { id: true, publicReference: true, status: true, mode: true } });
        if (replay) return { ...replay, replayed: true };
      }
      throw error;
    }
  }

  async confirm(organizationId: string, branchId: string, bookingId: string, slotId: string, actorUserId: string, reason?: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
      if (current.status !== BookingStatus.PENDING || current.mode !== BookingMode.REQUEST) throw new ConflictException('Only pending request bookings can be confirmed');
      const slot = await this.allocateSlot(tx, current.branchServiceId, slotId);
      const changed = await tx.booking.updateMany({ where: { id: bookingId, status: BookingStatus.PENDING, slotId: null }, data: { status: BookingStatus.CONFIRMED, slotId: slot.id, confirmedStartAt: slot.startsAt, confirmedEndAt: slot.endsAt, expiresAt: null, manageTokenExpiresAt: computeManageTokenExpiry(new Date(), slot.startsAt) } });
      if (changed.count !== 1) throw new ConflictException('Booking changed concurrently; reload and retry');
      await this.recordTransition(tx, bookingId, actorUserId, 'BOOKING_CONFIRMED', BookingStatus.PENDING, BookingStatus.CONFIRMED, reason, { slotId: slot.id });
      await this.enqueue(tx, bookingId, 'BOOKING_CONFIRMED');
      return { id: bookingId, status: BookingStatus.CONFIRMED, confirmedStartAt: slot.startsAt, confirmedEndAt: slot.endsAt };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 });
  }

  /** Reception books a patient who phoned or walked in. Same rules and limits as the public form, minus the phone code (the patient is in front of staff or on the phone). */
  async createForStaff(organizationId: string, branchId: string, input: { branchServiceId: string; slotId: string; patientName: string; patientPhone: string; idempotencyKey: string }) {
    const svc = await this.prisma.branchService.findFirst({ where: { id: input.branchServiceId, branchId, isActive: true, branch: { organizationId } }, select: { id: true } });
    if (!svc) throw new NotFoundException('Service not found in this branch');
    return this.create({ ...input, mode: PublicBookingMode.DIRECT, paymentMethod: PublicPaymentMethod.CASH_AT_CLINIC } as CreateBookingDto & { idempotencyKey: string }, true);
  }

  /** Reception or doctor closes a confirmed visit as attended or missed. Feeds the no-show numbers in the reports. */
  async closeVisit(organizationId: string, branchId: string, bookingId: string, outcome: 'COMPLETED' | 'NO_SHOW', actorUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
      if (current.status !== BookingStatus.CONFIRMED && current.status !== BookingStatus.CHECKED_IN) throw new ConflictException('Only confirmed bookings can be closed');
      if (current.confirmedStartAt && current.confirmedStartAt.getTime() > Date.now() + 3_600_000) throw new ConflictException('Visit has not started yet');
      const to = outcome === 'COMPLETED' ? BookingStatus.COMPLETED : BookingStatus.NO_SHOW;
      const changed = await tx.booking.updateMany({ where: { id: bookingId, status: current.status }, data: { status: to } });
      if (changed.count !== 1) throw new ConflictException('Booking changed concurrently; reload and retry');
      await this.recordTransition(tx, bookingId, actorUserId, outcome === 'COMPLETED' ? 'BOOKING_COMPLETED' : 'BOOKING_NO_SHOW', current.status, to);
      return { id: bookingId, status: to };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 });
  }

  async cancelForStaff(organizationId: string, branchId: string, bookingId: string, actorUserId: string, reason?: string) {
    return this.cancelInternal(bookingId, actorUserId, reason, { organizationId, branchId });
  }

  async reschedule(organizationId: string, branchId: string, bookingId: string, slotId: string, actorUserId: string, reason?: string) {
    return this.rescheduleInternal(bookingId, slotId, actorUserId, reason, { organizationId, branchId });
  }

  /** Patient moves their own confirmed booking by link. Allowed until CHANGE_CUTOFF_HOURS (default 2) before the visit; after that they must call the clinic. */
  async reschedulePublic(reference: string, token: string, slotId: string) {
    const booking = await this.findPublicManaged(reference, token);
    await this.assertBeforeCutoff(booking);
    return this.rescheduleInternal(booking.id, slotId, null, 'Rescheduled by patient using secure management link');
  }

  private async assertBeforeCutoff(booking: { confirmedStartAt: Date | null; branchServiceId: string }) {
    if (!booking.confirmedStartAt) return;
    const hours = Number(process.env.CHANGE_CUTOFF_HOURS ?? 2);
    if (booking.confirmedStartAt.getTime() - Date.now() >= hours * 3_600_000) return;
    const svc = await this.prisma.branchService.findUnique({ where: { id: booking.branchServiceId }, select: { branch: { select: { phone: true } } } });
    throw new ConflictException({ code: 'TOO_LATE_TO_CHANGE', message: `Changes online close ${hours} hours before the visit. Please call the clinic.`, clinicPhone: svc?.branch.phone ?? null });
  }

  private async rescheduleInternal(bookingId: string, slotId: string, actorUserId: string | null, reason?: string, scope?: { organizationId: string; branchId: string }) {
    return this.prisma.$transaction(async (tx) => {
      const current = scope ? await this.getScopedBooking(tx, scope.organizationId, scope.branchId, bookingId) : await tx.booking.findUnique({ where: { id: bookingId } });
      if (!current) throw new NotFoundException('Booking not found');
      if (current.status !== BookingStatus.CONFIRMED) throw new ConflictException('Only confirmed bookings can be rescheduled');
      if (!current.slotId) throw new ConflictException('Booking has no allocated slot');
      if (current.slotId === slotId) throw new BadRequestException('New slot must differ from the current slot');
      const next = await this.allocateSlot(tx, current.branchServiceId, slotId);
      const changed = await tx.booking.updateMany({ where: { id: bookingId, status: current.status, slotId: current.slotId }, data: { slotId: next.id, confirmedStartAt: next.startsAt, confirmedEndAt: next.endsAt, status: BookingStatus.CONFIRMED, manageTokenExpiresAt: computeManageTokenExpiry(new Date(), next.startsAt) } });
      if (changed.count !== 1) throw new ConflictException('Booking changed concurrently; reload and retry');
      await this.releaseSlot(tx, current.slotId);
      await this.recordTransition(tx, bookingId, actorUserId, 'BOOKING_RESCHEDULED', current.status, BookingStatus.CONFIRMED, reason, { oldSlotId: current.slotId, newSlotId: next.id, previousStartAt: current.confirmedStartAt?.toISOString() ?? null });
      await this.enqueue(tx, bookingId, 'BOOKING_RESCHEDULED');
      return { id: bookingId, status: BookingStatus.CONFIRMED, confirmedStartAt: next.startsAt, confirmedEndAt: next.endsAt };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 });
  }

  async lookupPublic(reference: string, token: string) {
    const booking = await this.findPublicManaged(reference, token);
    const svc = await this.prisma.branchService.findUnique({ where: { id: booking.branchServiceId }, select: { id: true, price: true, currency: true, medicalService: { select: { nameAr: true } }, branch: { select: { name: true, phone: true, addressLine: true } }, doctor: { select: { fullName: true } } } });
    const payment = await this.payments.summaryFor(booking.id);
    const history = await this.publicHistory(booking.id);
    return { paymentMethod: booking.paymentMethod, payment, branchServiceId: booking.branchServiceId, service: svc && { id: svc.id, name: svc.medicalService.nameAr, doctorName: svc.doctor?.fullName ?? null, clinicName: svc.branch.name, clinicPhone: svc.branch.phone, address: svc.branch.addressLine, price: svc.price === null ? null : Number(svc.price), currency: svc.currency }, history, publicReference: booking.publicReference, status: booking.status, mode: booking.mode, createdAt: booking.createdAt, confirmedStartAt: booking.confirmedStartAt, confirmedEndAt: booking.confirmedEndAt, preferredStartAt: booking.preferredStartAt, cancellationReason: booking.cancellationReason };
  }

  /**
   * What happened to the booking, oldest first, for the patient's status page: created, confirmed, moved, cancelled,
   * completed. Internal bookkeeping (a reissued token) is left out, and nothing here identifies the patient.
   */
  private async publicHistory(bookingId: string) {
    const KIND: Record<string, string> = { BOOKING_CREATED: 'created', BOOKING_CONFIRMED: 'confirmed', BOOKING_RESCHEDULED: 'rescheduled', BOOKING_CANCELLED: 'cancelled', BOOKING_COMPLETED: 'completed', BOOKING_NO_SHOW: 'no_show', BOOKING_EXPIRED: 'expired' };
    const events = await this.prisma.bookingEvent.findMany({ where: { bookingId, eventType: { in: Object.keys(KIND) } }, orderBy: { createdAt: 'asc' }, take: 50, select: { eventType: true, createdAt: true, reason: true, metadata: true } });
    return events.map((e) => ({ kind: KIND[e.eventType], at: e.createdAt, previousStartAt: (e.metadata as { previousStartAt?: string } | null)?.previousStartAt ?? null, note: e.reason ?? null }));
  }

  async cancelPublic(reference: string, token: string, reason?: string) {
    const booking = await this.findPublicManaged(reference, token);
    if (booking.status === BookingStatus.CONFIRMED) await this.assertBeforeCutoff(booking);
    return this.cancelInternal(booking.id, null, reason ?? 'إلغاء من صفحة متابعة الحجز');
  }

  /** Online bookings whose payment was not completed within the hold time are cancelled so the slot frees up. */
  async expireUnpaidOnline(now = new Date()): Promise<number> {
    const due = await this.prisma.payment.findMany({ where: { status: { in: ['PENDING', 'FAILED'] }, expiresAt: { lt: now }, booking: { paymentMethod: 'ONLINE', status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] } } }, select: { bookingId: true }, take: 100 });
    let n = 0;
    for (const bookingId of [...new Set(due.map((d) => d.bookingId))]) {
      const paid = await this.prisma.payment.count({ where: { bookingId, status: 'PAID' } });
      if (paid) continue;
      try { await this.cancelInternal(bookingId, null, 'Online payment not completed in time'); n++; } catch (e) { this.logger.warn(`unpaid expiry skipped ${bookingId}: ${(e as Error).message}`); }
    }
    return n;
  }

  /** Expire stale PENDING requests. Returns number expired. Safe to run concurrently. */
  async expireStalePending(now = new Date()): Promise<number> {
    const stale = await this.prisma.booking.findMany({ where: { status: BookingStatus.PENDING, expiresAt: { lte: now } }, select: { id: true }, take: 200 });
    let n = 0;
    for (const { id } of stale) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const changed = await tx.booking.updateMany({ where: { id, status: BookingStatus.PENDING, expiresAt: { lte: now } }, data: { status: BookingStatus.EXPIRED } });
          if (changed.count !== 1) return;
          await this.recordTransition(tx, id, null, 'BOOKING_EXPIRED', BookingStatus.PENDING, BookingStatus.EXPIRED, 'Request not handled in time');
          await this.enqueue(tx, id, 'BOOKING_EXPIRED');
          n += 1;
        });
      } catch (e) { this.logger.warn(`expire failed for ${id}: ${(e as Error).message}`); }
    }
    return n;
  }

  /** Staff listing. DOCTOR members only see bookings of services assigned to their own doctor profile. */
  async listForStaff(organizationId: string, branchId: string, user: { id: string; memberships: Array<{ organizationId: string; branchId: string | null; role: string }> }, q: { status?: string; from?: string; to?: string; limit?: number }) {
    const roles = user.memberships.filter((m) => m.organizationId === organizationId && (m.branchId === null || m.branchId === branchId)).map((m) => m.role);
    const doctorOnly = roles.includes('DOCTOR') && !roles.some((r) => ['OWNER', 'MANAGER', 'RECEPTION'].includes(r));
    if (q.status && !(q.status in BookingStatus)) throw new BadRequestException('Unknown status');
    // A plain date is read as a Cairo day boundary: 'to' covers the whole day instead of midnight.
    const dayOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    const from = q.from ? (dayOnly(q.from) ? localDateTimeToUtc(q.from, '00:00') : new Date(q.from)) : undefined;
    const to = q.to ? (dayOnly(q.to) ? new Date(localDateTimeToUtc(q.to, '00:00').getTime() + 86_400_000 - 1) : new Date(q.to)) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw new BadRequestException('Invalid date');
    const take = Math.min(Math.max(Number.isFinite(q.limit) ? Math.trunc(q.limit as number) : 50, 1), 200);
    const rows = await this.prisma.booking.findMany({
      where: {
        branchId, branchService: { branch: { organizationId }, ...(doctorOnly ? { doctor: { userId: user.id } } : {}) },
        ...(q.status ? { status: q.status as BookingStatus } : {}),
        ...(from || to ? { OR: [{ confirmedStartAt: { gte: from, lte: to } }, { confirmedStartAt: null, preferredStartAt: { gte: from, lte: to } }] } : {}),
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { createdAt: 'desc' }], take,
      select: { id: true, publicReference: true, patientNameSnapshot: true, patientPhoneSnapshot: true, status: true, mode: true, preferredStartAt: true, confirmedStartAt: true, confirmedEndAt: true, operationalNote: true, createdAt: true, branchServiceId: true, paymentMethod: true, payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, amountCents: true, currency: true } } },
    });
    return { count: rows.length, bookings: rows.map(({ payments, ...b }) => ({ ...b, payment: payments[0] ?? null })) };
  }

  /**
   * One day (Cairo calendar day) of bookings with counts and full details.
   * Scope: one branch, a whole clinic, or (platform admin) everything. A doctor-only member sees only their own patients.
   * Every view is written to the audit log with counts only, never patient data.
   */
  async dayReport(scope: { organizationId?: string; branchId?: string; doctorUserId?: string }, date: string, actor: { type: 'USER' | 'ADMIN'; id: string }) {
    const d = parseLocalDate(date); const start = localDateTimeToUtc(date, '00:00'); const end = localDateTimeToUtc(addDays(d, 1).toISOString().slice(0, 10), '00:00');
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        branchService: { ...(scope.organizationId ? { branch: { organizationId: scope.organizationId } } : {}), ...(scope.doctorUserId ? { doctor: { userId: scope.doctorUserId } } : {}) },
        OR: [{ confirmedStartAt: { gte: start, lt: end } }, { confirmedStartAt: null, preferredStartAt: { gte: start, lt: end } }],
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { preferredStartAt: 'asc' }, { createdAt: 'asc' }], take: 1000,
      select: {
        id: true, publicReference: true, patientNameSnapshot: true, patientPhoneSnapshot: true, status: true, mode: true, source: true, preferredStartAt: true, confirmedStartAt: true, confirmedEndAt: true,
        operationalNote: true, cancellationReason: true, createdAt: true, paymentMethod: true,
        payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, amountCents: true, currency: true, destination: true } },
        branchService: { select: { branch: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } }, price: true, currency: true, medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true } } } },
      },
    });
    const ACTIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'];
    const byStatus: Record<string, number> = {}; const patients = new Set<string>(); const byBranch = new Map<string, { branchId: string; branch: string; clinic: string; bookings: number }>();
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (ACTIVE.includes(r.status)) {
        patients.add(r.patientPhoneSnapshot);
        const br = r.branchService.branch; const b = byBranch.get(br.id) ?? { branchId: br.id, branch: br.name, clinic: br.organization.name, bookings: 0 }; b.bookings++; byBranch.set(br.id, b);
      }
    }
    await this.prisma.auditLog.create({ data: { action: 'BOOKINGS_DAY_VIEWED', entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM', entityId: scope.branchId ?? scope.organizationId ?? 'all', actorType: actor.type, actorUserId: actor.type === 'USER' ? actor.id : null, metadata: { date, bookings: rows.length, ...(actor.type === 'ADMIN' ? { adminId: actor.id } : {}) } } });
    const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, bookings: 0 }));
    for (const r of rows) { if (!ACTIVE.includes(r.status)) continue; const at = (r.confirmedStartAt ?? r.preferredStartAt) as Date | null; if (at) hours[Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(at))].bookings++; }
    return {
      date, timeZone: 'Africa/Cairo', truncated: rows.length === 1000, hours,
      totals: { bookings: rows.length, activeBookings: ACTIVE.reduce((n, k) => n + (byStatus[k] ?? 0), 0), distinctPatients: patients.size, byStatus },
      byBranch: [...byBranch.values()],
      bookings: rows.map(({ payments, branchService, ...b }) => ({ ...b, branch: { id: branchService.branch.id, name: branchService.branch.name }, clinic: branchService.branch.organization, service: branchService.medicalService.nameAr, doctor: branchService.doctor?.fullName ?? null, price: branchService.price, currency: branchService.currency, payment: payments[0] ?? null })),
    };
  }

  /** Statistics and a simple forecast. Aggregates only: no names or phones are returned. Same scope rules as dayReport. */
  async analytics(scope: { organizationId?: string; branchId?: string; doctorUserId?: string }, daysIn: number | undefined, actor: { type: 'USER' | 'ADMIN'; id: string }, rangeIn?: { from?: string; to?: string }) {
    const isKey = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
    let range: { from: string; to: string } | undefined;
    if (isKey(rangeIn?.from) && isKey(rangeIn?.to)) {
      const a = rangeIn!.from!; const b = rangeIn!.to!;
      const lo = a <= b ? a : b; const hi = a <= b ? b : a;
      const span = Math.round((Date.parse(`${hi}T12:00:00Z`) - Date.parse(`${lo}T12:00:00Z`)) / 86400_000) + 1;
      if (span <= 366) range = { from: lo, to: hi };
    }
    const days = range
      ? Math.max(1, Math.round((Date.parse(`${range.to}T12:00:00Z`) - Date.parse(`${range.from}T12:00:00Z`)) / 86400_000) + 1)
      : Math.min(Math.max(Number.isFinite(daysIn) ? Math.trunc(daysIn as number) : 30, 14), 90);
    // Fetch wide enough around the range for the trend and the 4-week forecast to still have their history.
    const from = range ? new Date(Date.parse(`${range.from}T00:00:00Z`) - 35 * 86400_000) : new Date(Date.now() - (Math.max(days, 28) + 8) * 86400_000);
    const to = range ? new Date(Date.parse(`${range.to}T23:59:59Z`) + 9 * 86400_000) : new Date(Date.now() + 9 * 86400_000);
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        branchService: { ...(scope.organizationId ? { branch: { organizationId: scope.organizationId } } : {}), ...(scope.doctorUserId ? { doctor: { userId: scope.doctorUserId } } : {}) },
        OR: [{ confirmedStartAt: { gte: from, lte: to } }, { confirmedStartAt: null, preferredStartAt: { gte: from, lte: to } }],
      },
      take: 20000, select: { status: true, confirmedStartAt: true, preferredStartAt: true, createdAt: true, patientPhoneSnapshot: true, branchService: { select: { medicalService: { select: { nameAr: true } } } } },
    });
    const out = buildAnalytics(rows.map((r) => ({ status: r.status, at: (r.confirmedStartAt ?? r.preferredStartAt) as Date, service: r.branchService.medicalService.nameAr, phone: r.patientPhoneSnapshot, createdAt: r.createdAt })), days, new Date(), range);
    await this.prisma.auditLog.create({ data: { action: 'ANALYTICS_VIEWED', entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM', entityId: scope.branchId ?? scope.organizationId ?? 'all', actorType: actor.type, actorUserId: actor.type === 'USER' ? actor.id : null, metadata: range ? { from: range.from, to: range.to } : { days } } });
    return out;
  }

  /** Clinic owner or manager turns online payment on or off for one service. Needs a verified price. */
  async setOnlinePayment(organizationId: string, branchId: string, serviceId: string, enabled: boolean, actorUserId: string) {
    const svc = await this.prisma.branchService.findFirst({ where: { id: serviceId, branchId, branch: { organizationId } }, select: { id: true, price: true, priceVerifiedAt: true } });
    if (!svc) throw new NotFoundException('Service not found');
    if (enabled && (svc.price === null || !svc.priceVerifiedAt)) throw new BadRequestException('Set and verify the price before enabling online payment');
    await this.prisma.$transaction([
      this.prisma.branchService.update({ where: { id: serviceId }, data: { acceptsOnlinePayment: enabled } }),
      this.prisma.auditLog.create({ data: { action: 'ONLINE_PAYMENT_SETTING_CHANGED', entityType: 'BRANCH_SERVICE', entityId: serviceId, actorType: 'USER', actorUserId, metadata: { enabled } } }),
    ]);
    return { id: serviceId, acceptsOnlinePayment: enabled };
  }

  /** Staff-only: issue a fresh management token (old one stops working) when the patient lost it. */
  async reissueManageToken(organizationId: string, branchId: string, bookingId: string, actorUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
      if (!CANCELLABLE.includes(current.status)) throw new ConflictException('Token can only be reissued for active bookings');
      const manageToken = randomBytes(32).toString('base64url');
      const expires = computeManageTokenExpiry(new Date(), current.confirmedStartAt ?? current.preferredStartAt);
      await tx.booking.update({ where: { id: bookingId }, data: { manageTokenHash: hash(manageToken), manageTokenExpiresAt: expires } });
      await this.recordTransition(tx, bookingId, actorUserId, 'MANAGE_TOKEN_REISSUED', current.status, current.status);
      return { id: bookingId, publicReference: current.publicReference, manageToken, manageTokenExpiresAt: expires.toISOString() };
    });
  }

  private async cancelInternal(bookingId: string, actorUserId: string | null, reason?: string, scope?: { organizationId: string; branchId: string }) {
    return this.prisma.$transaction(async (tx) => {
      const current = scope ? await this.getScopedBooking(tx, scope.organizationId, scope.branchId, bookingId) : await tx.booking.findUnique({ where: { id: bookingId } });
      if (!current) throw new NotFoundException('Booking not found');
      if (!CANCELLABLE.includes(current.status)) throw new ConflictException(`Booking in ${current.status} status cannot be cancelled`);
      const changed = await tx.booking.updateMany({ where: { id: bookingId, status: current.status, slotId: current.slotId }, data: { status: BookingStatus.CANCELLED, cancellationReason: reason?.trim() || 'Cancelled' } });
      if (changed.count !== 1) throw new ConflictException('Booking changed concurrently; reload and retry');
      if (current.slotId) await this.releaseSlot(tx, current.slotId);
      await this.payments.onBookingCancelled(tx, bookingId);
      await this.recordTransition(tx, bookingId, actorUserId, 'BOOKING_CANCELLED', current.status, BookingStatus.CANCELLED, reason, { releasedSlotId: current.slotId });
      await this.enqueue(tx, bookingId, 'BOOKING_CANCELLED');
      return { id: bookingId, status: BookingStatus.CANCELLED };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 });
  }

  private async getScopedBooking(tx: Prisma.TransactionClient, organizationId: string, branchId: string, bookingId: string) {
    const booking = await tx.booking.findFirst({ where: { id: bookingId, branchId, branchService: { branch: { organizationId } } } });
    if (!booking) throw new NotFoundException('Booking not found in this organization branch');
    return booking;
  }

  private async allocateSlot(tx: Prisma.TransactionClient, branchServiceId: string, slotId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; starts_at: Date; ends_at: Date }>>(Prisma.sql`
      UPDATE availability_slots SET booked_count = booked_count + 1
      WHERE id = ${slotId}::uuid AND branch_service_id = ${branchServiceId}::uuid
        AND status = 'OPEN' AND starts_at > NOW() AND booked_count < capacity
      RETURNING id, starts_at, ends_at`);
    if (rows.length !== 1) throw new ConflictException('Selected time is no longer available');
    return { id: rows[0].id, startsAt: rows[0].starts_at, endsAt: rows[0].ends_at };
  }

  private async releaseSlot(tx: Prisma.TransactionClient, slotId: string) {
    const released = await tx.$executeRaw(Prisma.sql`UPDATE availability_slots SET booked_count = booked_count - 1 WHERE id = ${slotId}::uuid AND booked_count > 0`);
    if (released !== 1) throw new ConflictException('Slot capacity could not be released safely');
  }

  private async recordTransition(tx: Prisma.TransactionClient, bookingId: string, actorUserId: string | null, eventType: string, oldStatus: BookingStatus, newStatus: BookingStatus, reason?: string, metadata?: Prisma.InputJsonValue) {
    if (oldStatus !== newStatus) assertTransition(oldStatus, newStatus); // same-status events (reschedule, token reissue) are not transitions
    await tx.bookingEvent.create({ data: { bookingId, actorUserId, eventType, oldStatus, newStatus, reason: reason?.trim(), metadata } });
    await tx.auditLog.create({ data: { actorUserId, actorType: actorUserId ? 'USER' : 'SYSTEM', action: eventType, entityType: 'BOOKING', entityId: bookingId, reason: reason?.trim(), metadata } });
  }

  private async enqueue(tx: Prisma.TransactionClient, bookingId: string, eventType: string) {
    await tx.notificationOutbox.create({ data: { eventKey: `${eventType.toLowerCase()}:${bookingId}:${randomBytes(4).toString('hex')}`, eventType, aggregateType: 'BOOKING', aggregateId: bookingId, payload: { bookingId } } });
  }

  private async findPublicManaged(reference: string, token: string) {
    const booking = await this.prisma.booking.findUnique({ where: { publicReference: reference } });
    if (!booking || booking.manageTokenExpiresAt <= new Date()) throw new UnauthorizedException('Invalid or expired booking management credentials');
    const candidate = Buffer.from(hash(token), 'hex');
    const stored = Buffer.from(booking.manageTokenHash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored)) throw new UnauthorizedException('Invalid or expired booking management credentials');
    return booking;
  }
}
