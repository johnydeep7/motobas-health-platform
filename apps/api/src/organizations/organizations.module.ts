import { DoctorMeController } from './doctor-me.controller';
import { ClinicSignupController } from './clinic-signup.controller';
import { Module } from '@nestjs/common';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';

@Module({
  controllers: [OrganizationsController, DoctorMeController, ClinicSignupController],
  providers: [OrganizationsService, SessionAuthGuard, OrganizationMembershipGuard],
})
export class OrganizationsModule {}
