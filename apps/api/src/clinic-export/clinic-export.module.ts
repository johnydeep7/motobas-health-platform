import { Module } from '@nestjs/common';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { ClinicExportController } from './clinic-export.controller';
import { ClinicExportService } from './clinic-export.service';

/** «تصدير كل بيانات العيادة»: one JSON document, for a member of that clinic only. */
@Module({
  controllers: [ClinicExportController],
  providers: [ClinicExportService, SessionAuthGuard],
})
export class ClinicExportModule {}
