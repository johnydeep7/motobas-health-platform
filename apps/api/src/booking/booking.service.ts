import { buildAnalytics } from './booking-analytics';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditActorType, BookingMode, BookingSource, BookingStatus, Prisma } from '../generated/prisma/client';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto, PublicBookingMode, PublicPaymentMethod } from './create-booking.dto';
import { isDeliverablePhone, normalizePhone } from './phone';
import { OtpService, otpRequired } from '../messaging/otp.service';
import { OutboxDispatcher } from '../messaging/outbox.dispatcher';
import { assertTransition } from './booking.state';
import { ON_BOARD, buildQueue } from './queue-state';
import { PaymentsService } from '../payments/payments.service';
import { getRateStore } from '../common/rate-limit';
import { sqlTable } from '../common/db-schema';
import { SERVICE_HOUR_WINDOW_MS, serviceHourKey } from './booking-abuse.guard';
import { BOOKING_CONSENT_SHA256, BOOKING_CONSENT_TEXT, BOOKING_CONSENT_VERSION, bookingNotice } from './booking-consent';
import { AdminBookingPushService } from '../admin-alerts/admin-booking-push.service';
import { cairoDayStart } from '../directory/open-now';
import { cairoDayKey } from '../directory/directory.constants';
import { liveHoldSeatsSql } from '../common/slot-holds';
import { FeaturesService } from '../growth/features.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { BookingCodesService, type IssuedCode } from '../booking-codes/booking-codes.service';
import { cancelCutoffHours, lateCancelReason } from '../common/cancel-window';
import { birthDateKey, isPatientGender, parseBirthDate } from './patient-details';
import { isTestPatient } from '../common/test-patients';
import { publicBookingWhere } from '../common/public-booking';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const DAY_MS = 24 * 60 * 60 * 1000;
// How far ahead a patient may ask for a date. The slot generator only offers the coming weeks, so a request further
// out than this is either a typo or someone parking a date in the clinic's lists.
const MAX_PREFERRED_DAYS = 60;
/**
 * How long a freed slot is kept for the person at the front of that day's waiting list. Long enough for the clinic to
 * reach them and for them to say yes, short enough that a patient who asked for the day is not kept waiting all
 * afternoon: after this the time goes back to everyone, and their request stays in the clinic's list like any other.
 */
export const WAITLIST_HOLD_MS = 15 * 60_000;
const CANCELLABLE: BookingStatus[] = [BookingStatus.PENDING, BookingStatus.CONFIRMED];
/** Statuses that still hold the appointment time, so the booking cannot be deleted before it is cancelled. */
const HOLDING_SLOT: BookingStatus[] = [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];
/** Matches no row. Used when a doctor-only member has no doctor profile yet: they see nothing, never the clinic's book. */
const NO_DOCTOR = '00000000-0000-0000-0000-000000000000';

/** The latest payment of a booking, in the shape every booking list returns it. */
const LATEST_PAYMENT_SELECT = {
  orderBy: { createdAt: 'desc' },
  take: 1,
  select: { status: true, amountCents: true, currency: true, destination: true },
} as const;

/** The name a review is shown under: the first name and the first letter of the next, never the whole name. */
function reviewLabel(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'مريض';
  const first = parts[0].slice(0, 40);
  const initial = parts[1] ? ` ${parts[1][0]}.` : '';
  return `${first}${initial}`.slice(0, 120);
}

/** A plain date is read as a Cairo day boundary: 'to' covers the whole day instead of midnight. */
function dateRange(q: { from?: string; to?: string }) {
  const dayOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = q.from ? (dayOnly(q.from) ? localDateTimeToUtc(q.from, '00:00') : new Date(q.from)) : undefined;
  const to = q.to ? (dayOnly(q.to) ? new Date(localDateTimeToUtc(q.to, '00:00').getTime() + 86_400_000 - 1) : new Date(q.to)) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())))
    throw new BadRequestException({ code: 'BOOKING_INVALID_DATE', message: 'Invalid date' });
  return { from, to };
}

/** A booking list page: 50 rows by default, never more than 200. */
function pageSize(limit?: number) {
  return Math.min(Math.max(Number.isFinite(limit) ? Math.trunc(limit as number) : 50, 1), 200);
}

/** Bookings whose appointment time falls in the range, whether that time is confirmed or still a preference. */
function inRange(from?: Date, to?: Date): Prisma.BookingWhereInput {
  return from || to
    ? { OR: [{ confirmedStartAt: { gte: from, lte: to } }, { confirmedStartAt: null, preferredStartAt: { gte: from, lte: to } }] }
    : {};
}

/** What an erased booking is left with: the appointment stays for the clinic, the person does not. */
export const ERASED_NAME = 'محذوف';

/** The price a patient reads is a promise: one rule, in common/patient-price, shared with every other page. */
import { priceForPatient, priceIsUnverified } from '../common/patient-price';
import { serviceIsBookable } from '../common/bookable-service';

export { priceForPatient, priceIsUnverified };
/**
 * A phone placeholder that fits the 20-character column, is unique per booking so the (phone, idempotency key)
 * constraint stays satisfied, and can never be dialled or messaged: it starts with X and carries no digits.
 */
export function erasedPhone(bookingId: string): string {
  return `X${bookingId.replace(/-/g, '').slice(0, 12)}`;
}

export const MAX_ACTIVE_BOOKINGS_PER_PHONE = 5;
export const MAX_BOOKINGS_PER_PHONE_PER_HOUR = 5;
export const PENDING_REQUEST_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * A public booking is only created after the patient has been shown the notice and agreed to it. The version has to be
 * the one the page showed, not just any string: the record then names the exact text that was agreed to, and a page
 * holding an older text is told to show the current one instead of recording an agreement to words nobody read.
 * Staff phone bookings skip this: a person took the booking, the patient never saw the page.
 */
function assertBookingConsent(accepted?: boolean, version?: string) {
  if (accepted !== true)
    throw new BadRequestException({
      code: 'CONSENT_REQUIRED',
      message: 'The patient must agree to the booking notice before the booking is created',
    });
  if (version !== BOOKING_CONSENT_VERSION)
    throw new BadRequestException({
      code: 'CONSENT_VERSION_MISMATCH',
      message: 'The booking notice has changed; show the current text and ask again',
      currentVersion: BOOKING_CONSENT_VERSION,
    });
}

