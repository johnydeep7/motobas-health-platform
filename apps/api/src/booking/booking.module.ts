import { Module } from '@nestjs/common';
import { BookingController } from './booking.controller';
import { BookingExpiryJob } from './booking-expiry.job';
import { MessagingModule } from '../messaging/messaging.module';
import { PaymentsModule } from '../payments/payments.module';
import { BookingService } from './booking.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { ReportsModule } from '../reports/reports.module';
import { ReportSettingsModule } from '../report-settings/report-settings.module';
import { AdminAlertsModule } from '../admin-alerts/admin-alerts.module';
import { GrowthModule } from '../growth/growth.module';
import { BookingCodesModule } from '../booking-codes/booking-codes.module';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';
import { PatientPushModule } from '../patient-push/patient-push.module';
import { ClinicLimitsModule } from '../common/clinic-limits.module';

@Module({
  imports: [
    MessagingModule,
    PaymentsModule,
    ReportsModule,
    AdminAlertsModule,
    ReportSettingsModule,
    GrowthModule,
    BookingCodesModule,
    PlatformRulesModule,
    PatientPushModule,
    ClinicLimitsModule,
  ],
  controllers: [BookingController],
  providers: [BookingService, BookingExpiryJob, SessionAuthGuard, OrganizationMembershipGuard, PlatformAdminGuard],
  exports: [BookingService],
})
export class BookingModule {}
