import { Module } from '@nestjs/common';
import { AdminAlertsModule } from '../admin-alerts/admin-alerts.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { InboundAdminController, InboundPublicController } from './inbound.controller';
import { InboundService } from './inbound.service';

/**
 * The two public forms and the inbox that reads them. Self-contained: the administrator guard is provided here, the
 * same way the announcements module does it, so this feature only needs the global PrismaService.
 */
@Module({
  imports: [AdminAlertsModule],
  controllers: [InboundPublicController, InboundAdminController],
  providers: [InboundService, PlatformAdminGuard],
  exports: [InboundService],
})
export class InboundModule {}
