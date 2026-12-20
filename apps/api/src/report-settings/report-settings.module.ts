import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { ReportSwitchesAdminController, ReportSwitchesPublicController } from './report-settings.controller';
import { ReportSettingsService } from './report-settings.service';

/** Which reports a clinic's screen shows: one row he edits in «تحكم الموقع», read by the clinic's own screen. */
@Module({
  controllers: [ReportSwitchesPublicController, ReportSwitchesAdminController],
  providers: [ReportSettingsService, PlatformAdminGuard],
  exports: [ReportSettingsService],
})
export class ReportSettingsModule {}
