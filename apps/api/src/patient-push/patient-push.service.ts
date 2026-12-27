import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import * as webPush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import type { PushSubscriptionDto } from './patient-push.dto';
import type { ReminderKind } from './reminder-window';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

/** Enough for a phone, a tablet and a home browser; past that it is not one patient's devices any more. */
export const MAX_SUBSCRIPTIONS_PER_BOOKING = 10;

/** Where a tapped reminder lands: the page that reopens this browser's own booking without typing the code again. */
export const REMINDER_URL = '/manage-booking';

export interface PatientPushConfig {
  /** True only when the server holds a VAPID key pair: without it the browser has nothing to subscribe to. */
  enabled: boolean;
  publicKey: string | null;
}

/**
 * Patient reminders over Web Push: no SMS provider, no WhatsApp account, no paid tier and no message quota.
 *
 * The browser subscribes to its own push service (Chrome/Firefox/Safari all run one for free) and hands the API an
 * endpoint plus two keys. The API signs each reminder with its own VAPID key pair, which lives in the server's
 * environment and never in the repo, and the push service delivers it even when the site is closed.
 *
 * Everything is keyed to the booking and gated by the booking's management token: a patient needs no account, and a
 * stranger who guesses a reference number gets nothing.
 */
@Injectable()
export class PatientPushService {
  private readonly logger = new Logger('PatientPush');
  private vapidReady = false;

  constructor(private readonly prisma: PrismaService) {}

  get publicKey(): string | null {
    return process.env.WEB_PUSH_PUBLIC_KEY?.trim() || null;
  }
  private get privateKey(): string | null {
    return process.env.WEB_PUSH_PRIVATE_KEY?.trim() || null;
  }

  /** Off unless the server was given a key pair: the site then hides the offer instead of failing at the last tap. */
  get enabled(): boolean {
    return Boolean(this.publicKey && this.privateKey);
  }

  config(): PatientPushConfig {
    return { enabled: this.enabled, publicKey: this.publicKey };
  }

  private prepare(): void {
    if (this.vapidReady || !this.enabled) return;
    webPush.setVapidDetails(process.env.WEB_PUSH_SUBJECT?.trim() || 'mailto:johanydeep779@gmail.com', this.publicKey!, this.privateKey!);
    this.vapidReady = true;
  }

  /** The booking, if the caller holds its management token. The same secret the manage page asks for. */
  private async managed(reference: string, token: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { publicReference: reference },
      select: { id: true, status: true, confirmedStartAt: true, manageTokenHash: true, manageTokenExpiresAt: true },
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

  /** A browser asks to be reminded about one booking. Re-subscribing the same browser updates its keys in place. */
  async subscribe(reference: string, token: string, subscription: PushSubscriptionDto) {
    const booking = await this.managed(reference, token);
    if (booking.status !== 'PENDING' && booking.status !== 'CONFIRMED') {
      throw new ConflictException('الحجز ده مش نشط، فمش هينفع يتفعل عليه تذكير.');
    }
    const others = await this.prisma.patientPushSubscription.count({
      where: { bookingId: booking.id, endpoint: { not: subscription.endpoint } },
    });
    if (others >= MAX_SUBSCRIPTIONS_PER_BOOKING) throw new ConflictException('عدد الأجهزة اللي مفعّلة على الحجز ده وصل الحد.');
    await this.prisma.patientPushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: { bookingId: booking.id, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, lastSeenAt: new Date() },
      create: { bookingId: booking.id, endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    });
    return { ok: true, status: booking.status, start: booking.confirmedStartAt?.toISOString() ?? null };
  }

  /** The patient turns the reminder off, or the browser says the subscription is gone. */
  async unsubscribe(reference: string, token: string, endpoint: string) {
    const booking = await this.managed(reference, token);
    const gone = await this.prisma.patientPushSubscription.deleteMany({ where: { bookingId: booking.id, endpoint } });
    return { ok: true, removed: gone.count };
  }

