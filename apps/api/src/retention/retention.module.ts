import { Module } from '@nestjs/common';
import { AdminAlertsModule } from '../admin-alerts/admin-alerts.module';
import { RetentionAccountsService } from './retention.accounts.service';
import { RetentionJobs } from './retention.jobs';
import { RetentionMessagesService } from './retention.messages.service';
import { RetentionService } from './retention.service';

/**
 * «الاحتفاظ بالبيانات»: one service that counts and deletes, and the job that asks it on a cadence. No controller: no
 * route on the platform counts or deletes a patient's history, and the notice the job sends before it deletes goes to
 * the owner's phone through the admin alerts module.
 */
@Module({
  imports: [AdminAlertsModule],
  providers: [RetentionService, RetentionMessagesService, RetentionAccountsService, RetentionJobs],
  exports: [RetentionService, RetentionMessagesService, RetentionAccountsService],
})
export class RetentionModule {}