/** Management token stays valid until 7 days after the appointment (at least 7 days from now). */
export function computeManageTokenExpiry(now: Date, appointmentAt?: Date | null): Date {
  const base = Math.max(now.getTime(), appointmentAt ? appointmentAt.getTime() : 0);
  return new Date(base + 7 * DAY_MS);
}
/** A pending request expires 48h after creation, or at the preferred time if that comes first. */
export function computePendingExpiry(now: Date, preferredStartAt?: Date | null, ttlMs: number = PENDING_REQUEST_TTL_MS): Date {
  const ttl = now.getTime() + ttlMs;
  return new Date(preferredStartAt ? Math.min(ttl, preferredStartAt.getTime()) : ttl);
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly payments: PaymentsService,
    private readonly outbox: OutboxDispatcher,
    private readonly bookingPush: AdminBookingPushService,
    private readonly features: FeaturesService,
    private readonly codes: BookingCodesService,
    private readonly rules: PlatformRulesService,
  ) {}

  async create(
    input: CreateBookingDto & { idempotencyKey: string; clientTier?: string; clientApp?: string },
    staff = false,
    staffActorUserId?: string,
  ) {
    // Which client took the booking. The app says so itself, the site says so itself, and a client that says nothing is
    // recorded as unknown rather than guessed as the site: an app booking counted as a web booking makes the funnel lie
    // about where the visits come from. A staff phone booking is PHONE whatever the client sent.
    const declaredSource = input.clientApp === 'mobile' ? 'APP' : input.clientApp === 'web' ? 'WEBSITE' : 'UNKNOWN';
    const source: BookingSource = staff ? 'PHONE' : declaredSource;
    const phone = normalizePhone(input.patientPhone);
    const existing = await this.prisma.booking.findUnique({
      where: { patientPhoneSnapshot_idempotencyKey: { patientPhoneSnapshot: phone, idempotencyKey: input.idempotencyKey } },
      select: { id: true, publicReference: true, status: true, mode: true },
    });
    if (existing) return { ...existing, replayed: true };
    if (input.mode === PublicBookingMode.DIRECT && !input.slotId)
      throw new BadRequestException({ code: 'BOOKING_SLOT_REQUIRED', message: 'DIRECT booking requires slotId' });
    if (input.mode === PublicBookingMode.REQUEST && input.slotId)
      throw new BadRequestException({ code: 'BOOKING_SLOT_NOT_ALLOWED', message: 'REQUEST booking cannot reserve a slot' });
    if (input.mode === PublicBookingMode.REQUEST && !input.preferredStartAt)
      throw new BadRequestException({ code: 'BOOKING_PREFERRED_TIME_REQUIRED', message: 'REQUEST booking requires preferredStartAt' });
    if (input.preferredStartAt && new Date(input.preferredStartAt).getTime() <= Date.now())
      throw new BadRequestException({ code: 'BOOKING_PREFERRED_TIME_PAST', message: 'preferredStartAt must be in the future' });
    // A request is a date the clinic will look at, not a reservation held open for years: without a ceiling a single
    // caller can put 2031 into every list, report and reminder the clinic reads.
    if (input.preferredStartAt && new Date(input.preferredStartAt).getTime() > Date.now() + MAX_PREFERRED_DAYS * DAY_MS)
      throw new BadRequestException({
        code: 'BOOKING_PREFERRED_TIME_TOO_FAR',
        message: `preferredStartAt must be within ${MAX_PREFERRED_DAYS} days`,
        days: MAX_PREFERRED_DAYS,
      });
    if (staff) {
      // On the phone the patient never sees the page, so reception records the agreement instead. A phone booking
      // without that record is refused rather than quietly stored with no evidence of what the patient agreed to.
      if ((input as CreateBookingDto & { consentAttested?: boolean }).consentAttested !== true)
        throw new BadRequestException({
          code: 'CONSENT_REQUIRED',
          message: 'The staff member must record that the patient agreed to the booking notice',
        });
    } else assertBookingConsent(input.consentAccepted, input.consentVersion);

    const manageToken = randomBytes(32).toString('base64url');
    const manageTokenHash = hash(manageToken);
    const now = new Date();
    const preferredAt = input.preferredStartAt ? new Date(input.preferredStartAt) : null;
    const publicReference = `MTB-${randomBytes(5).toString('hex').toUpperCase()}`;
    try {
      let manageTokenExpiresAt = computeManageTokenExpiry(now, preferredAt);
      // Read once, before the transaction: the two new fields are written only while the owner's switch is open, and a
      // feature read has no business holding a transaction connection open while a patient waits.
      const birthFacts = await this.birthFactsOpen();
      // «كود واتساب»: the switch and its words are read once, before the transaction, so a patient's booking never holds
      // a connection open while three settings rows are fetched. Closed, nothing below runs and the booking is exactly
      // the booking this endpoint made before the feature existed.
      const codesOpen = !staff && (await this.codes.isOpen());
      const codeSettings = codesOpen ? await this.codes.settings() : null;
      // «قواعد المنصة»: the limits and the request lifetime are the owner's numbers, read once before the transaction
      // for the same reason as everything else above: a patient's booking never holds a connection while settings load.
      const rules = await this.rules.get();
      let verification: IssuedCode | null = null;
      const created = await this.prisma.$transaction(
        async (tx) => {
          // Serialize per-phone limit checks so parallel requests cannot bypass them.
          await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${phone}))`);
          if (otpRequired() && !staff) await this.otp.consume(tx, phone, input.verificationToken);
          const [active, recent] = await Promise.all([
            tx.booking.count({ where: { patientPhoneSnapshot: phone, status: { in: CANCELLABLE } } }),
            tx.booking.count({ where: { patientPhoneSnapshot: phone, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
          ]);
          if (active >= rules.maxActiveBookingsPerPhone || recent >= rules.maxBookingsPerPhonePerHour)
            throw new HttpException(
              {
                statusCode: HttpStatus.TOO_MANY_REQUESTS,
                code: 'BOOKING_TOO_MANY_FOR_PHONE',
                message: 'Too many bookings for this phone number; contact the clinic directly',
              },
              HttpStatus.TOO_MANY_REQUESTS,
            );
          const service = await tx.branchService.findUnique({
            where: { id: input.branchServiceId },
            select: {
              id: true,
              branchId: true,
              doctorId: true,
              isActive: true,
              bookingMode: true,
              acceptsOnlinePayment: true,
              price: true,
              priceVerifiedAt: true,
              medicalService: { select: { isActive: true, nameAr: true } },
              doctor: { select: { verification: true } },
              branch: {
                select: {
                  isActive: true,
                  name: true,
                  phone: true,
                  organizationId: true,
                  organization: { select: { verificationStatus: true, name: true } },
                },
              },
            },
          });
          if (!service || !serviceIsBookable(service))
            throw new NotFoundException({ code: 'BOOKING_SERVICE_UNAVAILABLE', message: 'Service is not available for public booking' });
          if (service.bookingMode === 'CONTACT_ONLY')
            throw new BadRequestException({
              code: 'BOOKING_SERVICE_CONTACT_ONLY',
              message: 'This service does not accept online bookings',
            });
          if (service.bookingMode !== (input.mode as unknown as BookingMode))
            throw new BadRequestException({
              code: 'BOOKING_SERVICE_MODE_ONLY',
              message: `This service accepts ${service.bookingMode} bookings only`,
              mode: service.bookingMode,
            });

          const wantsOnline = input.paymentMethod === 'ONLINE';
          if (
            wantsOnline &&
            !this.payments.canPayOnline(
              service,
              (await this.payments.organizationsWithOnline([service.branch.organizationId])).has(service.branch.organizationId),
            )
          )
            throw new BadRequestException({
              code: 'ONLINE_PAYMENT_UNAVAILABLE',
              message: 'Online payment is not available for this service. Choose cash at the clinic.',
            });
          let slot: { id: string; startsAt: Date; endsAt: Date } | null = null;
          if (input.mode === PublicBookingMode.DIRECT) {
            // A seat a live hold is keeping for someone else is not this patient's to take, so the count the guard
            // compares is bookings plus holds. The hold's own deadline is part of the test, which is why a hold that ran
            // out stops keeping its seat even if nothing has swept it yet.
            const allocated = await tx.$queryRaw<Array<{ id: string; starts_at: Date; ends_at: Date }>>(Prisma.sql`
            UPDATE ${Prisma.raw(sqlTable('availability_slots'))} s SET booked_count = booked_count + 1
            WHERE s.id = ${input.slotId}::uuid AND s.branch_service_id = ${input.branchServiceId}::uuid
              AND s.status = 'OPEN' AND s.starts_at > NOW()
              AND s.booked_count + ${Prisma.raw(liveHoldSeatsSql('s', sqlTable('slot_holds')))} < s.capacity
            RETURNING s.id, s.starts_at, s.ends_at`);
            if (allocated.length !== 1)
              throw new ConflictException({ code: 'BOOKING_SLOT_TAKEN', message: 'Selected time is no longer available' });
            slot = { id: allocated[0].id, startsAt: allocated[0].starts_at, endsAt: allocated[0].ends_at };
            manageTokenExpiresAt = computeManageTokenExpiry(now, slot.startsAt);
          }
          // A returning patient is the same person. One patient record per phone is found (or made) here and every
          // booking from that number points at it, so the clinic's lists and the reports show one patient rather than a
          // new row per visit. The advisory lock taken above already serialises two bookings of the same number, so this
          // cannot create a second record for one phone.
          const patientProfileId = await this.patientProfileFor(tx, phone, input.patientName.trim());
          const booking = await tx.booking.create({
            data: {
              publicReference,
              patientProfileId,
              patientNameSnapshot: input.patientName.trim(),
              patientPhoneSnapshot: phone,
              // Written only when the patient or the desk actually gave them; otherwise the booking stays «غير محدد» in
              // the reports instead of carrying a guessed age.
              patientBirthDate: birthFacts ? (this.birthDateOrThrow(input.patientBirthDate) ?? undefined) : undefined,
              patientGender: birthFacts ? input.patientGender : undefined,
              branchId: service.branchId,
              branchServiceId: service.id,
              slotId: slot?.id,
              // The doctor the service is set to, captured now: a later change to the service does not rewrite who the
              // patient was booked with.
              doctorId: service.doctorId,
              status: input.mode === PublicBookingMode.DIRECT ? BookingStatus.CONFIRMED : BookingStatus.PENDING,
              mode: input.mode as unknown as BookingMode,
              source,
              paymentMethod: wantsOnline ? 'ONLINE' : 'CASH_AT_CLINIC',
              preferredStartAt: input.preferredStartAt ? new Date(input.preferredStartAt) : undefined,
              confirmedStartAt: slot?.startsAt,
              confirmedEndAt: slot?.endsAt,
              operationalNote: input.operationalNote?.trim(),
              idempotencyKey: input.idempotencyKey,
              manageTokenHash,
              manageTokenExpiresAt,
              expiresAt:
                input.mode === PublicBookingMode.REQUEST
                  ? computePendingExpiry(now, preferredAt, rules.pendingRequestTtlHours * 60 * 60 * 1000)
                  : undefined,
            },
            select: { id: true, publicReference: true, status: true, mode: true },
          });
          await tx.bookingEvent.create({
            data: {
              bookingId: booking.id,
              eventType: 'BOOKING_CREATED',
              newStatus: booking.status,
              metadata: {
                source: staff ? 'STAFF_PHONE' : `PUBLIC_${declaredSource}`,
                bookingMode: booking.mode,
                ...(staff ? {} : { consentVersion: BOOKING_CONSENT_VERSION }),
              },
            },
          });
          // The agreement goes in with the booking, in the same transaction: a booking that exists always carries the
          // notice the patient agreed to, and a booking that fails leaves no half-written consent behind.
          await tx.bookingConsent.create({
            data: {
              bookingId: booking.id,
              version: BOOKING_CONSENT_VERSION,
              textAr: BOOKING_CONSENT_TEXT,
              textSha256: BOOKING_CONSENT_SHA256,
              channel: staff ? 'PHONE' : 'WEBSITE',
              attestedByUserId: staff ? (staffActorUserId ?? null) : null,
            },
          });
          // The code the patient will send to the clinic's WhatsApp. Written here rather than after the commit, so the
          // digits in the answer always belong to a booking that really exists.
          if (codesOpen && codeSettings)
            verification = await this.codes.issueInTransaction(
              tx,
              {
                bookingId: booking.id,
                publicReference: booking.publicReference,
                patientName: input.patientName.trim(),
                clinic: service.branch.organization.name,
                branch: service.branch.name,
                service: service.medicalService.nameAr,
                when: slot?.startsAt ?? (input.preferredStartAt ? new Date(input.preferredStartAt) : null),
                branchPhone: service.branch.phone ?? null,
              },
              codeSettings,
            );
          await tx.auditLog.create({
            data: {
              action: 'BOOKING_CREATED',
              entityType: 'BOOKING',
              entityId: booking.id,
              actorType: 'SYSTEM',
              metadata: {
                source: staff ? 'STAFF_PHONE' : `PUBLIC_${declaredSource}`,
                clientApp: input.clientApp ?? null,
                clientTier: staff ? 'STAFF' : (input.clientTier ?? 'UNKNOWN'),
              },
            },
          });
          await tx.notificationOutbox.create({
            data: {
              eventKey: `booking-created:${booking.id}`,
              eventType: 'BOOKING_CREATED',
              aggregateType: 'BOOKING',
              aggregateId: booking.id,
              payload: { bookingId: booking.id, publicReference: booking.publicReference },
            },
          });
          return booking;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
      );
      // The clinic's bell is fed from the outbox row this transaction just wrote. Without this the row waits for the
      // dispatcher's next 30 second tick, so a receptionist heard about a booking up to half a minute late.
      this.outbox.kick();
      // The owner's phone, told that a booking exists. Deliberately not awaited: the booking is committed and its answer
      // is already on the way, so a slow or broken push service cannot add a millisecond to it or fail it. The call only
      // schedules the alert; the sending happens after this request is done.
      this.bookingPush.notifyCreated(created.id);
      // One-time secret: only the original HTTPS response receives it; only its hash is persisted.
      let payment: Awaited<ReturnType<PaymentsService['startOnlinePayment']>> | undefined;
      if (input.paymentMethod === 'ONLINE') {
        try {
          payment = await this.payments.startOnlinePayment(created.id);
        } catch (e) {
          await this.cancelInternal(created.id, null, 'Online payment could not be started').catch(() => undefined);
          throw e;
        }
      }
      // Only a booking that really took a slot fills this bucket, so the per-service ceiling can never be used to
      // lock real patients out of a clinic: it counts bookings created, not attempts.
      if (!staff) await getRateStore((m) => console.warn(m)).hit(serviceHourKey(input.branchServiceId), SERVICE_HOUR_WINDOW_MS);
      return {
        ...created,
        paymentMethod: input.paymentMethod === 'ONLINE' ? 'ONLINE' : 'CASH_AT_CLINIC',
        payment,
        manageToken,
        manageTokenExpiresAt: manageTokenExpiresAt.toISOString(),
        replayed: false,
        // Absent entirely while the switch is closed, so a client that does not know the feature exists sees the same
        // answer it always saw.
        ...(verification ? { verification } : {}),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const replay = await this.prisma.booking.findUnique({
          where: { patientPhoneSnapshot_idempotencyKey: { patientPhoneSnapshot: phone, idempotencyKey: input.idempotencyKey } },
          select: { id: true, publicReference: true, status: true, mode: true },
        });
        if (replay) return { ...replay, replayed: true };
      }
      throw error;
    }
  }

  async confirm(organizationId: string, branchId: string, bookingId: string, slotId: string, actorUserId: string, reason?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
        if (current.status !== BookingStatus.PENDING || current.mode !== BookingMode.REQUEST)
          throw new ConflictException({
            code: 'BOOKING_ONLY_PENDING_CONFIRMABLE',
            message: 'Only pending request bookings can be confirmed',
          });
        // A booking that was handed a freed slot has that slot kept for it. Confirming it is the patient taking the offer,
        // so the kept time becomes the booking's own seat in the same transaction: the hold goes, the booking takes it.
        await this.releaseHolds(tx, bookingId, 'CONFIRMED');
        const slot = await this.allocateSlot(tx, current.branchServiceId, slotId);
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: BookingStatus.PENDING, slotId: null },
          data: {
            status: BookingStatus.CONFIRMED,
            slotId: slot.id,
            confirmedStartAt: slot.startsAt,
            confirmedEndAt: slot.endsAt,
            expiresAt: null,
            manageTokenExpiresAt: computeManageTokenExpiry(new Date(), slot.startsAt),
          },
        });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'BOOKING_CONCURRENT_CHANGE', message: 'Booking changed concurrently; reload and retry' });
        await this.recordTransition(
          tx,
          bookingId,
          actorUserId,
          'BOOKING_CONFIRMED',
          BookingStatus.PENDING,
          BookingStatus.CONFIRMED,
          reason,
          { slotId: slot.id },
        );
        await this.enqueue(tx, bookingId, 'BOOKING_CONFIRMED');
        return { id: bookingId, status: BookingStatus.CONFIRMED, confirmedStartAt: slot.startsAt, confirmedEndAt: slot.endsAt };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  /** Reception books a patient who phoned or walked in. Same rules and limits as the public form, minus the phone code (the patient is in front of staff or on the phone). */
  async createForStaff(
    organizationId: string,
    branchId: string,
    input: {
      branchServiceId: string;
      slotId: string;
      patientName: string;
      patientPhone: string;
      idempotencyKey: string;
      consentAttested?: boolean;
    },
    actorUserId?: string,
  ) {
    const svc = await this.prisma.branchService.findFirst({
      where: { id: input.branchServiceId, branchId, isActive: true, branch: { organizationId } },
      select: { id: true },
    });
    if (!svc) throw new NotFoundException({ code: 'BOOKING_SERVICE_NOT_IN_BRANCH', message: 'Service not found in this branch' });
    return this.create(
      { ...input, mode: PublicBookingMode.DIRECT, paymentMethod: PublicPaymentMethod.CASH_AT_CLINIC } as CreateBookingDto & {
        idempotencyKey: string;
      },
      true,
      actorUserId,
    );
  }

  /** Reception or doctor closes a confirmed visit as attended or missed. Feeds the no-show numbers in the reports. */
  async closeVisit(organizationId: string, branchId: string, bookingId: string, outcome: 'COMPLETED' | 'NO_SHOW', actorUserId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
        if (current.status !== BookingStatus.CONFIRMED && current.status !== BookingStatus.CHECKED_IN)
          throw new ConflictException({ code: 'BOOKING_ONLY_CONFIRMED_CLOSABLE', message: 'Only confirmed bookings can be closed' });
        if (current.confirmedStartAt && current.confirmedStartAt.getTime() > Date.now() + 3_600_000)
          throw new ConflictException({ code: 'BOOKING_VISIT_NOT_STARTED', message: 'Visit has not started yet' });
        const to = outcome === 'COMPLETED' ? BookingStatus.COMPLETED : BookingStatus.NO_SHOW;
        const changed = await tx.booking.updateMany({ where: { id: bookingId, status: current.status }, data: { status: to } });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'BOOKING_CONCURRENT_CHANGE', message: 'Booking changed concurrently; reload and retry' });
        await this.recordTransition(
          tx,
          bookingId,
          actorUserId,
          outcome === 'COMPLETED' ? 'BOOKING_COMPLETED' : 'BOOKING_NO_SHOW',
          current.status,
          to,
        );
        return { id: bookingId, status: to };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  /**
   * Reception marks the patient as arrived. The state machine allows CONFIRMED -> CHECKED_IN and nothing else, so a
   * cancelled or expired booking cannot be walked back into the waiting room. Pressing it twice is not an error: the
   * second press simply reports the status that is already there.
   */
  async checkIn(organizationId: string, branchId: string, bookingId: string, actorUserId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
        if (current.status === BookingStatus.CHECKED_IN) return { id: bookingId, status: current.status };
        if (current.status !== BookingStatus.CONFIRMED)
          throw new ConflictException({ code: 'BOOKING_ONLY_CONFIRMED_CHECKIN', message: 'Only a confirmed booking can be checked in' });
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: BookingStatus.CONFIRMED },
          data: { status: BookingStatus.CHECKED_IN },
        });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'BOOKING_CONCURRENT_CHANGE', message: 'Booking changed concurrently; reload and retry' });
        await this.recordTransition(tx, bookingId, actorUserId, 'BOOKING_CHECKED_IN', current.status, BookingStatus.CHECKED_IN);
        return { id: bookingId, status: BookingStatus.CHECKED_IN };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  async cancelForStaff(organizationId: string, branchId: string, bookingId: string, actorUserId: string, reason?: string) {
    return this.cancelInternal(bookingId, actorUserId, reason, { organizationId, branchId });
  }

  async reschedule(organizationId: string, branchId: string, bookingId: string, slotId: string, actorUserId: string, reason?: string) {
    return this.rescheduleInternal(bookingId, slotId, actorUserId, reason, { organizationId, branchId });
  }

  /**
   * Reception moves a visit to another doctor of the same branch. The appointment, its slot and its service stay where
   * they are; only the doctor on the booking changes, the booking's own history records it, and the doctor's page
   * follows from there. Refused when the other doctor already has a patient at that exact time.
   */
  async reassignDoctor(organizationId: string, branchId: string, bookingId: string, doctorId: string | null, actorUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, branchId, branchService: { branch: { organizationId } } },
        select: { id: true, doctorId: true, status: true, confirmedStartAt: true, patientNameSnapshot: true },
      });
      if (!booking)
        throw new NotFoundException({ code: 'BOOKING_NOT_IN_BRANCH', message: 'Booking not found in this organization branch' });
      if (booking.doctorId === doctorId) return { id: booking.id, doctorId, unchanged: true };
      let doctorName: string | null = null;
      if (doctorId) {
        const doctor = await tx.doctorProfile.findFirst({
          where: { id: doctorId, organizationLinks: { some: { branchId, isActive: true } } },
          select: { id: true, fullName: true },
        });
        if (!doctor)
          throw new BadRequestException({ code: 'BOOKING_DOCTOR_NOT_IN_BRANCH', message: 'This doctor does not work in this branch' });
        doctorName = doctor.fullName;
        if (booking.confirmedStartAt) {
          const clash = await tx.booking.count({
            where: {
              doctorId,
              confirmedStartAt: booking.confirmedStartAt,
              status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
              id: { not: booking.id },
            },
          });
          if (clash)
            throw new ConflictException({ code: 'BOOKING_DOCTOR_BUSY', message: 'This doctor already has a patient at that time' });
        }
      }
      const updated = await tx.booking.update({ where: { id: booking.id }, data: { doctorId }, select: { id: true, doctorId: true } });
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          eventType: 'BOOKING_DOCTOR_ASSIGNED',
          oldStatus: booking.status,
          newStatus: booking.status,
          actorUserId,
          metadata: { previousDoctorId: booking.doctorId, doctorId },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: AuditActorType.USER,
          action: 'BOOKING_DOCTOR_ASSIGNED',
          entityType: 'BOOKING',
          entityId: booking.id,
          metadata: { previousDoctorId: booking.doctorId, doctorId },
        },
      });
      return { ...updated, doctorName, unchanged: false };
    });
  }

  /**
   * Patient moves their own confirmed booking by link, inside the clinic's window (two hours unless the clinic set its
   * own). After that they call the clinic, and the server is what says so, not the screen.
   */
  async reschedulePublic(reference: string, token: string, slotId: string) {
    const booking = await this.findPublicManaged(reference, token);
    await this.assertBeforeCutoff(booking);
    return this.rescheduleInternal(booking.id, slotId, null, 'Rescheduled by patient using secure management link');
  }

  /**
   * The clinic's cancellation window, as the patient's page needs it: how many hours it is, when it closes for this
   * booking, and whether the patient can still cancel right now. The page shows the reason before the button, and the
   * cancel endpoint enforces the same window again — the screen is never the rule.
   */
  private async cancelWindow(booking: { confirmedStartAt: Date | null; status: BookingStatus; branchServiceId: string }) {
    const svc = await this.prisma.branchService.findUnique({
      where: { id: booking.branchServiceId },
      select: { branch: { select: { phone: true, organization: { select: { cancelCutoffHours: true } } } } },
    });
    const hours = cancelCutoffHours(svc?.branch.organization.cancelCutoffHours ?? null, (await this.rules.get()).defaultCancelCutoffHours);
    const phone = svc?.branch.phone ?? null;
    // A request the clinic has not confirmed yet is not an appointment: withdrawing it is always allowed, and it frees
    // the time the request was holding.
    if (booking.status !== BookingStatus.CONFIRMED || !booking.confirmedStartAt) {
      return { cutoffHours: hours, closesAt: null, canCancel: CANCELLABLE.includes(booking.status), reasonAr: null, clinicPhone: phone };
    }
    const closesAt = new Date(booking.confirmedStartAt.getTime() - hours * 3_600_000);
    const canCancel = Date.now() < closesAt.getTime();
    return {
      cutoffHours: hours,
      closesAt: closesAt.toISOString(),
      canCancel,
      reasonAr: canCancel ? null : lateCancelReason(hours, phone),
      clinicPhone: phone,
    };
  }

  /** The refusal, in Arabic, with the clinic's number when it has one. Used by the endpoint and by the page. */
  private async assertBeforeCutoff(booking: { confirmedStartAt: Date | null; branchServiceId: string }) {
    if (!booking.confirmedStartAt) return;
    const svc = await this.prisma.branchService.findUnique({
      where: { id: booking.branchServiceId },
      select: { branch: { select: { phone: true, organization: { select: { cancelCutoffHours: true } } } } },
    });
    const hours = cancelCutoffHours(svc?.branch.organization.cancelCutoffHours ?? null, (await this.rules.get()).defaultCancelCutoffHours);
    if (booking.confirmedStartAt.getTime() - Date.now() >= hours * 3_600_000) return;
    const phone = svc?.branch.phone ?? null;
    throw new ConflictException({
      code: 'TOO_LATE_TO_CHANGE',
      message: lateCancelReason(hours, phone),
      hours,
      clinicPhone: phone,
    });
  }

  private async rescheduleInternal(
    bookingId: string,
    slotId: string,
    actorUserId: string | null,
    reason?: string,
    scope?: { organizationId: string; branchId: string },
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const current = scope
          ? await this.getScopedBooking(tx, scope.organizationId, scope.branchId, bookingId)
          : await tx.booking.findUnique({ where: { id: bookingId } });
        if (!current) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
        if (current.status !== BookingStatus.CONFIRMED)
          throw new ConflictException({ code: 'BOOKING_ONLY_CONFIRMED_RESCHEDULE', message: 'Only confirmed bookings can be rescheduled' });
        if (!current.slotId) throw new ConflictException({ code: 'BOOKING_NO_ALLOCATED_SLOT', message: 'Booking has no allocated slot' });
        if (current.slotId === slotId)
          throw new BadRequestException({ code: 'BOOKING_SAME_SLOT', message: 'New slot must differ from the current slot' });
        const next = await this.allocateSlot(tx, current.branchServiceId, slotId);
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: current.status, slotId: current.slotId },
          data: {
            slotId: next.id,
            confirmedStartAt: next.startsAt,
            confirmedEndAt: next.endsAt,
            status: BookingStatus.CONFIRMED,
            manageTokenExpiresAt: computeManageTokenExpiry(new Date(), next.startsAt),
          },
        });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'BOOKING_CONCURRENT_CHANGE', message: 'Booking changed concurrently; reload and retry' });
        await this.releaseSlot(tx, current.slotId);
        await this.recordTransition(tx, bookingId, actorUserId, 'BOOKING_RESCHEDULED', current.status, BookingStatus.CONFIRMED, reason, {
          oldSlotId: current.slotId,
          newSlotId: next.id,
          previousStartAt: current.confirmedStartAt?.toISOString() ?? null,
        });
        await this.enqueue(tx, bookingId, 'BOOKING_RESCHEDULED');
        return { id: bookingId, status: BookingStatus.CONFIRMED, confirmedStartAt: next.startsAt, confirmedEndAt: next.endsAt };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  /** The notice a patient is shown before a booking is created, served from the same constant that is stored with it. */
  consentNotice() {
    return bookingNotice();
  }

  /**
   * The agreement on one booking, for the clinic's staff. A clinic sees only its own branches, and a doctor or a
   * receptionist holding a patient's booking can produce the exact text the patient agreed to.
   */
  async consentForStaff(organizationId: string, branchId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, branchId, branchService: { branch: { organizationId } } },
      select: {
        id: true,
        publicReference: true,
        createdAt: true,
        consent: {
          select: {
            version: true,
            textAr: true,
            textSha256: true,
            channel: true,
            acceptedAt: true,
            attestedBy: { select: { id: true, displayName: true } },
          },
        },
      },
    });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_IN_BRANCH', message: 'Booking not found in this organization branch' });
    return { bookingId: booking.id, publicReference: booking.publicReference, bookedAt: booking.createdAt, consent: booking.consent };
  }

  /** The same agreement, for the platform administrator: any booking on the platform, read-only. */
  async consentForAdmin(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        publicReference: true,
        createdAt: true,
        consent: {
          select: {
            version: true,
            textAr: true,
            textSha256: true,
            channel: true,
            acceptedAt: true,
            attestedBy: { select: { id: true, displayName: true } },
          },
        },
      },
    });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    return { bookingId: booking.id, publicReference: booking.publicReference, bookedAt: booking.createdAt, consent: booking.consent };
  }

  /**
   * «سجل الزيارات»: the one visit this booking is, plus the doctor's own short note on it once the visit happened. It
   * opens with the pair the patient already holds - this booking's reference and its management code - and answers
   * with that booking alone. The other bookings made with the same phone number stay out, because the phone may belong
   * to a relative the patient booked for: proving one booking must never open another one's visit or note. The wider
   * history waits for the legal review.
   */
  async visitLog(reference: string, token: string) {
    // «سجل الزيارات» is sold in «مشترك ميعاد», so the answer depends on the clinic the booking belongs to. The booking
    // is read first, because it is the only thing here that knows which clinic that is.
    const proven = await this.findPublicManaged(reference, token);
    const clinic = await this.prisma.branch.findUnique({ where: { id: proven.branchId }, select: { organizationId: true } });
    if (!(await this.features.featureOpenForClinic(clinic?.organizationId, 'VISIT_LOG')))
      throw new NotFoundException({ code: 'BOOKING_VISIT_LOG_OFF', message: 'Visit log is not enabled' });
    // Erasing a patient wipes their details off the booking and deletes the note; nothing is left to read back.
    if (proven.patientNameSnapshot === ERASED_NAME) return { count: 0, visits: [] };
    const row = await this.prisma.booking.findUnique({
      where: { id: proven.id },
      select: {
        publicReference: true,
        status: true,
        mode: true,
        createdAt: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        branchService: {
          select: {
            price: true,
            priceVerifiedAt: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true } },
          },
        },
        doctor: { select: { fullName: true } },
        visitNote: { select: { bodyAr: true, updatedAt: true, diagnosisTag: { select: { nameAr: true } } } },
      },
    });
    if (!row) return { count: 0, visits: [] };
    return {
      count: 1,
      visits: [
        {
          publicReference: row.publicReference,
          status: row.status,
          mode: row.mode,
          at: row.confirmedStartAt ?? row.preferredStartAt ?? row.createdAt,
          clinicName: row.branchService.branch.name,
          serviceName: row.branchService.medicalService.nameAr,
          doctorName: row.doctor?.fullName ?? null,
          price: priceForPatient(row.branchService),
          priceUnverified: priceIsUnverified(row.branchService),
          currency: row.branchService.currency,
          // The doctor's note is written only about a visit that happened; a booking still ahead has none.
          note: row.visitNote
            ? { body: row.visitNote.bodyAr, updatedAt: row.visitNote.updatedAt, diagnosisTag: row.visitNote.diagnosisTag?.nameAr ?? null }
            : null,
        },
      ],
    };
  }

  async lookupPublic(reference: string, token: string) {
    const booking = await this.findPublicManaged(reference, token);
    const svc = await this.prisma.branchService.findUnique({
      where: { id: booking.branchServiceId },
      select: {
        id: true,
        price: true,
        priceVerifiedAt: true,
        currency: true,
        medicalService: { select: { nameAr: true } },
        branch: { select: { name: true, phone: true, addressLine: true } },
        doctor: { select: { fullName: true } },
      },
    });
    const payment = await this.payments.summaryFor(booking.id);
    const history = await this.publicHistory(booking.id);
    const queue = (await this.queueOpenFor(booking.branchId)) ? await this.queueAhead(booking) : null;
    const doctor = booking.doctorId
      ? await this.prisma.doctorProfile.findUnique({ where: { id: booking.doctorId }, select: { fullName: true } })
      : null;
    const found = await this.prisma.visitReview.findUnique({
      where: { bookingId: booking.id },
      select: { rating: true, comment: true, replyText: true, repliedAt: true, createdAt: true, hiddenAt: true },
    });
    // A hidden review is not shown to the patient either; the row stays for the audit log.
    const review =
      found && !found.hiddenAt
        ? {
            rating: found.rating,
            comment: found.comment,
            replyText: found.replyText,
            repliedAt: found.repliedAt,
            createdAt: found.createdAt,
          }
        : null;
    const visitOver =
      booking.status === 'COMPLETED' ||
      (!!booking.confirmedStartAt &&
        booking.confirmedStartAt.getTime() + 15 * 60_000 < Date.now() &&
        ['CONFIRMED', 'CHECKED_IN'].includes(booking.status));
    // The clinic's window, so the page can say why the cancel button is closed before the patient presses it.
    const cancellation = await this.cancelWindow(booking);
    // «كود واتساب»: whether this booking still waits for its code, so the tracking page can offer a new one instead of
    // leaving the patient with a code they closed the tab on.
    const code = (await this.features.isOn('BOOKING_WHATSAPP_CODE'))
      ? ((await this.codes.statusFor([booking.id])).get(booking.id) ?? { required: false })
      : { required: false };
    return {
      queue,
      code,
      cancellation,
      paymentMethod: booking.paymentMethod,
      payment,
      branchServiceId: booking.branchServiceId,
      service: svc && {
        id: svc.id,
        name: svc.medicalService.nameAr,
        doctorName: doctor?.fullName ?? svc.doctor?.fullName ?? null,
        clinicName: svc.branch.name,
        clinicPhone: svc.branch.phone,
        address: svc.branch.addressLine,
        price: priceForPatient(svc),
        priceUnverified: priceIsUnverified(svc),
        currency: svc.currency,
      },
      history,
      review,
      canReview: visitOver && !review,
      publicReference: booking.publicReference,
      status: booking.status,
      mode: booking.mode,
      createdAt: booking.createdAt,
      confirmedStartAt: booking.confirmedStartAt,
      confirmedEndAt: booking.confirmedEndAt,
      preferredStartAt: booking.preferredStartAt,
      cancellationReason: booking.cancellationReason,
    };
  }

  /**
   * The patient's right to erasure, with no account to log into: whoever holds a booking's management token can wipe
   * the personal details off it. The appointment itself stays, because the clinic's day and its own record keeping
   * depend on it, so the reference, the times, the service and the status are kept and only the person is removed.
   */
  async erasePublic(reference: string, token: string) {
    const booking = await this.findPublicManaged(reference, token);
    return this.prisma.$transaction(
      async (tx) => {
        const current = await tx.booking.findUnique({
          where: { id: booking.id },
          select: { id: true, patientProfileId: true, patientPhoneSnapshot: true, patientNameSnapshot: true, status: true },
        });
        if (!current) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
        if (current.patientNameSnapshot === ERASED_NAME)
          return { erased: true, alreadyErased: true, publicReference: reference, status: current.status };
        const phone = current.patientPhoneSnapshot;
        await tx.booking.update({
          where: { id: current.id },
          data: {
            patientNameSnapshot: ERASED_NAME,
            patientPhoneSnapshot: erasedPhone(current.id),
            patientProfileId: null,
            operationalNote: null,
          },
        });
        // The patient profile holds the name and the number on their own. It goes as soon as no booking points at it.
        if (current.patientProfileId) {
          const stillLinked = await tx.booking.count({ where: { patientProfileId: current.patientProfileId } });
          if (stillLinked === 0) await tx.patientProfile.deleteMany({ where: { id: current.patientProfileId } });
        }
        // The clinic's bell keeps the item, so the appointment does not vanish from the day's list, but not the name.
        const notes = await tx.staffNotification.findMany({ where: { bookingId: current.id }, select: { id: true, data: true } });
        for (const note of notes) {
          const data = (note.data ?? {}) as Record<string, unknown>;
          if (data.patientName === ERASED_NAME) continue;
          await tx.staffNotification.update({
            where: { id: note.id },
            data: { data: { ...data, patientName: ERASED_NAME } as Prisma.InputJsonValue },
          });
        }
        await tx.notificationLog.updateMany({ where: { bookingId: current.id }, data: { destinationMasked: '—' } });
        // The doctor's note is health information about this person: it goes with the rest of their details.
        await tx.visitNote.deleteMany({ where: { bookingId: current.id } });
        // A reminder queued for tomorrow must not go out at all once the number is gone.
        await tx.notificationOutbox.deleteMany({ where: { aggregateType: 'BOOKING', aggregateId: current.id, processedAt: null } });
        await tx.phoneVerification.deleteMany({ where: { phone } });
        await tx.consentRecord.deleteMany({ where: { phone } });
        await this.recordTransition(
          tx,
          current.id,
          null,
          'BOOKING_ANONYMIZED',
          current.status,
          current.status,
          'Patient erased their details from the app',
        );
        return { erased: true, alreadyErased: false, publicReference: reference, status: current.status };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  /**
   * What happened to the booking, oldest first, for the patient's status page: created, confirmed, moved, cancelled,
   * completed. Internal bookkeeping (a reissued token) is left out, and nothing here identifies the patient.
   */
  private async publicHistory(bookingId: string) {
    const KIND: Record<string, string> = {
      BOOKING_CREATED: 'created',
      BOOKING_CONFIRMED: 'confirmed',
      BOOKING_RESCHEDULED: 'rescheduled',
      BOOKING_CANCELLED: 'cancelled',
      BOOKING_COMPLETED: 'completed',
      BOOKING_NO_SHOW: 'no_show',
      BOOKING_EXPIRED: 'expired',
    };
    const events = await this.prisma.bookingEvent.findMany({
      where: { bookingId, eventType: { in: Object.keys(KIND) } },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: { eventType: true, createdAt: true, reason: true, metadata: true },
    });
    return events.map((e) => ({
      kind: KIND[e.eventType],
      at: e.createdAt,
      previousStartAt: (e.metadata as { previousStartAt?: string } | null)?.previousStartAt ?? null,
      note: e.reason ?? null,
    }));
  }

  async cancelPublic(reference: string, token: string, reason?: string) {
    const booking = await this.findPublicManaged(reference, token);
    if (booking.status === BookingStatus.CONFIRMED) await this.assertBeforeCutoff(booking);
    return this.cancelInternal(booking.id, null, reason ?? 'إلغاء من صفحة متابعة الحجز');
  }

  /** Online bookings whose payment was not completed within the hold time are cancelled so the slot frees up. */
  async expireUnpaidOnline(now = new Date()): Promise<number> {
    const due = await this.prisma.payment.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        expiresAt: { lt: now },
        booking: { paymentMethod: 'ONLINE', status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] } },
      },
      select: { bookingId: true },
      take: 100,
    });
    let n = 0;
    for (const bookingId of [...new Set(due.map((d) => d.bookingId))]) {
      const paid = await this.prisma.payment.count({ where: { bookingId, status: 'PAID' } });
      if (paid) continue;
      try {
        await this.cancelInternal(bookingId, null, 'Online payment not completed in time');
        n++;
      } catch (e) {
        this.logger.warn(`unpaid expiry skipped ${bookingId}: ${(e as Error).message}`);
      }
    }
    return n;
  }

  /** Expire stale PENDING requests. Returns number expired. Safe to run concurrently. */
  async expireStalePending(now = new Date()): Promise<number> {
    const stale = await this.prisma.booking.findMany({
      where: { status: BookingStatus.PENDING, expiresAt: { lte: now } },
      select: { id: true },
      take: 200,
    });
    let n = 0;
    for (const { id } of stale) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const changed = await tx.booking.updateMany({
            where: { id, status: BookingStatus.PENDING, expiresAt: { lte: now } },
            data: { status: BookingStatus.EXPIRED },
          });
          if (changed.count !== 1) return;
          // An expired request keeps nothing: the time it was holding goes back to everyone with it.
          await this.releaseHolds(tx, id, 'EXPIRED');
          await this.recordTransition(
            tx,
            id,
            null,
            'BOOKING_EXPIRED',
            BookingStatus.PENDING,
            BookingStatus.EXPIRED,
            'Request not handled in time',
          );
          await this.enqueue(tx, id, 'BOOKING_EXPIRED');
          n += 1;
        });
      } catch (e) {
        this.logger.warn(`expire failed for ${id}: ${(e as Error).message}`);
      }
    }
    return n;
  }

  /**
   * What a doctor-only member may read: the bookings that name him, plus any row that names no doctor but sits on a
   * service that is his. The second half is the safety net for a booking made before the doctor column existed and for
   * a service he was given later; a row that does name a doctor is scoped by that name alone, so a visit handed to
   * another doctor leaves this list the moment it is handed over.
   */
  private doctorScope(doctorId: string | null, userId: string): Prisma.BookingWhereInput {
    if (!doctorId) return { doctorId: NO_DOCTOR };
    // Wrapped in AND so it never collides with a date OR the caller adds at the same level.
    return { AND: [{ OR: [{ doctorId }, { doctorId: null, branchService: { doctor: { userId } } }] }] };
  }

  /** The doctor profile behind a staff account, or null. Every doctor-scoped read starts here. */
  private async doctorIdFor(userId: string): Promise<string | null> {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true } });
    return doctor?.id ?? null;
  }

  /**
   * Staff listing. A DOCTOR-only member sees the bookings that are theirs, and nothing else. The booking carries its own
   * doctor, so a visit reception moved to another doctor leaves this doctor's list the moment it moves.
   */
  async listForStaff(
    organizationId: string,
    branchId: string,
    user: { id: string; memberships: Array<{ organizationId: string; branchId: string | null; role: string }> },
    q: { status?: string; from?: string; to?: string; limit?: number },
  ) {
    const roles = user.memberships
      .filter((m) => m.organizationId === organizationId && (m.branchId === null || m.branchId === branchId))
      .map((m) => m.role);
    const doctorOnly = roles.includes('DOCTOR') && !roles.some((r) => ['OWNER', 'MANAGER', 'RECEPTION'].includes(r));
    if (q.status && !(q.status in BookingStatus))
      throw new BadRequestException({ code: 'BOOKING_UNKNOWN_STATUS', message: 'Unknown status' });
    const { from, to } = dateRange(q);
    const take = pageSize(q.limit);
    const doctorId = doctorOnly ? ((await this.doctorIdFor(user.id)) ?? NO_DOCTOR) : null;
    const rows = await this.prisma.booking.findMany({
      where: {
        branchId,
        branchService: { branch: { organizationId } },
        ...(doctorId ? this.doctorScope(doctorId, user.id) : {}),
        ...(q.status ? { status: q.status as BookingStatus } : {}),
        ...inRange(from, to),
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { createdAt: 'desc' }],
      take,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        mode: true,
        preferredStartAt: true,
        confirmedStartAt: true,
        confirmedEndAt: true,
        operationalNote: true,
        createdAt: true,
        branchServiceId: true,
        paymentMethod: true,
        doctor: { select: { id: true, fullName: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, amountCents: true, currency: true } },
      },
    });
    return {
      count: rows.length,
      bookings: rows.map(({ payments, doctor, ...b }) => ({
        ...b,
        doctorId: doctor?.id ?? null,
        doctorName: doctor?.fullName ?? null,
        payment: payments[0] ?? null,
      })),
    };
  }

  /**
   * One day (Cairo calendar day) of bookings with counts and full details.
   * Scope: one branch, a whole clinic, or (platform admin) everything. A doctor-only member sees only their own patients.
   * Every view is written to the audit log with counts only, never patient data.
   */
  async dayReport(
    scope: { organizationId?: string; branchId?: string; doctorUserId?: string },
    date: string,
    actor: { type: 'USER' | 'ADMIN'; id: string },
  ) {
    const d = parseLocalDate(date);
    const start = localDateTimeToUtc(date, '00:00');
    const end = localDateTimeToUtc(addDays(d, 1).toISOString().slice(0, 10), '00:00');
    // A doctor-only member reads the day through the booking's own doctor, so the day screen and his own page agree.
    const scopedDoctorId = scope.doctorUserId ? ((await this.doctorIdFor(scope.doctorUserId)) ?? NO_DOCTOR) : null;
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scopedDoctorId ? this.doctorScope(scopedDoctorId, scope.doctorUserId!) : {}),
        branchService: { ...(scope.organizationId ? { branch: { organizationId: scope.organizationId } } : {}) },
        OR: [{ confirmedStartAt: { gte: start, lt: end } }, { confirmedStartAt: null, preferredStartAt: { gte: start, lt: end } }],
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { preferredStartAt: 'asc' }, { createdAt: 'asc' }],
      take: 1000,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        mode: true,
        source: true,
        preferredStartAt: true,
        confirmedStartAt: true,
        confirmedEndAt: true,
        // The service the booking is on, so the day screen can offer that service's open slots when the desk confirms a
        // request without leaving the screen.
        branchServiceId: true,
        operationalNote: true,
        cancellationReason: true,
        createdAt: true,
        paymentMethod: true,
        // «تاريخ الميلاد» و«النوع»: the desk writes them here, so the day screen has to show what is already written.
        patientBirthDate: true,
        patientGender: true,
        payments: LATEST_PAYMENT_SELECT,
        branchService: {
          select: {
            branch: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } },
            price: true,
            priceVerifiedAt: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            doctor: { select: { fullName: true } },
          },
        },
      },
    });
    const ACTIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'];
    const byStatus: Record<string, number> = {};
    const patients = new Set<string>();
    const byBranch = new Map<string, { branchId: string; branch: string; clinic: string; bookings: number }>();
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (ACTIVE.includes(r.status)) {
        patients.add(r.patientPhoneSnapshot);
        const br = r.branchService.branch;
        const b = byBranch.get(br.id) ?? { branchId: br.id, branch: br.name, clinic: br.organization.name, bookings: 0 };
        b.bookings++;
        byBranch.set(br.id, b);
      }
    }
    await this.prisma.auditLog.create({
      data: {
        action: 'BOOKINGS_DAY_VIEWED',
        entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM',
        entityId: scope.branchId ?? scope.organizationId ?? 'all',
        actorType: actor.type,
        actorUserId: actor.type === 'USER' ? actor.id : null,
        metadata: { date, bookings: rows.length, ...(actor.type === 'ADMIN' ? { adminId: actor.id } : {}) },
      },
    });
    const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, bookings: 0 }));
    for (const r of rows) {
      if (!ACTIVE.includes(r.status)) continue;
      const at = (r.confirmedStartAt ?? r.preferredStartAt) as Date | null;
      if (at)
        hours[Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(at))]
          .bookings++;
    }
    // «حساب المريض»: whether each patient on the day has an account, and whether a clinic has confirmed the number.
    // The desk is the only place that can confirm it, and the patient is standing in front of it, so the day screen is
    // where the question belongs. One indexed read for the whole day, and nothing at all when the feature is closed.
    // «كود واتساب»: whether each booking on the day still waits for its code. One read for the whole day, and nothing
    // at all when the switch is closed.
    const codeStatus = (await this.features.isOn('BOOKING_WHATSAPP_CODE')) ? await this.codes.statusFor(rows.map((r) => r.id)) : null;
    const accountByPhone = new Map<string, boolean>();
    if (rows.length && (await this.features.featureOpenForClinic(scope.organizationId, 'PATIENT_ACCOUNT'))) {
      const accounts = await this.prisma.patientAccount.findMany({
        where: { phone: { in: [...new Set(rows.map((r) => r.patientPhoneSnapshot))] } },
        select: { phone: true, verifiedAt: true },
      });
      for (const account of accounts) accountByPhone.set(account.phone, !!account.verifiedAt);
    }
    return {
      date,
      timeZone: 'Africa/Cairo',
      truncated: rows.length === 1000,
      hours,
      totals: {
        bookings: rows.length,
        activeBookings: ACTIVE.reduce((n, k) => n + (byStatus[k] ?? 0), 0),
        distinctPatients: patients.size,
        byStatus,
      },
      byBranch: [...byBranch.values()],
      bookings: rows.map(({ payments, branchService, patientBirthDate, ...b }) => ({
        ...b,
        // The stored DATE as YYYY-MM-DD, so a date field shows the day that was written and no timezone moves it.
        birthDate: birthDateKey(patientBirthDate),
        branch: { id: branchService.branch.id, name: branchService.branch.name },
        clinic: branchService.branch.organization,
        service: branchService.medicalService.nameAr,
        doctor: branchService.doctor?.fullName ?? null,
        price: branchService.price,
        priceVerified: !!branchService.priceVerifiedAt,
        currency: branchService.currency,
        payment: payments[0] ?? null,
        // The account is named only by what the desk may act on: exists, and confirmed.
        account: accountByPhone.has(b.patientPhoneSnapshot)
          ? { exists: true, verified: accountByPhone.get(b.patientPhoneSnapshot) === true }
          : { exists: false, verified: false },
        // The desk's own work on this row: the code is waiting, verified, or was refused.
        code: codeStatus?.get(b.id) ?? { required: false },
      })),
    };
  }

  /** Statistics and a simple forecast. Aggregates only: no names or phones are returned. Same scope rules as dayReport. */
  async analytics(
    scope: { organizationId?: string; branchId?: string; doctorUserId?: string },
    daysIn: number | undefined,
    actor: { type: 'USER' | 'ADMIN'; id: string },
    rangeIn?: { from?: string; to?: string },
  ) {
    const isKey = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
    let range: { from: string; to: string } | undefined;
    if (isKey(rangeIn?.from) && isKey(rangeIn?.to)) {
      const a = rangeIn!.from!;
      const b = rangeIn!.to!;
      const lo = a <= b ? a : b;
      const hi = a <= b ? b : a;
      const span = Math.round((Date.parse(`${hi}T12:00:00Z`) - Date.parse(`${lo}T12:00:00Z`)) / 86400_000) + 1;
      if (span <= 366) range = { from: lo, to: hi };
    }
    const days = range
      ? Math.max(1, Math.round((Date.parse(`${range.to}T12:00:00Z`) - Date.parse(`${range.from}T12:00:00Z`)) / 86400_000) + 1)
      : Math.min(Math.max(Number.isFinite(daysIn) ? Math.trunc(daysIn as number) : 30, 14), 90);
    // Fetch wide enough around the range for the trend and the 4-week forecast to still have their history.
    const from = range
      ? new Date(Date.parse(`${range.from}T00:00:00Z`) - 35 * 86400_000)
      : new Date(Date.now() - (Math.max(days, 28) + 8) * 86400_000);
    const to = range ? new Date(Date.parse(`${range.to}T23:59:59Z`) + 9 * 86400_000) : new Date(Date.now() + 9 * 86400_000);
    const scopedDoctorId = scope.doctorUserId ? ((await this.doctorIdFor(scope.doctorUserId)) ?? NO_DOCTOR) : null;
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scopedDoctorId ? this.doctorScope(scopedDoctorId, scope.doctorUserId!) : {}),
        branchService: { ...(scope.organizationId ? { branch: { organizationId: scope.organizationId } } : {}) },
        OR: [{ confirmedStartAt: { gte: from, lte: to } }, { confirmedStartAt: null, preferredStartAt: { gte: from, lte: to } }],
      },
      take: 20000,
      select: {
        status: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        createdAt: true,
        patientPhoneSnapshot: true,
        branchService: { select: { medicalService: { select: { nameAr: true } } } },
      },
    });
    const out = buildAnalytics(
      rows.map((r) => ({
        status: r.status,
        at: (r.confirmedStartAt ?? r.preferredStartAt) as Date,
        service: r.branchService.medicalService.nameAr,
        phone: r.patientPhoneSnapshot,
        createdAt: r.createdAt,
      })),
      days,
      new Date(),
      range,
    );
    await this.prisma.auditLog.create({
      data: {
        action: 'ANALYTICS_VIEWED',
        entityType: scope.branchId ? 'BRANCH' : scope.organizationId ? 'ORGANIZATION' : 'PLATFORM',
        entityId: scope.branchId ?? scope.organizationId ?? 'all',
        actorType: actor.type,
        actorUserId: actor.type === 'USER' ? actor.id : null,
        metadata: range ? { from: range.from, to: range.to } : { days },
      },
    });
    return out;
  }

  /** Clinic owner or manager turns online payment on or off for one service. Needs a verified price. */
  async setOnlinePayment(organizationId: string, branchId: string, serviceId: string, enabled: boolean, actorUserId: string) {
    const svc = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId, branch: { organizationId } },
      select: { id: true, price: true, priceVerifiedAt: true },
    });
    if (!svc) throw new NotFoundException({ code: 'BOOKING_SERVICE_NOT_FOUND', message: 'Service not found' });
    if (enabled && (svc.price === null || !svc.priceVerifiedAt))
      throw new BadRequestException({
        code: 'BOOKING_PRICE_REQUIRED_FOR_ONLINE',
        message: 'Set and verify the price before enabling online payment',
      });
    await this.prisma.$transaction([
      this.prisma.branchService.update({ where: { id: serviceId }, data: { acceptsOnlinePayment: enabled } }),
      this.prisma.auditLog.create({
        data: {
          action: 'ONLINE_PAYMENT_SETTING_CHANGED',
          entityType: 'BRANCH_SERVICE',
          entityId: serviceId,
          actorType: 'USER',
          actorUserId,
          metadata: { enabled },
        },
      }),
    ]);
    return { id: serviceId, acceptsOnlinePayment: enabled };
  }

  /** Staff-only: issue a fresh management token (old one stops working) when the patient lost it. */
  async reissueManageToken(organizationId: string, branchId: string, bookingId: string, actorUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
      if (!CANCELLABLE.includes(current.status))
        throw new ConflictException({ code: 'BOOKING_TOKEN_NOT_REISSUABLE', message: 'Token can only be reissued for active bookings' });
      const manageToken = randomBytes(32).toString('base64url');
      const expires = computeManageTokenExpiry(new Date(), current.confirmedStartAt ?? current.preferredStartAt);
      await tx.booking.update({ where: { id: bookingId }, data: { manageTokenHash: hash(manageToken), manageTokenExpiresAt: expires } });
      await this.recordTransition(tx, bookingId, actorUserId, 'MANAGE_TOKEN_REISSUED', current.status, current.status);
      return { id: bookingId, publicReference: current.publicReference, manageToken, manageTokenExpiresAt: expires.toISOString() };
    });
  }

  // ---------- Platform admin: every booking on the platform ----------

  /**
   * The admin's own bookings list: one page across every clinic, newest first, filtered by text, status, clinic,
   * branch or a Cairo date range. The text matches the reference, the patient's name or phone, the service, the
   * doctor, the branch and the clinic. Reading patient data is audited with counts and filters only.
   */
  async listForAdmin(
    q: { search?: string; status?: string; organizationId?: string; branchId?: string; from?: string; to?: string; limit?: number },
    adminId: string,
  ) {
    if (q.status && !(q.status in BookingStatus))
      throw new BadRequestException({ code: 'BOOKING_UNKNOWN_STATUS', message: 'Unknown status' });
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (q.organizationId && !uuid.test(q.organizationId))
      throw new BadRequestException({ code: 'BOOKING_INVALID_ORGANIZATION', message: 'Invalid organization' });
    if (q.branchId && !uuid.test(q.branchId)) throw new BadRequestException({ code: 'BOOKING_INVALID_BRANCH', message: 'Invalid branch' });
    const { from, to } = dateRange(q);
    const take = pageSize(q.limit);
    const term = (q.search ?? '').trim();
    const digits = term.replace(/\D/g, '');
    const like = { contains: term, mode: 'insensitive' as const };
    const searchClauses: Prisma.BookingWhereInput[] = term
      ? [
          { publicReference: like },
          { patientNameSnapshot: like },
          ...(digits.length >= 3 ? [{ patientPhoneSnapshot: { contains: digits } }] : []),
          { branchService: { medicalService: { nameAr: like } } },
          { branchService: { doctor: { fullName: like } } },
          { branchService: { branch: { name: like } } },
          { branchService: { branch: { organization: { name: like } } } },
        ]
      : [];
    const rows = await this.prisma.booking.findMany({
      where: {
        ...(q.branchId ? { branchId: q.branchId } : {}),
        ...(q.organizationId ? { branchService: { branch: { organizationId: q.organizationId } } } : {}),
        ...(q.status ? { status: q.status as BookingStatus } : {}),
        ...inRange(from, to),
        ...(searchClauses.length ? { AND: [{ OR: searchClauses }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        mode: true,
        source: true,
        preferredStartAt: true,
        confirmedStartAt: true,
        confirmedEndAt: true,
        operationalNote: true,
        cancellationReason: true,
        createdAt: true,
        paymentMethod: true,
        payments: LATEST_PAYMENT_SELECT,
        branchService: {
          select: {
            price: true,
            priceVerifiedAt: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            doctor: { select: { fullName: true } },
            branch: { select: { id: true, name: true, phone: true, organization: { select: { id: true, name: true } } } },
          },
        },
      },
    });
    await this.prisma.auditLog.create({
      data: {
        action: 'BOOKINGS_ADMIN_VIEWED',
        entityType: 'PLATFORM',
        entityId: q.organizationId ?? q.branchId ?? 'all',
        actorType: AuditActorType.ADMIN,
        metadata: {
          platformAdminId: adminId,
          searched: term.length > 0,
          status: q.status ?? null,
          from: q.from ?? null,
          to: q.to ?? null,
          bookings: rows.length,
        },
      },
    });
    return {
      count: rows.length,
      bookings: rows.map(({ payments, branchService, ...b }) => ({
        ...b,
        payment: payments[0] ?? null,
        branch: { id: branchService.branch.id, name: branchService.branch.name, phone: branchService.branch.phone },
        clinic: branchService.branch.organization,
        service: branchService.medicalService.nameAr,
        doctor: branchService.doctor?.fullName ?? null,
        price: branchService.price,
        priceVerified: !!branchService.priceVerifiedAt,
        currency: branchService.currency,
      })),
    };
  }

  /**
   * Admin cancel: exactly the clinic's own cancellation, so the slot is released and any payment is settled the
   * same way. The audit entry names the administrator instead of a staff user.
   */
  async cancelForAdmin(adminId: string, bookingId: string, reason: string) {
    return this.cancelInternal(bookingId, null, reason, undefined, adminId);
  }

  /**
   * Admin delete: removes a booking and the rows that hang off it. A booking that still holds its time is refused
   * so it is cancelled first and the time really comes back; a booking that took money is kept for the payment
   * record. The audit entry keeps the reference, the patient, the clinic and the status it had.
   */
  async deleteForAdmin(adminId: string, bookingId: string, dto: { reason: string; confirmName: string }) {
    return this.prisma.$transaction(
      async (tx) => {
        const b = await tx.booking.findUnique({
          where: { id: bookingId },
          select: {
            id: true,
            publicReference: true,
            patientNameSnapshot: true,
            patientPhoneSnapshot: true,
            status: true,
            confirmedStartAt: true,
            preferredStartAt: true,
            createdAt: true,
            branchService: {
              select: {
                medicalService: { select: { nameAr: true } },
                branch: { select: { name: true, organization: { select: { name: true } } } },
              },
            },
            payments: { select: { status: true } },
          },
        });
        if (!b) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
        if (dto.confirmName.trim() !== b.publicReference)
          throw new BadRequestException({ code: 'BOOKING_REFERENCE_MISMATCH', message: 'Confirmation reference does not match' });
        if (HOLDING_SLOT.includes(b.status))
          throw new ConflictException('الحجز ده لسه ماسك ميعاد. اعمل إلغاء الأول عشان الميعاد يرجع متاح، وبعد كده احذفه.');
        // Every payment row except a failed attempt is money someone still has to answer for, so the booking stays.
        if (b.payments.some((p) => p.status !== 'FAILED'))
          throw new ConflictException('على الحجز ده دفعة متسجلة، فمش ينفع يتحذف. سجّل استردادها الأول.');
        await tx.booking.delete({ where: { id: b.id } });
        const appointmentAt = (b.confirmedStartAt ?? b.preferredStartAt)?.toISOString();
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'BOOKING_DELETED',
            entityType: 'BOOKING',
            entityId: b.id,
            reason: dto.reason.slice(0, 500),
            metadata: {
              platformAdminId: adminId,
              publicReference: b.publicReference,
              patientName: b.patientNameSnapshot,
              patientPhone: b.patientPhoneSnapshot,
              status: b.status,
              service: b.branchService.medicalService.nameAr,
              branch: b.branchService.branch.name,
              clinic: b.branchService.branch.organization.name,
              createdAt: b.createdAt.toISOString(),
              ...(appointmentAt ? { appointmentAt } : {}),
            },
          },
        });
        return { id: b.id, publicReference: b.publicReference, deleted: true };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
  }

  private async cancelInternal(
    bookingId: string,
    actorUserId: string | null,
    reason?: string,
    scope?: { organizationId: string; branchId: string },
    adminId?: string,
  ) {
    const cancelled = await this.prisma.$transaction(
      async (tx) => {
        const current = scope
          ? await this.getScopedBooking(tx, scope.organizationId, scope.branchId, bookingId)
          : await tx.booking.findUnique({ where: { id: bookingId } });
        if (!current) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
        if (!CANCELLABLE.includes(current.status))
          throw new ConflictException({
            code: 'BOOKING_STATUS_NOT_CANCELLABLE',
            message: `Booking in ${current.status} status cannot be cancelled`,
            status: current.status,
          });
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: current.status, slotId: current.slotId },
          data: { status: BookingStatus.CANCELLED, cancellationReason: reason?.trim() || 'إلغاء بدون سبب مذكور' },
        });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'BOOKING_CONCURRENT_CHANGE', message: 'Booking changed concurrently; reload and retry' });
        if (current.slotId) await this.releaseSlot(tx, current.slotId);
        // A request that was keeping a time for this patient gives it up with them: the kept time is the offer, and the
        // offer ends when the appointment does. Released before the hand-over below, so a slot this booking was keeping
        // can go straight to the next person in line.
        await this.releaseHolds(tx, bookingId, 'CANCELLED');
        // A slot that just came free goes to the first person waiting for that day, in the same transaction: the slot is
        // never briefly bookable by a stranger while the waiting list still has someone at the front of the line.
        const handedOver = current.slotId ? await this.handOverFreedSlot(tx, current) : null;
        await this.payments.onBookingCancelled(tx, bookingId);
        await this.recordTransition(
          tx,
          bookingId,
          actorUserId,
          'BOOKING_CANCELLED',
          current.status,
          BookingStatus.CANCELLED,
          reason,
          { releasedSlotId: current.slotId },
          adminId,
        );
        await this.enqueue(tx, bookingId, 'BOOKING_CANCELLED');
        return {
          id: bookingId,
          status: BookingStatus.CANCELLED,
          handedOverTo: handedOver?.publicReference ?? null,
          heldUntil: handedOver?.heldUntil ?? null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
    // The freed slot and the cancelled appointment are both news the clinic wants at once, not on the next 30s tick.
    this.outbox.kick();
    return cancelled;
  }

  /**
   * «قايمة الانتظار»: a name and a phone for a day that is already full, so the first slot that frees up on that day
   * goes to the first person who asked for it. No account and no message credit: the clinic gets a normal pending
   * request with the phone number on it, and confirms it the way it confirms any other request.
   */
  async joinWaitlist(input: {
    branchServiceId: string;
    dayKey: string;
    patientName: string;
    patientPhone: string;
    consentAccepted?: boolean;
    consentVersion?: string;
  }) {
    assertBookingConsent(input.consentAccepted, input.consentVersion);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dayKey ?? ''))
      throw new BadRequestException({ code: 'BOOKING_DAY_KEY_INVALID', message: 'dayKey must be YYYY-MM-DD' });
    const phone = normalizePhone(input.patientPhone);
    if (!phone) throw new BadRequestException({ code: 'BOOKING_PHONE_REQUIRED', message: 'A phone number is required' });
    const name = (input.patientName ?? '').trim();
    if (name.length < 2) throw new BadRequestException({ code: 'BOOKING_NAME_REQUIRED', message: 'A name is required' });
    const service = await this.prisma.branchService.findUnique({
      where: { id: input.branchServiceId },
      select: { id: true, isActive: true, branch: { select: { isActive: true, organization: { select: { verificationStatus: true } } } } },
    });
    if (!service || !service.isActive || !service.branch.isActive)
      throw new NotFoundException({ code: 'BOOKING_SERVICE_INACTIVE', message: 'Service is not available' });
    const entry = await this.prisma.slotWaitlistEntry.create({
      data: { branchServiceId: service.id, dayKey: input.dayKey, patientName: name, patientPhone: phone },
      select: { id: true, createdAt: true },
    });
    const ahead = await this.prisma.slotWaitlistEntry.count({
      where: { branchServiceId: service.id, dayKey: input.dayKey, status: 'WAITING', createdAt: { lt: entry.createdAt } },
    });
    return { id: entry.id, position: ahead + 1 };
  }

  /**
   * The freed slot, handed to the first person waiting for that day, and kept for them for a short window. Runs inside
   * the cancel transaction: either the cancellation, the request and the hold all happen, or none of them does. A day
   * with nobody waiting changes nothing at all.
   */
  private async handOverFreedSlot(
    tx: Prisma.TransactionClient,
    cancelled: {
      id: string;
      branchServiceId: string;
      branchId: string;
      doctorId: string | null;
      slotId: string | null;
      confirmedStartAt: Date | null;
    },
  ) {
    if (!cancelled.slotId || !cancelled.confirmedStartAt) return null;
    // «قواعد المنصة»: how long the kept time stays kept, and how long the request lives, are his numbers.
    const rules = await this.rules.get();
    const dayKey = cairoDayKey(cancelled.confirmedStartAt);
    const entry = await tx.slotWaitlistEntry.findFirst({
      where: { branchServiceId: cancelled.branchServiceId, dayKey, status: 'WAITING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, patientName: true, patientPhone: true },
    });
    if (!entry) return null;
    const slot = await tx.availabilitySlot.findUnique({ where: { id: cancelled.slotId }, select: { startsAt: true, endsAt: true } });
    if (!slot) return null;
    const now = new Date();
    const booking = await tx.booking.create({
      data: {
        publicReference: `MTB-${randomBytes(5).toString('hex').toUpperCase()}`,
        patientProfileId: await this.patientProfileFor(tx, entry.patientPhone, entry.patientName),
        patientNameSnapshot: entry.patientName,
        patientPhoneSnapshot: entry.patientPhone,
        branchId: cancelled.branchId,
        branchServiceId: cancelled.branchServiceId,
        doctorId: cancelled.doctorId,
        // A request, not a confirmed visit: the clinic still decides, and it has the phone number to call. It names the
        // time that just opened and does not own a slot: a request never reserves one (the database refuses it), and
        // owning it here would keep the slot away from the very patient the clinic is about to call. What keeps the
        // time instead is the hold below: a separate, time-boxed reservation that everyone else's booking has to count.
        status: BookingStatus.PENDING,
        mode: BookingMode.REQUEST,
        preferredStartAt: slot.startsAt,
        operationalNote: 'من قايمة الانتظار: الميعاد اتفتح بعد إلغاء حجز قبله',
        idempotencyKey: `waitlist-${entry.id}`,
        manageTokenHash: hash(randomBytes(32).toString('base64url')),
        manageTokenExpiresAt: computeManageTokenExpiry(now, slot.startsAt),
        expiresAt: computePendingExpiry(now, slot.startsAt, rules.pendingRequestTtlHours * 60 * 60 * 1000),
      },
      select: { id: true, publicReference: true },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: booking.id,
        eventType: 'BOOKING_CREATED',
        newStatus: BookingStatus.PENDING,
        metadata: { source: 'WAITLIST', fromCancelledBookingId: cancelled.id },
      },
    });
    // The kept time. One live hold per slot is a unique index, so a slot another hold is already keeping answers with no
    // row instead of failing the whole cancellation: the request is still made, it just is not the one holding the time.
    const heldUntil = new Date(now.getTime() + rules.waitlistHoldMinutes * 60_000);
    const hold = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      INSERT INTO ${Prisma.raw(sqlTable('slot_holds'))} (id, slot_id, booking_id, waitlist_entry_id, expires_at)
      VALUES (${randomUUID()}::uuid, ${cancelled.slotId}::uuid, ${booking.id}::uuid, ${entry.id}::uuid, ${heldUntil})
      ON CONFLICT DO NOTHING
      RETURNING id`);
    if (hold.length === 1) {
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          eventType: 'WAITLIST_SLOT_HELD',
          newStatus: BookingStatus.PENDING,
          metadata: { slotId: cancelled.slotId, holdId: hold[0].id, heldUntil: heldUntil.toISOString() },
        },
      });
    }
    await tx.bookingConsent.create({
      data: {
        bookingId: booking.id,
        version: BOOKING_CONSENT_VERSION,
        textAr: BOOKING_CONSENT_TEXT,
        textSha256: BOOKING_CONSENT_SHA256,
        channel: 'WEBSITE',
      },
    });
    await tx.slotWaitlistEntry.update({ where: { id: entry.id }, data: { status: 'CLAIMED', claimedAt: now, bookingId: booking.id } });
    await tx.auditLog.create({
      data: {
        action: 'WAITLIST_SLOT_HANDED_OVER',
        entityType: 'BOOKING',
        entityId: booking.id,
        actorType: 'SYSTEM',
        metadata: {
          waitlistEntryId: entry.id,
          cancelledBookingId: cancelled.id,
          slotId: cancelled.slotId,
          heldUntil: hold.length === 1 ? heldUntil.toISOString() : null,
        },
      },
    });
    await tx.notificationOutbox.create({
      data: {
        eventKey: `booking-created:${booking.id}`,
        eventType: 'BOOKING_CREATED',
        aggregateType: 'BOOKING',
        aggregateId: booking.id,
        payload: { bookingId: booking.id, publicReference: booking.publicReference },
      },
    });
    return { ...booking, heldUntil: hold.length === 1 ? heldUntil : null };
  }

  /**
   * The patient record for this phone, created once and reused by every later booking from it.
   *
   * The name is only written when the record is created: a family can book from one phone under different names, and
   * each booking already carries its own name snapshot for the clinic. Rewriting the record's name on every booking
   * would quietly change who the earlier visits belong to.
   */
  private async patientProfileFor(tx: Prisma.TransactionClient, phone: string, fullName: string): Promise<string> {
    const existing = await tx.patientProfile.findFirst({ where: { phone }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (existing) return existing.id;
    const created = await tx.patientProfile.create({ data: { fullName, phone }, select: { id: true } });
    return created.id;
  }

  /**
   * Whether a patient's birth date and sex may be written at all. The owner's switch, off by default: the two fields are
   * new health data on real patients, and they wait for the consent and legal decision. With it off, a booking simply
   * carries neither, and the reports say «غير محدد» rather than guessing.
   */
  private async birthFactsOpen(organizationId?: string | null): Promise<boolean> {
    // Sold in «دعم ميعاد». The public create path asks before the service row is read, so it passes nothing and the
    // answer leans open — an unreadable clinic never takes the fields away from one that may have paid for them.
    return this.features.featureOpenForClinic(organizationId, 'VISIT_BIRTH_FACTS');
  }

  /** The birth date a screen sent, as a DATE the database keeps, or a short Arabic refusal the screen can show. */
  private birthDateOrThrow(value?: string | null): Date | null {
    try {
      return parseBirthDate(value);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  /**
   * The desk writing the patient's birth date and sex on one visit, or correcting what was written before.
   *
   * Reception does this from «شاشة اليوم» in seconds, without opening anything else: the patient is in front of them,
   * the visit is already on the screen, and the two facts are what the clinic's reports are built on. Only the visit's
   * own clinic may write them, and every write is in the audit log with who did it and which visit.
   *
   * A field the caller leaves out is left as it was, so the desk can fix the date without touching the sex and the
   * other way round; an empty string clears a field, which is how a mistyped value is taken back off a visit.
   */
  async setPatientDetails(
    organizationId: string,
    branchId: string,
    bookingId: string,
    input: { birthDate?: string | null; gender?: string | null },
    actorUserId: string,
  ) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, branchId, branchService: { branch: { organizationId } } },
      select: { id: true, patientBirthDate: true, patientGender: true },
    });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    // Closed by default, and closed means closed on the server, not only hidden on the screen. The one exception is a
    // visit the owner listed as a test visit, so the build can still be tried end to end before he opens anything.
    if (!(await this.birthFactsOpen(organizationId))) {
      const testVisit = await this.prisma.booking.findUnique({ where: { id: booking.id }, select: { patientPhoneSnapshot: true } });
      if (!isTestPatient(testVisit?.patientPhoneSnapshot))
        throw new ForbiddenException(
          'تسجيل تاريخ الميلاد والنوع متوقف لحد ما قرار الموافقة والمراجعة القانونية يخلص. بيتفتح من لوحة الأدمن («مفاتيح الموقع»).',
        );
    }
    const data: Prisma.BookingUpdateInput = {};
    if (input.birthDate !== undefined) data.patientBirthDate = this.birthDateOrThrow(input.birthDate);
    if (input.gender !== undefined) {
      const gender = input.gender === '' ? null : input.gender;
      if (gender !== null && !isPatientGender(gender)) throw new BadRequestException('النوع لازم يكون ذكر أو أنثى');
      data.patientGender = gender;
    }
    if (Object.keys(data).length === 0) return this.patientDetailsView(booking);
    const saved = await this.prisma.booking.update({
      where: { id: booking.id },
      data,
      select: { patientBirthDate: true, patientGender: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'PATIENT_DETAILS_UPDATED',
        entityType: 'BOOKING',
        entityId: booking.id,
        metadata: {
          bookingId: booking.id,
          birthDateChanged: data.patientBirthDate !== undefined,
          genderChanged: data.patientGender !== undefined,
        },
      },
    });
    return this.patientDetailsView(saved);
  }

  /** What the desk's screen shows back after writing: the stored date as YYYY-MM-DD, and the sex as stored. */
  private patientDetailsView(row: { patientBirthDate: Date | null; patientGender: string | null }) {
    return { birthDate: birthDateKey(row.patientBirthDate), gender: row.patientGender };
  }

  /**
   * The labels a doctor may put on a visit: the owner's list, active ones only, in his order.
   *
   * Read by every member of the facility because the doctor's screen needs it and a hidden tag must not appear on a new
   * visit; a tag that was hidden keeps counting on the visits that already carry it.
   */
  async diagnosisTags(organizationId?: string | null) {
    // The list is only offered while the tag switch is open for this clinic: a picker that the server would refuse is
    // worse than none.
    if (!(await this.features.featureOpenForClinic(organizationId, 'VISIT_DIAGNOSIS_TAG'))) return { tags: [] };
    const tags = await this.prisma.diagnosisTag.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true },
    });
    return { tags };
  }

  private async getScopedBooking(tx: Prisma.TransactionClient, organizationId: string, branchId: string, bookingId: string) {
    const booking = await tx.booking.findFirst({ where: { id: bookingId, branchId, branchService: { branch: { organizationId } } } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_IN_BRANCH', message: 'Booking not found in this organization branch' });
    return booking;
  }

  private async allocateSlot(tx: Prisma.TransactionClient, branchServiceId: string, slotId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; starts_at: Date; ends_at: Date }>>(Prisma.sql`
      UPDATE ${Prisma.raw(sqlTable('availability_slots'))} s SET booked_count = booked_count + 1
      WHERE s.id = ${slotId}::uuid AND s.branch_service_id = ${branchServiceId}::uuid
        AND s.status = 'OPEN' AND s.starts_at > NOW()
        AND s.booked_count + ${Prisma.raw(liveHoldSeatsSql('s', sqlTable('slot_holds')))} < s.capacity
      RETURNING s.id, s.starts_at, s.ends_at`);
    if (rows.length !== 1) throw new ConflictException({ code: 'BOOKING_SLOT_TAKEN', message: 'Selected time is no longer available' });
    return { id: rows[0].id, startsAt: rows[0].starts_at, endsAt: rows[0].ends_at };
  }

  /**
   * Ends the times this booking is keeping, so the seats go back to everyone. Called when the booking takes a seat of its
   * own (the hold becomes that seat), when it is cancelled, and by the sweeper once a window has run out.
   */
  private async releaseHolds(tx: Prisma.TransactionClient, bookingId: string, reason: 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | 'REPLACED') {
    const released = await tx.slotHold.updateMany({
      where: { bookingId, releasedAt: null },
      data: { releasedAt: new Date(), releaseReason: reason },
    });
    if (released.count)
      await tx.auditLog.create({
        data: {
          action: 'WAITLIST_HOLD_RELEASED',
          entityType: 'BOOKING',
          entityId: bookingId,
          actorType: 'SYSTEM',
          metadata: { reason, holds: released.count },
        },
      });
    return released.count;
  }

  /**
   * Times whose window has run out are marked released, so the clinic's lists can say the kept time went back and the
   * audit trail shows it. Nothing depends on this running: every query that offers or takes a seat compares the hold's
   * own deadline with the clock, so a slot is free the second its hold expires even if this never runs again.
   */
  async releaseExpiredSlotHolds(now = new Date()): Promise<number> {
    const due = await this.prisma.slotHold.findMany({
      where: { releasedAt: null, expiresAt: { lte: now } },
      select: { id: true, bookingId: true, slotId: true },
      take: 200,
    });
    let n = 0;
    for (const hold of due) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const changed = await tx.slotHold.updateMany({
            where: { id: hold.id, releasedAt: null },
            data: { releasedAt: now, releaseReason: 'EXPIRED' },
          });
          if (changed.count !== 1) return;
          if (hold.bookingId) {
            await tx.bookingEvent.create({
              data: {
                bookingId: hold.bookingId,
                eventType: 'WAITLIST_HOLD_RELEASED',
                metadata: { slotId: hold.slotId, reason: 'EXPIRED' },
              },
            });
          }
          await tx.auditLog.create({
            data: {
              action: 'WAITLIST_HOLD_RELEASED',
              entityType: 'SLOT_HOLD',
              entityId: hold.id,
              actorType: 'SYSTEM',
              metadata: { slotId: hold.slotId, bookingId: hold.bookingId, reason: 'EXPIRED' },
            },
          });
          n += 1;
        });
      } catch (e) {
        this.logger.warn(`hold release failed for ${hold.id}: ${(e as Error).message}`);
      }
    }
    return n;
  }

  private async releaseSlot(tx: Prisma.TransactionClient, slotId: string) {
    const released = await tx.$executeRaw(
      Prisma.sql`UPDATE ${Prisma.raw(sqlTable('availability_slots'))} SET booked_count = booked_count - 1 WHERE id = ${slotId}::uuid AND booked_count > 0`,
    );
    if (released !== 1)
      throw new ConflictException({ code: 'BOOKING_SLOT_RELEASE_FAILED', message: 'Slot capacity could not be released safely' });
  }

  private async recordTransition(
    tx: Prisma.TransactionClient,
    bookingId: string,
    actorUserId: string | null,
    eventType: string,
    oldStatus: BookingStatus,
    newStatus: BookingStatus,
    reason?: string,
    metadata?: Prisma.InputJsonValue,
    adminId?: string,
  ) {
    if (oldStatus !== newStatus) assertTransition(oldStatus, newStatus); // same-status events (reschedule, token reissue) are not transitions
    // An administrator is not a staff user, so the audit row says ADMIN and carries the admin id in its metadata.
    const auditMetadata: Prisma.InputJsonValue | undefined = adminId
      ? ({
          ...(metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : {}),
          platformAdminId: adminId,
        } as Prisma.InputJsonValue)
      : metadata;
    // An administrator is not a staff user, so the event names them in its own column instead of a null actor.
    await tx.bookingEvent.create({
      data: {
        bookingId,
        actorUserId,
        actorPlatformAdminId: adminId ?? null,
        eventType,
        oldStatus,
        newStatus,
        reason: reason?.trim(),
        metadata,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        actorType: adminId ? AuditActorType.ADMIN : actorUserId ? AuditActorType.USER : AuditActorType.SYSTEM,
        action: eventType,
        entityType: 'BOOKING',
        entityId: bookingId,
        reason: reason?.trim(),
        metadata: auditMetadata,
      },
    });
  }

  private async enqueue(tx: Prisma.TransactionClient, bookingId: string, eventType: string) {
    await tx.notificationOutbox.create({
      data: {
        eventKey: `${eventType.toLowerCase()}:${bookingId}:${randomBytes(4).toString('hex')}`,
        eventType,
        aggregateType: 'BOOKING',
        aggregateId: bookingId,
        payload: { bookingId },
      },
    });
  }

  /**
   * «اعرف دورك»: how many patients are ahead of this one today at the same branch.
   *
   * Counted from the bookings that are already confirmed for the same Cairo day and start earlier, so the number is
   * the clinic's own list rather than an estimate. Nothing is returned for a booking that is not confirmed yet, or one
   * with no agreed time: a queue position without a time would be a guess dressed as a fact.
   */
  private async queueAhead(booking: { id: string; branchId: string; status: BookingStatus; confirmedStartAt: Date | null }) {
    if (!booking.confirmedStartAt) return null;
    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.CHECKED_IN) return null;
    const dayStart = cairoDayStart(booking.confirmedStartAt);
    const ahead = await this.prisma.booking.count({
      where: {
        branchId: booking.branchId,
        id: { not: booking.id },
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
        confirmedStartAt: { gte: dayStart, lt: booking.confirmedStartAt },
      },
    });
    return { ahead, position: ahead + 1 };
  }

  /**
   * The clinic's waiting screen: today's list at one branch, in the order the clinic will see people, with the patient
   * reduced to a first name and a letter. It is a public read because the screen hangs on a wall and the patient's own
   * phone reads the same list after scanning the code at the door — and it carries nothing but that short label, the
   * time, and the position, so a name on a shared screen is never the whole name.
   */
  /**
   * «الطابور الحي» is a switch, not a page: the platform switch LIVE_QUEUE above the clinic's own, both off until the
   * owner opens them. A clinic that never asked for it answers «مقفول» and not one patient's name, which is also what
   * keeps the wall screen from appearing at a clinic that does not run it.
   */
  private async queueOpenFor(branchId: string): Promise<boolean> {
    if (!(await this.features.isOn('LIVE_QUEUE'))) return false;
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { isActive: true, organization: { select: { queueEnabled: true } } },
    });
    return branch?.isActive === true && branch.organization.queueEnabled === true;
  }

  /** Today's rows on one branch, in the order the clinic will see people. Cairo's day, like every other day view. */
  private async queueRows(branchId: string, now = new Date()) {
    const dayStart = cairoDayStart(now);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    return this.prisma.booking.findMany({
      // The same rule the month counter reads: a seeded booking is not a patient. A row named «تجربة» at the top of the
      // door screen is a name nobody in the waiting room is, it takes «الدور الحالي» from the patient actually in the
      // room, and it pushes every real turn down by one. The desk reads this list too, so it does not see the row either.
      where: publicBookingWhere({
        branchId,
        status: { in: [...ON_BOARD] },
        confirmedStartAt: { gte: dayStart, lt: dayEnd },
      }),
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        status: true,
        confirmedStartAt: true,
        branchService: { select: { medicalService: { select: { nameAr: true } } } },
        doctor: { select: { fullName: true } },
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
  }

  /**
   * The clinic's waiting screen: today's list at one branch, in the order the clinic will see people, with the patient
   * reduced to a first name and a letter. It is a public read because the screen hangs on a wall and the patient's own
   * phone reads the same list after scanning the code at the door — and it carries nothing but that short label, the
   * time, and the position, so a name on a shared screen is never the whole name.
   */
  async publicQueue(branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        isActive: true,
        organization: { select: { name: true, type: true, verificationStatus: true, queueEnabled: true } },
      },
    });
    if (!branch || !branch.isActive) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    const now = new Date();
    const head = { id: branch.id, name: branch.name, organizationName: branch.organization.name };
    if (!(await this.features.isOn('LIVE_QUEUE')) || branch.organization.queueEnabled !== true) {
      return { enabled: false as const, branch: head, now: null, waiting: 0, list: [], updatedAt: now.toISOString() };
    }
    const rows = await this.queueRows(branchId, now);
    const view = buildQueue(
      rows.map((row) => ({ id: row.id, status: row.status, startsAt: row.confirmedStartAt })),
      now,
    );
    // The wall shows the people still to be seen and the one in the room. A finished visit and a no-show stay on the
    // desk's board, but a screen in the waiting room has no business naming them.
    const list = view.rows
      .filter((row) => row.entry.status === BookingStatus.CONFIRMED || row.entry.status === BookingStatus.CHECKED_IN)
      .map((row) => {
        const source = rows.find((candidate) => candidate.id === row.entry.id)!;
        return {
          position: row.position,
          label: reviewLabel(source.patientNameSnapshot),
          startsAt: source.confirmedStartAt,
          state: row.state,
        };
      });
    const onScreen = view.rows.find((row) => row.state === 'NOW');
    const currentRow = onScreen ? rows.find((candidate) => candidate.id === onScreen.entry.id) : undefined;
    return {
      enabled: true as const,
      branch: head,
      now:
        currentRow && onScreen?.position
          ? { position: onScreen.position, label: reviewLabel(currentRow.patientNameSnapshot), startsAt: currentRow.confirmedStartAt }
          : null,
      waiting: list.filter((row) => row.state === 'WAITING').length,
      list,
      updatedAt: now.toISOString(),
    };
  }

  /**
   * «دورك»: where one booking stands in the queue right now, for the patient's own tracking page.
   *
   * Read with the same management token that shows the booking, and answered only while the clinic runs the queue. It
   * carries the patient's own place and the number of people before them, never another patient's name or time.
   */
  async patientQueue(reference: string, token: string) {
    const booking = await this.findPublicManaged(reference, token);
    const row = await this.prisma.booking.findUnique({
      where: { id: booking.id },
      select: {
        id: true,
        branchId: true,
        status: true,
        confirmedStartAt: true,
        // A booking reaches its branch through the service it is on: there is no direct branch relation to walk.
        branchService: { select: { branch: { select: { name: true, organization: { select: { name: true, queueEnabled: true } } } } } },
      },
    });
    if (!row) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    const now = new Date();
    if (!(await this.queueOpenFor(row.branchId))) return { enabled: false as const, updatedAt: now.toISOString() };
    const clinic = { name: row.branchService.branch.organization.name, branch: row.branchService.branch.name };
    const today = !!row.confirmedStartAt && cairoDayKey(row.confirmedStartAt) === cairoDayKey(now);
    if (!today || !ON_BOARD.includes(row.status)) {
      // Not today's visit: the queue answers about today only, and says so instead of inventing a place.
      return {
        enabled: true as const,
        onBoard: false,
        clinic,
        status: row.status,
        state: null,
        position: null,
        ahead: null,
        waiting: 0,
        updatedAt: now.toISOString(),
      };
    }
    const rows = await this.queueRows(row.branchId, now);
    const view = buildQueue(
      rows.map((candidate) => ({ id: candidate.id, status: candidate.status, startsAt: candidate.confirmedStartAt })),
      now,
    );
    // The place only exists while the patient is still in the queue; the state is the row's own, so a visit the clinic
    // closed reads «تم» and a patient who did not come reads «لم يحضر» instead of the card simply disappearing.
    const place = view.placeOf(row.id);
    const state = view.rows.find((candidate) => candidate.entry.id === row.id)?.state ?? null;
    return {
      enabled: true as const,
      onBoard: true,
      clinic,
      status: row.status,
      state,
      position: place?.position ?? null,
      ahead: place?.ahead ?? null,
      waiting: view.waiting,
      updatedAt: now.toISOString(),
    };
  }

  /**
   * The desk's own board: the whole day at one branch, with every status, full names for the people working there, and
   * the place each patient holds. Same read as the wall and the phone, so the three cannot disagree.
   */
  async deskQueue(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, isActive: true, organizationId: true, organization: { select: { name: true, queueEnabled: true } } },
    });
    if (!branch || branch.organizationId !== organizationId || !branch.isActive)
      throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    const now = new Date();
    const head = { id: branch.id, name: branch.name, organizationName: branch.organization.name };
    if (!(await this.features.isOn('LIVE_QUEUE')) || branch.organization.queueEnabled !== true) {
      return {
        enabled: false as const,
        branch: head,
        counts: { waiting: 0, inProgress: 0, done: 0, noShow: 0 },
        list: [],
        updatedAt: now.toISOString(),
      };
    }
    const rows = await this.queueRows(branchId, now);
    const view = buildQueue(
      rows.map((row) => ({ id: row.id, status: row.status, startsAt: row.confirmedStartAt })),
      now,
    );
    const list = view.rows.map((row) => {
      const source = rows.find((candidate) => candidate.id === row.entry.id)!;
      return {
        id: source.id,
        publicReference: source.publicReference,
        name: source.patientNameSnapshot,
        service: source.branchService.medicalService.nameAr,
        doctor: source.doctor?.fullName ?? null,
        startsAt: source.confirmedStartAt,
        status: source.status,
        position: row.position,
        state: row.state,
      };
    });
    return {
      enabled: true as const,
      branch: head,
      counts: { waiting: view.waiting, inProgress: view.inProgress, done: view.done, noShow: view.noShow },
      list,
      updatedAt: now.toISOString(),
    };
  }

  /**
   * What the patient said about the visit, written from their own tracking page with the same management token that
   * lets them see or cancel the booking. One per booking, and only once the visit has happened: the clinic closes it,
   * or its time has passed. The name is cut to a first name and a letter before it is stored, because a review is read
   * on screens that get shared.
   */
  async submitReview(reference: string, token: string, rating: number, comment?: string) {
    const booking = await this.findPublicManaged(reference, token);
    const row = await this.prisma.booking.findUnique({
      where: { id: booking.id },
      select: {
        id: true,
        status: true,
        confirmedStartAt: true,
        doctorId: true,
        branchId: true,
        patientNameSnapshot: true,
        review: { select: { id: true } },
      },
    });
    if (!row) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    const happened =
      row.status === BookingStatus.COMPLETED ||
      (!!row.confirmedStartAt &&
        row.confirmedStartAt.getTime() + 15 * 60_000 < Date.now() &&
        (row.status === BookingStatus.CONFIRMED || row.status === BookingStatus.CHECKED_IN));
    if (!happened) throw new ConflictException({ code: 'VISIT_NOT_FINISHED', message: 'The visit has not happened yet' });
    if (row.review) throw new ConflictException({ code: 'ALREADY_REVIEWED', message: 'This visit already has a review' });
    const created = await this.prisma.visitReview.create({
      data: {
        bookingId: row.id,
        doctorId: row.doctorId,
        branchId: row.branchId,
        rating,
        comment: comment?.trim() ? comment.trim().slice(0, 600) : null,
        patientLabel: reviewLabel(row.patientNameSnapshot),
      },
      select: { id: true, rating: true, comment: true, patientLabel: true, createdAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        action: 'VISIT_REVIEW_CREATED',
        entityType: 'BOOKING',
        entityId: row.id,
        actorType: AuditActorType.SYSTEM,
        metadata: { rating },
      },
    });
    return created;
  }

  /**
   * «كود واتساب»: a replacement code for a booking the caller already proves they hold, with the same management token
   * that lets them see, reschedule or cancel it. The old code stops working at the same moment.
   */
  async resendBookingCode(reference: string, token: string) {
    const booking = await this.findPublicManaged(reference, token);
    return this.codes.reissue(booking.id);
  }

  /**
   * The desk types the six digits the patient sent to the clinic's WhatsApp. The booking is read through the same
   * organization/branch scope as every other desk action, so a code can only ever be confirmed by the clinic it belongs
   * to, and the whole thing is one transaction: the code is marked and the booking's history says who did it and when.
   */
  async verifyBookingCode(organizationId: string, branchId: string, bookingId: string, code: string, actorUserId: string) {
    if (!(await this.codes.isOpen())) throw new ConflictException('خدمة كود الواتساب مقفولة دلوقتي.');
    return this.prisma.$transaction(async (tx) => {
      const current = await this.getScopedBooking(tx, organizationId, branchId, bookingId);
      if (!['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(current.status))
        throw new ConflictException('الحجز ده مش شغال، فمفيش كود يتأكد.');
      const result = await this.codes.verify(bookingId, code, actorUserId);
      await tx.bookingEvent.create({
        data: { bookingId, actorUserId, eventType: 'BOOKING_CODE_VERIFIED', metadata: { already: result.already } },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: 'USER',
          action: 'BOOKING_CODE_VERIFIED',
          entityType: 'BOOKING',
          entityId: bookingId,
          metadata: { already: result.already },
        },
      });
      return { verified: true, already: result.already, status: current.status };
    });
  }

  /**
   * The desk says the message never arrived. The booking is cancelled through the same path every other cancellation
   * takes — the slot is released, the queue moves up, the clinic's own history keeps the reason — and only then is the
   * code marked refused. A refusal that could not cancel anything leaves the code alone, so the two never disagree.
   */
  async rejectBookingCode(organizationId: string, branchId: string, bookingId: string, reason: string | undefined, actorUserId: string) {
    if (!(await this.codes.isOpen())) throw new ConflictException('خدمة كود الواتساب مقفولة دلوقتي.');
    const current = await this.prisma.$transaction((tx) => this.getScopedBooking(tx, organizationId, branchId, bookingId));
    if (!['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(current.status)) throw new ConflictException('الحجز ده مش شغال أصلاً.');
    // A code the desk already confirmed cannot then be refused: the message did arrive, and cancelling the booking is a
    // different action with its own button and its own reason.
    const code = await this.prisma.bookingCode.findUnique({ where: { bookingId }, select: { status: true } });
    if (code?.status === 'VERIFIED') throw new ConflictException('الكود ده اتأكد خلاص. لو عايز تلغي الحجز، الغيه من «الحجوزات».');
    const note = reason?.trim() ? `الكود ما وصلش: ${reason.trim()}` : 'الكود ما وصلش من المريض على واتساب';
    await this.cancelForStaff(organizationId, branchId, bookingId, actorUserId, note);
    await this.codes.markRejected(bookingId, reason?.trim() ?? null, actorUserId);
    return { rejected: true };
  }

  private async findPublicManaged(reference: string, token: string) {
    const booking = await this.prisma.booking.findUnique({ where: { publicReference: reference } });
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
