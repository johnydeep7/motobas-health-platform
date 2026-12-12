import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { AdminDevicesController } from './admin-alerts.controller';
import { AdminPushService } from './admin-push.service';
import { AdminBookingPushController } from './admin-booking-push.controller';
import { AdminBookingPushService } from './admin-booking-push.service';

/**
 * The bell on the owner's phone: the phones that registered for it, and the alert sent when a public form is filled.
 * MessagingModule supplies the Expo push provider the app already uses; nothing here talks to a paid service.
 *
 * It also carries the owner's Web Push booking alerts, which reuse the VAPID key pair the patient reminders already
 * use instead of adding a service, and the subscription rows behind them.
 */
@Module({
  imports: [MessagingModule],
  controllers: [AdminDevicesController, AdminBookingPushController],
  providers: [AdminPushService, AdminBookingPushService, PlatformAdminGuard],
  exports: [AdminPushService, AdminBookingPushService],
})
export class AdminAlertsModule {}
