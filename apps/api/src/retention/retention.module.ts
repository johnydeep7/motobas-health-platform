import { Module } from '@nestjs/common';
import { RetentionJobs } from './retention.jobs';
import { RetentionService } from './retention.service';

/**
 * «الاحتفاظ بالبيانات»: one service that counts and deletes, and the job that asks it on a cadence. No controller: no
 * route on the platform counts or deletes a patient's history, and the only switch that can open the delete side is an
 * environment variable the owner sets on the server.
 */
@Module({
  providers: [RetentionService, RetentionJobs],
  exports: [RetentionService],
})
export class RetentionModule {}
