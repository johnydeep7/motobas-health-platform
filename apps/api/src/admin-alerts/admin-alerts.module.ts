import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { AdminDevicesController } from './admin-alerts.controller';
import { AdminPushService } from './admin-push.service';

/**
 * The bell on the owner's phone: the phones that registered for it, and the alert sent when a public form is filled.
 * MessagingModule supplies the Expo push provider the app already uses; nothing here talks to a paid service.
 */
@Module({
  imports: [MessagingModule],
  controllers: [AdminDevicesController],
  providers: [AdminPushService, PlatformAdminGuard],
  exports: [AdminPushService],
})
export class AdminAlertsModule {}
