import { DoctorMeController } from './doctor-me.controller';
import { ClinicSignupController } from './clinic-signup.controller';
import { Module } from '@nestjs/common';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { FacilityModule } from '../facility/facility.module';

@Module({
  imports: [SchedulingModule, FacilityModule],
  controllers: [OrganizationsController, DoctorMeController, ClinicSignupController],
  providers: [OrganizationsService, SessionAuthGuard, OrganizationMembershipGuard],
})
export class OrganizationsModule {}
