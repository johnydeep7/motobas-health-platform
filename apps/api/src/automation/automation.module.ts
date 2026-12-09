import { Module } from '@nestjs/common';
import { AutomationController } from './automation.controller';
import { AutomationJobs } from './automation.jobs';
import { AutomationService } from './automation.service';
import { MessagingModule } from '../messaging/messaging.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';

/**
 * The platform's own automations, in one place: the delivery channels they depend on, the notification queue they
 * fill, the jobs that run on a cadence and the daily digest they keep.
 */
@Module({
  imports: [MessagingModule],
  controllers: [AutomationController],
  providers: [AutomationService, AutomationJobs, PlatformAdminGuard],
  exports: [AutomationService],
})
export class AutomationModule {}
