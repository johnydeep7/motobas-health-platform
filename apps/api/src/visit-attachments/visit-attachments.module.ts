import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { VisitAttachmentsPatientController, VisitAttachmentsStaffController } from './visit-attachments.controller';
import { VisitAttachmentsService } from './visit-attachments.service';

/** «مرفقات الزيارة»: one service, two doors (the clinic's and the patient's), both behind the VISIT_ATTACHMENTS switch. */
@Module({
  imports: [GrowthModule],
  controllers: [VisitAttachmentsStaffController, VisitAttachmentsPatientController],
  providers: [VisitAttachmentsService, OrganizationMembershipGuard],
  exports: [VisitAttachmentsService],
})
export class VisitAttachmentsModule {}
