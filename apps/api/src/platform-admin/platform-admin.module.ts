import { Module } from '@nestjs/common';
import { ClinicLimitsModule } from '../common/clinic-limits.module';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminAuthService } from './platform-admin-auth.service';
import { PlatformAdminReportingService } from './platform-admin-reporting.service';
import { AdminManageController } from './admin-manage.controller';
import { AdminManageService } from './admin-manage.service';
import { PlatformAdminGuard } from './platform-admin.guard';

import { BookingModule } from '../booking/booking.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { PaymentsModule } from '../payments/payments.module';
import { FacilityModule } from '../facility/facility.module';
import { ReportsModule } from '../reports/reports.module';
import { DirectoryModule } from '../directory/directory.module';
import { InboundModule } from '../inbound/inbound.module';
import { DoctorVideosModule } from '../doctor-profiles/doctor-videos.module';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';

@Module({
  imports: [
    ClinicLimitsModule,
    BookingModule,
    PaymentsModule,
    AnalyticsModule,
    FacilityModule,
    ReportsModule,
    DirectoryModule,
    InboundModule,
    DoctorVideosModule,
    PlatformRulesModule,
  ],
  controllers: [PlatformAdminController, AdminManageController],
  providers: [PlatformAdminAuthService, PlatformAdminReportingService, AdminManageService, PlatformAdminGuard],
})
export class PlatformAdminModule {}
