import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingProvider, RecipientNotReachableError } from './messaging.provider';
import { PushProvider } from './push.provider';
import { HOLD_FORWARD_MS, MAX_ATTEMPTS, RELEASE_MAX_AGE_MS, WHATSAPP_HELD, WHATSAPP_HELD_STALE } from './outbox-state';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { PATIENT_TEMPLATES } from './templates';
import { StaffInboxService } from '../inbox/staff-inbox.service';
import { isDeliverablePhone } from '../booking/phone';
import { sqlTable } from '../common/db-schema';
import { WhatsAppService } from './whatsapp/whatsapp.service';
import { WhatsAppSendError } from './whatsapp/whatsapp.provider';
import { queueSoonTargets } from '../patient-push/reminder-window';
import { cairoDayStart } from '../directory/open-now';

/** The booking facts a patient message needs, and nothing else about the patient. */
interface OutboxBooking {
  id: string;
  branchId: string;
  publicReference: string;
  patientPhoneSnapshot: string;
  confirmedStartAt: Date | null;
  organizationName: string;
}

@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: MessagingProvider,
    private readonly push: PushProvider,
    private readonly heartbeat: JobHeartbeatService,
    private readonly inbox: StaffInboxService,
    /** «واتساب للمريض». Off by default: the queue then holds every patient message instead of sending it. */
    private readonly whatsapp: WhatsAppService = new WhatsAppService(),
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_OUTBOX_DISPATCHER === 'true') return;
    // A switch that was turned on after a stretch of held messages releases the recent ones on the next boot, so the
    // bookings taken while the owner was deciding still hear from the clinic.
    if (this.whatsapp.enabled)
      void this.releaseHeld()
        .then((n) => n && this.heartbeat.beat('notification-outbox', true, `released ${n} held for WhatsApp`))
        .catch((e) => this.logger.warn(`whatsapp release: ${(e as Error).message}`));
    // Five minutes, not thirty seconds: on the free Neon plan every poll opens a connection and resets the compute's
    // five-minute idle timer, so anything faster keeps the database awake for as long as the container is up (measured
    // 2027-01-02: a 12 h/day warm window alone was ~93 CU-h of the 100 CU-h monthly allowance, with no visitor at all).
    // A new booking's bell and confirmation still go out at once through kick(); this timer is the safety net for
    // reminders and retries, where a few minutes' delay changes nothing.
    this.timer = setInterval(() => void this.tick(), Number(process.env.OUTBOX_INTERVAL_MS) || 5 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.kickTimer) clearTimeout(this.kickTimer);
  }

  private kickTimer?: NodeJS.Timeout;

  /**
   * Run one dispatch pass now instead of waiting for the next tick. The clinic's bell is fed from the same outbox row,
   * so a 30 second interval meant a receptionist heard about a booking half a minute after the patient made it.
   * A pass scheduled here is coalesced: while one is pending, more kicks do not queue more passes, so a burst of
   * bookings costs one pass rather than one per booking. The interval stays as the safety net for reminders and retries.
   */
  kick(delayMs = 250): void {
    if (process.env.DISABLE_OUTBOX_DISPATCHER === 'true' || this.kickTimer) return;
    this.kickTimer = setTimeout(() => {
      this.kickTimer = undefined;
      void this.dispatchBatch()
        .then((sent) => this.heartbeat.beat('notification-outbox', true, `kicked, sent ${sent}`))
        .catch((e) => {
          this.heartbeat.beat('notification-outbox', false, (e as Error).message);
          this.logger.error(e);
        });
    }, delayMs);
    this.kickTimer.unref();
  }

  /** One pass: queue what became due, then send what is queued. The result is reported as a heartbeat either way. */
  private async tick(): Promise<void> {
    try {
      const queued = await this.enqueueReminders();
      const soon = await this.enqueueQueueSoon();
      const released = await this.releaseHeld();
      const sent = await this.dispatchBatch();
      this.heartbeat.beat(
        'notification-outbox',
        true,
        `queued ${queued + soon}, released ${released}, sent ${sent}${this.deliveryAvailable() ? '' : ' (held for WhatsApp)'}`,
      );
    } catch (e) {
      this.heartbeat.beat('notification-outbox', false, (e as Error).message);
      this.logger.error(e);
    }
  }

  /** True when a patient message has somewhere to go right now: the WhatsApp switch is on, or another channel works. */
  private deliveryAvailable(): boolean {
    return this.whatsapp.ready || this.provider.canDeliver;
  }

  /**
   * Queues one reminder for each confirmed booking that starts within REMINDER_HOURS (default 24).
   * The event key includes the start time, so a rescheduled booking gets a fresh reminder and a booking never gets two for the same time.
   * A booking made less than REMINDER_MIN_AGE_HOURS ago is skipped: the patient has just had the confirmation, and a
   * "reminder" minutes later reads like a duplicate. It is still picked up on a later pass while the visit is in range.
   */
  async enqueueReminders(): Promise<number> {
    const hours = Number(process.env.REMINDER_HOURS) || 24;
    const rawMinAge = process.env.REMINDER_MIN_AGE_HOURS;
    const parsedMinAge = rawMinAge === undefined || rawMinAge.trim() === '' ? NaN : Number(rawMinAge);
    // 0 is a valid setting (no minimum age), so only an unset, blank or invalid value falls back to the default of 3.
    const minAgeHours = Number.isFinite(parsedMinAge) && parsedMinAge >= 0 ? parsedMinAge : 3;
    const now = new Date();
    const due = await this.prisma.booking.findMany({
      where: {
        status: 'CONFIRMED',
        confirmedStartAt: { gt: now, lte: new Date(now.getTime() + hours * 3_600_000) },
        createdAt: { lte: new Date(now.getTime() - minAgeHours * 3_600_000) },
      },
      select: { id: true, confirmedStartAt: true },
      take: 200,
    });
    let n = 0;
    for (const b of due) {
      const r = await this.prisma.notificationOutbox.createMany({
        data: [
          {
            eventKey: `BOOKING_REMINDER:${b.id}:${b.confirmedStartAt!.getTime()}`,
            eventType: 'BOOKING_REMINDER',
            aggregateType: 'BOOKING',
            aggregateId: b.id,
            payload: {},
          },
        ],
        skipDuplicates: true,
      });
      n += r.count;
    }
    return n;
  }

  /**
   * «دورك قرّب»: the next three turns at each branch are queued once per visit, in the order the clinic will see them.
   *
   * The same rule the free browser reminder uses (`queueSoonTargets`), queued here rather than sent from that job, so a
   * clinic whose patients have no browser open still gets the message — and so the queue is the one place that knows
   * what is waiting. The event key carries the appointment instant: a rescheduled visit gets a fresh alert, a repeat
   * pass never duplicates one.
   */
  async enqueueQueueSoon(now: Date = new Date()): Promise<number> {
    const dayStart = cairoDayStart(now);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const rows = await this.prisma.booking.findMany({
      where: { status: { in: ['CONFIRMED', 'CHECKED_IN'] }, confirmedStartAt: { gte: now, lt: dayEnd } },
      select: { id: true, branchId: true, confirmedStartAt: true },
      orderBy: [{ branchId: 'asc' }, { confirmedStartAt: 'asc' }],
      take: 500,
    });
    const targets = queueSoonTargets(rows);
    if (!targets.length) return 0;
    const r = await this.prisma.notificationOutbox.createMany({
      data: targets.map((b) => ({
        eventKey: `QUEUE_SOON:${b.id}:${b.confirmedStartAt!.getTime()}`,
        eventType: 'QUEUE_SOON',
        aggregateType: 'BOOKING',
        aggregateId: b.id,
        payload: {},
      })),
      skipDuplicates: true,
    });
    return r.count;
  }

  /**
   * The switch was turned on: send what was held recently, and close what is too old to be useful.
   * A reminder for an appointment that has already passed is not a reminder, it is noise on a patient's phone, so a
   * held row older than RELEASE_MAX_AGE_MS is closed with its own reason instead of going out.
   */
  async releaseHeld(now: Date = new Date()): Promise<number> {
    if (!this.whatsapp.enabled) return 0;
    const cutoff = new Date(now.getTime() - RELEASE_MAX_AGE_MS);
    const stale = await this.prisma.notificationOutbox.updateMany({
      where: { lastError: WHATSAPP_HELD, createdAt: { lt: cutoff } },
      data: { processedAt: now, lastError: WHATSAPP_HELD_STALE },
    });
    const fresh = await this.prisma.notificationOutbox.updateMany({
      where: { lastError: WHATSAPP_HELD, createdAt: { gte: cutoff } },
      data: { lastError: null, availableAt: now },
    });
    if (fresh.count || stale.count) this.logger.log(`whatsapp release: ${fresh.count} released, ${stale.count} closed as stale`);
    return fresh.count;
  }

  /** Claims rows with SKIP LOCKED so several API instances never double-send. Returns number sent. */
  async dispatchBatch(limit = 20): Promise<number> {
    let sent = 0;
    const rows = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM ${Prisma.raw(sqlTable('notification_outbox'))}
        WHERE processed_at IS NULL AND available_at <= NOW() AND attempt_count < ${MAX_ATTEMPTS}
        ORDER BY created_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`);
      const ids = claimed.map((r) => r.id);
      // Push availability forward so concurrent dispatchers skip these rows while we send.
      if (ids.length)
        await tx.notificationOutbox.updateMany({ where: { id: { in: ids } }, data: { availableAt: new Date(Date.now() + 2 * 60_000) } });
      return ids;
    });
    for (const id of rows) {
      const item = await this.prisma.notificationOutbox.findUnique({ where: { id } });
      if (!item) continue;
      // The clinic's bell is fed from this same outbox row, before any delivery attempt: an in-app notification must
      // exist even when no messaging channel does, because that is the only way the clinic hears about the booking.
      await this.inbox.recordFromOutbox(item).catch((e) => this.logger.warn(`staff inbox: ${(e as Error).message}`));
      // The clinic's phone is a staff surface, not a patient message: the push goes out whether or not a patient
      // messaging channel exists, or a clinic whose only channel is the app never hears about a booking at all.
      // Best-effort and before the delivery gate below, so a push failure cannot change how the message is recorded.
      if (item.eventType === 'BOOKING_CREATED' && item.aggregateType === 'BOOKING') {
        await this.pushToStaff(item.aggregateId).catch((e) => this.logger.warn(`push failed: ${(e as Error).message}`));
      }

      const patientEvent = item.aggregateType === 'BOOKING' && PATIENT_TEMPLATES[item.eventType] ? item.eventType : null;
      const booking = patientEvent ? await this.loadBooking(item.aggregateId) : null;

      // «واتساب للمريض» first: when the switch is on and the event has an approved template, this is the channel the
      // patient hears from. Everything below it is the fallback for a switch that is off.
      if (this.whatsapp.ready && patientEvent && booking && isDeliverablePhone(booking.patientPhoneSnapshot)) {
        const ahead = patientEvent === 'QUEUE_SOON' ? await this.aheadOf(booking) : undefined;
        const message = this.whatsapp.messageFor(
          patientEvent,
          {
            publicReference: booking.publicReference,
            patientPhoneSnapshot: booking.patientPhoneSnapshot,
            confirmedStartAt: booking.confirmedStartAt,
            organizationName: booking.organizationName,
          },
          ahead,
        );
        if (message) {
          try {
            await this.whatsapp.channel.send(message);
            await this.prisma.notificationOutbox.update({
              where: { id },
              data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: null },
            });
            sent += 1;
          } catch (e) {
            await this.onWhatsAppFailure(id, item, e, item.attemptCount + 1);
          }
          continue;
        }
      }

      // Nothing can leave the building without a channel. While the WhatsApp switch is off, the row is held («مشتبك»)
      // rather than written off: it keeps its place so the owner can see the queue he is deciding about, and turning the
      // switch on releases it. The clinic's bell still tells staff to call the patient in the meantime.
      if (!this.provider.canDeliver) {
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { lastError: WHATSAPP_HELD, availableAt: new Date(Date.now() + HOLD_FORWARD_MS) },
        });
        await this.inbox.recordUndelivered(item, WHATSAPP_HELD).catch((e) => this.logger.warn(`staff inbox: ${(e as Error).message}`));
        continue;
      }
      try {
        if (patientEvent && booking && isDeliverablePhone(booking.patientPhoneSnapshot)) {
          const when = booking.confirmedStartAt
            ? `الميعاد: ${booking.confirmedStartAt.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' })}.`
            : '';
          await this.provider.send({
            to: booking.patientPhoneSnapshot,
            channel: 'WHATSAPP',
            kind: 'NOTIFICATION',
            text: PATIENT_TEMPLATES[item.eventType].replace('{ref}', booking.publicReference).replace('{when}', when).trim(),
          });
        }
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: null },
        });
        sent += 1;
      } catch (e) {
        // "This patient cannot be reached on the configured channel" is the provider's own answer, whatever the
        // channel is. It is not retried: the patient has to link the channel first, and the clinic is told to call.
        const unreachable = e instanceof RecipientNotReachableError ? e : null;
        const reason = unreachable ? `patient not reachable on ${unreachable.provider}` : String((e as Error).message);
        await this.inbox.recordUndelivered(item, reason).catch((err) => this.logger.warn(`staff inbox: ${(err as Error).message}`));
        if (unreachable) {
          await this.prisma.notificationOutbox.update({
            where: { id },
            data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: reason },
          });
          continue;
        }
        await this.retryLater(id, item, String((e as Error).message));
      }
    }
    return sent;
  }

  /**
   * A WhatsApp send that failed: the error says whether another attempt could help.
   * A number that cannot receive the message, an unapproved template or a rejected token are all answers, not
   * accidents — the row stops, the clinic is told to call, and the panel shows the reason instead of retrying for ever.
   */
  private async onWhatsAppFailure(
    id: string,
    item: { id: string; eventKey: string; eventType: string; aggregateType: string; aggregateId: string },
    error: unknown,
    attempts: number,
  ) {
    const failure = error instanceof WhatsAppSendError ? error : null;
    const reason = `WHATSAPP: ${(error as Error).message}`.slice(0, 500);
    await this.inbox.recordUndelivered(item, reason).catch((e) => this.logger.warn(`staff inbox: ${(e as Error).message}`));
    if (failure?.retryable) {
      await this.prisma.notificationOutbox.update({
        where: { id },
        data: { attemptCount: attempts, lastError: reason, availableAt: new Date(Date.now() + Math.min(2 ** attempts, 60) * 60_000) },
      });
      return;
    }
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { processedAt: new Date(), attemptCount: attempts, lastError: reason },
    });
    this.logger.warn(
      `whatsapp refused booking=${item.aggregateId} event=${item.eventType} code=${failure?.code ?? 'unknown'} ${(error as Error).message}`,
    );
  }

  /** One more attempt later, with the same backoff the other channels use. */
  private async retryLater(id: string, item: { attemptCount: number }, reason: string) {
    const attempts = item.attemptCount + 1;
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: {
        attemptCount: attempts,
        lastError: reason.slice(0, 500),
        availableAt: new Date(Date.now() + Math.min(2 ** attempts, 60) * 60_000),
      },
    });
  }

  /** The booking facts a patient message needs: who to tell, which clinic, and when. */
  private async loadBooking(id: string): Promise<OutboxBooking | null> {
    const b = await this.prisma.booking.findUnique({
      where: { id },
      select: {
        id: true,
        branchId: true,
        publicReference: true,
        patientPhoneSnapshot: true,
        confirmedStartAt: true,
        branchService: { select: { branch: { select: { organization: { select: { name: true } } } } } },
      },
    });
    if (!b) return null;
    return {
      id: b.id,
      branchId: b.branchId,
      publicReference: b.publicReference,
      patientPhoneSnapshot: b.patientPhoneSnapshot,
      confirmedStartAt: b.confirmedStartAt,
      organizationName: b.branchService.branch.organization.name,
    };
  }

  /** «فاضل كام قبلك»: the count the clinic's own list shows, counted the same way the waiting screen counts it. */
  private async aheadOf(booking: { id: string; branchId: string; confirmedStartAt: Date | null }): Promise<number | undefined> {
    if (!booking.confirmedStartAt) return undefined;
    const dayStart = cairoDayStart(booking.confirmedStartAt);
    return this.prisma.booking.count({
      where: {
        branchId: booking.branchId,
        id: { not: booking.id },
        status: { in: ['CONFIRMED', 'CHECKED_IN'] },
        confirmedStartAt: { gte: dayStart, lt: booking.confirmedStartAt },
      },
    });
  }

  /** Best-effort: never blocks or retries the patient message. */
  private async pushToStaff(bookingId: string) {
    if (!this.push.enabled) return;
    const b = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        mode: true,
        branchId: true,
        branchService: { select: { doctor: { select: { userId: true } }, branch: { select: { organizationId: true } } } },
      },
    });
    if (!b) return;
    const members = await this.prisma.organizationMembership.findMany({
      where: {
        organizationId: b.branchService.branch.organizationId,
        status: 'ACTIVE',
        OR: [{ branchId: null }, { branchId: b.branchId }],
        role: { in: ['OWNER', 'MANAGER', 'RECEPTION'] },
      },
      select: { userId: true },
    });
    const userIds = new Set(members.map((m) => m.userId));
    if (b.branchService.doctor?.userId) userIds.add(b.branchService.doctor.userId);
    const devices = await this.prisma.deviceToken.findMany({ where: { userId: { in: [...userIds] } }, select: { token: true } });
    const dead = await this.push.send(
      devices.map((d) => ({
        to: d.token,
        title: b.mode === 'REQUEST' ? 'طلب حجز جديد' : 'حجز جديد',
        body: 'افتح التطبيق لمراجعة التفاصيل.',
        data: { type: 'booking', bookingId: b.id },
      })),
    );
    if (dead.length) await this.prisma.deviceToken.deleteMany({ where: { token: { in: dead } } });
  }
}
