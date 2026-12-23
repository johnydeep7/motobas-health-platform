import { ConflictException, Injectable, Logger } from '@nestjs/common';
import * as webPush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import type { PushSubscriptionDto } from '../patient-push/patient-push.dto';

/** A phone, a tablet and a laptop; past that it is no longer one person's own devices. */
export const MAX_ADMIN_SUBSCRIPTIONS = 5;

/** Where a tapped alert lands: the panel that holds the booking. */
export const ADMIN_BOOKING_URL = '/admin/manage';

export type BookingAlert = { title: string; body: string; tag: string; url: string };

/**
 * The first word of a patient's name, and nothing else about the patient.
 * A notification is read on a lock screen in front of whoever is nearby, so it carries the name the clinic needs to
 * recognise the visit and never a phone number, a reference or a reason for the visit.
 */
export function firstNameOf(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  return first.slice(0, 40);
}

/**
 * What the owner reads: the clinic, the appointment on the Cairo clock, and the patient's first name.
 * A request booking has no confirmed time yet, so it says the time is the one the patient asked for instead of
 * presenting a preference as an appointment.
 */
export function bookingAlert(input: {
  organizationName: string;
  patientName: string;
  start: Date;
  pending: boolean;
  reference: string;
}): BookingAlert {
  const when = new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(input.start);
  return {
    title: input.pending ? 'طلب حجز جديد على ميعاد' : 'حجز جديد على ميعاد',
    body: `${input.organizationName} · ${input.pending ? 'الوقت المطلوب ' : ''}${when}\n${firstNameOf(input.patientName)}`,
    tag: `admin-booking-${input.reference}`,
    url: ADMIN_BOOKING_URL,
  };
}

/**
 * The owner's phone, told the moment a booking is made.
 *
 * Same free path as the patient reminders and no new service: the browser subscribes to the push service it already
 * has, the API signs the alert with the VAPID key pair it already holds, and the push service delivers it even when the
 * panel is closed. Nothing here is in the booking's way: the caller hands over a booking id and returns, the alert is
 * sent afterwards, and every failure ends in a log line and a row saying so rather than in a failed booking.
 */
@Injectable()
export class AdminBookingPushService {
  private readonly logger = new Logger('AdminBookingPush');
  private vapidReady = false;

  constructor(private readonly prisma: PrismaService) {}

  get publicKey(): string | null {
    return process.env.WEB_PUSH_PUBLIC_KEY?.trim() || null;
  }
  private get privateKey(): string | null {
    return process.env.WEB_PUSH_PRIVATE_KEY?.trim() || null;
  }

  /** Off unless the server holds the key pair the patient reminders already use. */
  get enabled(): boolean {
    return Boolean(this.publicKey && this.privateKey);
  }

  private prepare(): void {
    if (this.vapidReady || !this.enabled) return;
    webPush.setVapidDetails(process.env.WEB_PUSH_SUBJECT?.trim() || 'mailto:johanydeep779@gmail.com', this.publicKey!, this.privateKey!);
    this.vapidReady = true;
  }

