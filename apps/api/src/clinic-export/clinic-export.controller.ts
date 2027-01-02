import { Controller, Get, Header, Param, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { ClinicExportService } from './clinic-export.service';

/** «تصدير كل بيانات العيادة»: a member of the clinic downloads everything their clinic wrote. Never cached. */
@UseGuards(SessionAuthGuard)
@Controller('organizations')
export class ClinicExportController {
  constructor(private readonly exporter: ClinicExportService) {}

  @Get(':organizationId/export')
  @Header('Cache-Control', 'no-store')
  export(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string) {
    return this.exporter.export(req.authUser!.id, organizationId);
  }
}
