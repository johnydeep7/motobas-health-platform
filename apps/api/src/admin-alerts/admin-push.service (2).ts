import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PushProvider } from '../messaging/push.provider';

/** What a message that arrived on a public form looks like to the push: no name, no phone, no words. */
export type InboundAlert = { id: string; kind: 'CONTACT' | 'PARTNER' };

export type PushResult = { sent: number; skipped: 'disabled' | 'no-device' | 'failed' | null };

/**
 * The bell on the owner's phone when a visitor writes.
 *
 * It goes through the same free Expo path the app already uses for clinic alerts, and it is best effort in every
 * direction: no registered phone, a disabled provider or an Expo error all end here with a note in the log, never with
 * a failed submission. The visitor's message is already stored before this runs, and the panel is still the record.
 */
@Injectable()
export class AdminPushService {
  private readonly logger = new Logger('AdminPush');

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushProvider,
  ) {}

  async inboundArrived(message: InboundAlert): Promise<PushResult> {
    return this.notify(
      'دليل مطوبس الطبي',
      message.kind === 'PARTNER' ? 'طلب شراكة جديد على الموقع. افتح اللوحة تقراه.' : 'رسالة جديدة على الموقع. افتح اللوحة تقراها.',
      { type: 'inbound', id: message.id, kind: message.kind },
    );
  }

  /**
   * Any line the owner should read on his phone, on the same path and with the same best-effort rule as the form
   * alerts. The retention job uses it before it deletes anything and again when it has: a job that removes a patient's
   * history on its own is a job whose only witness is the phone in his pocket.
   */
  async notify(title: string, body: string, data: Record<string, unknown> = {}): Promise<PushResult> {
    try {
      if (!this.push.enabled) return { sent: 0, skipped: 'disabled' };
      const devices = await this.prisma.platformAdminDeviceToken.findMany({ select: { token: true } });
      if (!devices.length) return { sent: 0, skipped: 'no-device' };
      const dead = await this.push.send(devices.map((device) => ({ to: device.token, title, body, data })));
      if (dead.length) await this.prisma.platformAdminDeviceToken.deleteMany({ where: { token: { in: dead } } });
      return { sent: devices.length - dead.length, skipped: null };
    } catch (e) {
      this.logger.warn(`admin alert not sent: ${(e as Error).message}`);
      return { sent: 0, skipped: 'failed' };
    }
  }
}