  /** What the panel needs to draw the switch: whether the server can send, with which key, and this account's devices. */
  async status(adminId: string) {
    const devices = await this.prisma.platformAdminPushSubscription.findMany({
      where: { adminId },
      select: { endpoint: true, createdAt: true, lastSeenAt: true, lastAttemptAt: true, lastError: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    return { enabled: this.enabled, publicKey: this.publicKey, devices };
  }

  /** A browser asks for booking alerts while the owner is signed in. The same browser re-registering updates its keys. */
  async subscribe(adminId: string, subscription: PushSubscriptionDto) {
    const others = await this.prisma.platformAdminPushSubscription.count({ where: { adminId, endpoint: { not: subscription.endpoint } } });
    if (others >= MAX_ADMIN_SUBSCRIPTIONS)
      throw new ConflictException('عدد الأجهزة اللي عليها التنبيهات وصل الحد. اقفل واحد قبل ما تضيف جهاز جديد.');
    await this.prisma.platformAdminPushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: { adminId, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, lastSeenAt: new Date() },
      create: { adminId, endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    });
    return { ok: true };
  }

  /** The owner turns the alerts off on this browser, or the push service says the browser is gone. */
  async unsubscribe(adminId: string, endpoint: string) {
    const gone = await this.prisma.platformAdminPushSubscription.deleteMany({ where: { adminId, endpoint } });
    return { ok: true, removed: gone.count };
  }

  /**
   * Fire and forget: the booking has already been committed and its answer is on its way, so this only schedules the
   * alert. Nothing the push does can delay the booking or fail it, which is why the promise is never awaited here.
   */
  notifyCreated(bookingId: string): void {
    if (!this.enabled) return;
    setImmediate(() => {
      void this.sendBooking(bookingId).catch((e) => this.logger.warn(`booking alert not sent: ${(e as Error).message}`));
    });
  }

  /** The booking, read once, in the shape the alert needs. */
  private async alertFor(bookingId: string): Promise<BookingAlert | null> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        patientNameSnapshot: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        publicReference: true,
        branchService: { select: { branch: { select: { organization: { select: { name: true } } } } } },
      },
    });
    if (!booking || booking.status === 'CANCELLED') return null;
    const start = booking.confirmedStartAt ?? booking.preferredStartAt;
    if (!start) return null;
    return bookingAlert({
      organizationName: booking.branchService.branch.organization.name,
      patientName: booking.patientNameSnapshot,
      start,
      pending: booking.status === 'PENDING',
      reference: booking.publicReference,
    });
  }

  /** Sends the alert for one booking to every device the owner registered. Returns what actually went out. */
  async sendBooking(bookingId: string): Promise<{ sent: number; failed: number }> {
    if (!this.enabled) return { sent: 0, failed: 0 };
    const alert = await this.alertFor(bookingId);
    if (!alert) return { sent: 0, failed: 0 };
    const devices = await this.prisma.platformAdminPushSubscription.findMany({
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    return this.deliver(devices, alert);
  }

  /** A sample alert, so the owner can prove the phone is really listening before he trusts it with a real booking. */
  async sendTest(adminId: string): Promise<{ sent: number; failed: number }> {
    if (!this.enabled) return { sent: 0, failed: 0 };
    const devices = await this.prisma.platformAdminPushSubscription.findMany({
      where: { adminId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    return this.deliver(devices, {
      title: 'تنبيه تجريبي من ميعاد',
      body: 'كده تمام، أول حجز جديد هيوصلك على الجهاز ده.',
      tag: 'admin-booking-test',
      url: ADMIN_BOOKING_URL,
    });
  }

  /** One attempt per device, bounded in time; a browser the push service has forgotten is dropped instead of retried. */
  private async deliver(devices: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>, alert: BookingAlert) {
    if (!devices.length) return { sent: 0, failed: 0 };
    this.prepare();
    const payload = JSON.stringify(alert);
    let sent = 0;
    let failed = 0;
    for (const row of devices) {
      try {
        await webPush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 3_600,
          urgency: 'high',
          timeout: 10_000,
        });
        await this.prisma.platformAdminPushSubscription
          .update({
            where: { id: row.id },
            data: { lastSeenAt: new Date(), lastAttemptAt: new Date(), lastError: null },
          })
          .catch(() => undefined);
        sent += 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // The browser is gone (uninstalled, permission revoked, profile wiped). Forget it rather than retry for ever.
          await this.prisma.platformAdminPushSubscription.delete({ where: { id: row.id } }).catch(() => undefined);
          continue;
        }
        failed += 1;
        await this.prisma.platformAdminPushSubscription
          .update({
            where: { id: row.id },
            data: { lastAttemptAt: new Date(), lastError: String((e as Error).message).slice(0, 300) },
          })
          .catch(() => undefined);
        this.logger.warn(`booking alert failed: ${(e as Error).message}`);
      }
    }
    return { sent, failed };
  }
}
