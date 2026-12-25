import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { SchedulingService } from './scheduling.service';
import { CreateScheduleRuleDto } from './dto/create-schedule-rule.dto';
import { CreateScheduleExceptionDto } from './dto/create-schedule-exception.dto';
import { GenerateSlotsDto } from './dto/generate-slots.dto';

@Controller('organizations/:organizationId/branches/:branchId/services/:serviceId/schedule')
@UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
@OrganizationRoles('OWNER', 'MANAGER')
export class SchedulingController {
  constructor(private readonly scheduling: SchedulingService) {}

  @Get('rules')
  listRules(@Param('organizationId') orgId: string, @Param('branchId') branchId: string, @Param('serviceId') serviceId: string) {
    return this.scheduling.listRules(orgId, branchId, serviceId);
  }

  @Post('rules')
  createRule(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: CreateScheduleRuleDto,
  ) {
    return this.scheduling.createRule(req.authUser!.id, orgId, branchId, serviceId, body);
  }

  @Delete('rules/:ruleId')
  deactivateRule(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Param('ruleId') ruleId: string,
  ) {
    return this.scheduling.deactivateRule(req.authUser!.id, orgId, branchId, serviceId, ruleId);
  }

  @Post('exceptions')
  createException(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: CreateScheduleExceptionDto,
  ) {
    return this.scheduling.createException(req.authUser!.id, orgId, branchId, serviceId, body);
  }

  @Post('slots/generate')
  generateSlots(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: GenerateSlotsDto,
  ) {
    return this.scheduling.generateSlots(req.authUser!.id, orgId, branchId, serviceId, body);
  }

  @Get('slots')
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION', 'DOCTOR')
  listSlots(
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('date') date?: string,
  ) {
    const start = from ?? date;
    if (!start) throw new BadRequestException({ code: 'SCHEDULE_RANGE_OR_DATE', message: 'Provide date, or from and to (YYYY-MM-DD)' });
    return this.scheduling.listSlots(orgId, branchId, serviceId, start, to ?? start);
  }
}