  /**
   * Sends one kind of reminder for one booking to every browser that asked for it.
   * Returns how many pushes went out. A booking that is not confirmed, or one with no browser subscribed, is a clean
   * skip: nothing is written and nothing is retried.
   */
  /**
   * One message the platform composed itself, to every browser that asked to be reminded about this booking.
   *
   * Used by «تذكير المتابعة», which is not tied to the appointment's own time: the doctor picks a day after the visit.
   * The same rules hold as for the timed reminders — nothing is sent to a browser that did not ask, a browser that is
   * gone is forgotten instead of retried for ever, and the caller is told how many pushes actually went out.
   */
  async sendMessage(bookingId: string, message: { title: string; body: string; tag: string; url: string }): Promise<number> {
    if (!this.enabled) return 0;
    const pending = await this.prisma.patientPushSubscription.findMany({
      where: { bookingId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (!pending.length) return 0;
    const payload = JSON.stringify({
      title: message.title.slice(0, 120),
      body: message.body.slice(0, 400),
      tag: message.tag,
      url: message.url,
    });
    this.prepare();
    let sent = 0;
    for (const row of pending) {
      try {
        await webPush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 24 * 3_600,
          urgency: 'normal',
        });
        await this.prisma.patientPushSubscription.update({ where: { id: row.id }, data: { lastSeenAt: new Date() } });
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await this.prisma.patientPushSubscription.delete({ where: { id: row.id } }).catch(() => undefined);
        } else {
          this.logger.warn(`message for ${bookingId} failed: ${(error as Error).message}`);
        }
      }
    }
    return sent;
  }

  async send(bookingId: string, kind: ReminderKind): Promise<number> {
    if (!this.enabled) return 0;
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        publicReference: true,
        confirmedStartAt: true,
        branchService: {
          select: {
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true, organization: { select: { name: true } } } },
          },
        },
      },
    });
    const allowed = kind === 'QUEUE_SOON' ? ['CONFIRMED', 'CHECKED_IN'] : ['CONFIRMED'];
    if (!booking || !allowed.includes(booking.status) || !booking.confirmedStartAt) return 0;
    const start = booking.confirmedStartAt;
    // `not` alone would also drop the rows that were never reminded (NULL is not "not equal"), so the never-sent case
    // is spelled out: a new subscription and a moved appointment both get the reminder, the same one never twice.
    const marker = kind === 'EVENING' ? 'eveningRemindedFor' : kind === 'HOUR' ? 'hourRemindedFor' : 'queueRemindedFor';
    const pending = await this.prisma.patientPushSubscription.findMany({
      where: { bookingId, OR: [{ [marker]: null }, { [marker]: { not: start } }] },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (!pending.length) return 0;

    const clinic = booking.branchService.branch.organization.name;
    const service = booking.branchService.medicalService.nameAr;
    const when = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(
      start,
    );
    const payload = JSON.stringify({
      title: kind === 'EVENING' ? 'ميعادك قرب' : kind === 'HOUR' ? 'ميعادك بعد شوية' : 'فاضل ٣ على دورك',
      body:
        kind === 'QUEUE_SOON'
          ? `دورك قرب في ${clinic}\n${service} · رقم الحجز ${booking.publicReference}`
          : `${service} · ${clinic}\n${when} · رقم الحجز ${booking.publicReference}`,
      tag: `booking-${booking.publicReference}-${kind}`,
      url: REMINDER_URL,
    });

    this.prepare();
    let sent = 0;
    for (const row of pending) {
      try {
        await webPush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: kind === 'EVENING' ? 12 * 3_600 : 3_600,
          urgency: 'high',
        });
        await this.prisma.patientPushSubscription.update({
          where: { id: row.id },
          data: { [marker]: start, lastSeenAt: new Date() },
        });
        sent += 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // The browser is gone (uninstalled, permission revoked, profile wiped). Forget it instead of retrying for ever.
          await this.prisma.patientPushSubscription.delete({ where: { id: row.id } }).catch(() => undefined);
        } else {
          this.logger.warn(`reminder for ${booking.publicReference} failed: ${(e as Error).message}`);
        }
      }
    }
    return sent;
  }
}
