import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { FacilitySubmissionDto } from './submissions.dto';
import { SubmissionsService } from './submissions.service';

const MANAGEMENT_ROLES = ['OWNER', 'MANAGER'];

/**
 * The facility's own side of the review: it fills in what it wants changed, sees whether it is still waiting, and sees
 * the last decision. It never writes to the live tables — only the owner's approval does that.
 */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get(':organizationId/branches/:branchId/profile-submission')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  forBranch(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.submissions.forBranch(organizationId, branchId);
  }

  @Post(':organizationId/branches/:branchId/profile-submission')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  submit(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: FacilitySubmissionDto,
  ) {
    return this.submissions.submit(req.authUser!.id, organizationId, branchId, body);
  }
}
