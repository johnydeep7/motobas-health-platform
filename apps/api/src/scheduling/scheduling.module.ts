import { Module } from '@nestjs/common';
import { SchedulingController } from './scheduling.controller';
import { SchedulingService } from './scheduling.service';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';

@Module({
  controllers: [SchedulingController],
  providers: [SchedulingService, SessionAuthGuard, OrganizationMembershipGuard],
  exports: [SchedulingService],
})
export class SchedulingModule {}
