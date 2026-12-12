import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { FacilitySubmissionDto, SubmissionDecisionDto } from './submissions.dto';
import { SubmissionsService } from './submissions.service';

/**
 * The owner's review of what facilities sent: the queue, the correction, and the two decisions. Approving is the only
 * path that publishes a facility's own words, and his corrected copy is what goes live when he made one.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class AdminSubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get('profile-submissions')
  list(@Query('status') status?: string) {
    return this.submissions.list(status ?? 'PENDING');
  }

  @Patch('profile-submissions/:id')
  correct(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: FacilitySubmissionDto) {
    return this.submissions.correct(req.platformAdmin!.id, id, body);
  }

  @Post('profile-submissions/:id/approve')
  approve(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: SubmissionDecisionDto) {
    return this.submissions.approve(req.platformAdmin!.id, id, body.reason);
  }

  @Post('profile-submissions/:id/reject')
  reject(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: SubmissionDecisionDto) {
    return this.submissions.reject(req.platformAdmin!.id, id, body.reason ?? 'مرفوض');
  }
}
