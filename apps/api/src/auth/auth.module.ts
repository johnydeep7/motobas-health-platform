import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionAuthGuard } from './guards/session-auth.guard';
import { OrganizationMembershipGuard } from './guards/organization-membership.guard';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';

@Module({
  imports: [PlatformRulesModule],
  controllers: [AuthController],
  providers: [AuthService, SessionAuthGuard, OrganizationMembershipGuard],
  exports: [AuthService, SessionAuthGuard, OrganizationMembershipGuard],
})
export class AuthModule {}
