import { Module } from '@nestjs/common';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, SessionAuthGuard, OrganizationMembershipGuard, PlatformAdminGuard],
  exports: [PaymentsService],
})
export class PaymentsModule {}
