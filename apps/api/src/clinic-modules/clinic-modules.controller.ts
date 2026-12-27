import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { ClinicModulesService } from './clinic-modules.service';
import {
  DentalCaseDto,
  DentalCaseUpdateDto,
  MaterialDto,
  MaterialUpdateDto,
  PackageDto,
  PackageUpdateDto,
  PlanDto,
  PlanUpdateDto,
  SessionDto,
  SessionMarkDto,
  TemplateDto,
  TemplateUpdateDto,
  UseMaterialDto,
} from './clinic-modules.dto';

/**
 * The clinic's own modules, on the clinic's own account: the dental clinic's consumables, procedure templates and the
 * money on each case, and the physiotherapy clinic's packages, plans and sessions.
 *
 * Every route needs a signed-in member of that clinic. The money screens are the owner's and the manager's; the day-to-
 * day ones — taking stock out, marking a session attended — are open to reception too, because that is who is standing
 * at the desk when it happens. A doctor is not offered them: his screen is his own patients.
 *
 * Nothing here decides whether the module exists: the service asks the two switches on every call, so a clinic whose
 * module was closed a second ago cannot write through a screen that is still open.
 */
@UseGuards(SessionAuthGuard)
@Controller('organizations/:organizationId/modules')
export class ClinicModulesController {
  constructor(private readonly modules: ClinicModulesService) {}

  /** What this clinic has: its kind, and why each module is open or shut. Read by the clinic's own panel. */
  @Get()
  @Header('Cache-Control', 'no-store')
  state(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION']);
    return this.modules.state(organizationId);
  }

  // ---------- Dental ----------

  @Get('dental/materials')
  @Header('Cache-Control', 'no-store')
  materials(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.materials(organizationId);
  }

  @Post('dental/materials')
  @Header('Cache-Control', 'no-store')
  createMaterial(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: MaterialDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.createMaterial(organizationId, body);
  }

  @Patch('dental/materials/:id')
  @Header('Cache-Control', 'no-store')
  updateMaterial(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: MaterialUpdateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.updateMaterial(organizationId, id, body);
  }

  @Post('dental/materials/:id/use')
  @Header('Cache-Control', 'no-store')
  useMaterial(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UseMaterialDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.useMaterial(organizationId, id, body.quantity);
  }

  @Get('dental/templates')
  @Header('Cache-Control', 'no-store')
  templates(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.templates(organizationId);
  }

  @Post('dental/templates')
  @Header('Cache-Control', 'no-store')
  createTemplate(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: TemplateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.createTemplate(organizationId, body);
  }

  @Patch('dental/templates/:id')
  @Header('Cache-Control', 'no-store')
  updateTemplate(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: TemplateUpdateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.updateTemplate(organizationId, id, body);
  }

  @Get('dental/cases')
  @Header('Cache-Control', 'no-store')
  cases(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('take') take?: string,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.cases(organizationId, take ? Number(take) : 50);
  }

  @Get('dental/summary')
  @Header('Cache-Control', 'no-store')
  summary(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.dentalSummary(organizationId);
  }

  @Post('dental/branches/:branchId/cases')
  @Header('Cache-Control', 'no-store')
  createCase(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: DentalCaseDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.createCase(organizationId, branchId, body);
  }

  @Patch('dental/cases/:id')
  @Header('Cache-Control', 'no-store')
  updateCase(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DentalCaseUpdateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.updateCase(organizationId, id, body);
  }

  @Delete('dental/cases/:id')
  @Header('Cache-Control', 'no-store')
  deleteCase(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.deleteCase(organizationId, id);
  }

  // ---------- Physiotherapy ----------

  @Get('physio/packages')
  @Header('Cache-Control', 'no-store')
  packages(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.packages(organizationId);
  }

  @Post('physio/packages')
  @Header('Cache-Control', 'no-store')
  createPackage(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: PackageDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.createPackage(organizationId, body);
  }

  @Patch('physio/packages/:id')
  @Header('Cache-Control', 'no-store')
  updatePackage(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: PackageUpdateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.updatePackage(organizationId, id, body);
  }

  @Get('physio/plans')
  @Header('Cache-Control', 'no-store')
  plans(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('status') status?: string,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    const clean = status === 'ACTIVE' || status === 'DONE' || status === 'STOPPED' ? status : undefined;
    return this.modules.plans(organizationId, clean);
  }

  @Post('physio/branches/:branchId/plans')
  @Header('Cache-Control', 'no-store')
  createPlan(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: PlanDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.createPlan(organizationId, branchId, body);
  }

  @Patch('physio/plans/:id')
  @Header('Cache-Control', 'no-store')
  updatePlan(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: PlanUpdateDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.updatePlan(organizationId, id, body);
  }

  @Post('physio/plans/:id/sessions')
  @Header('Cache-Control', 'no-store')
  addSession(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SessionDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.addSession(organizationId, id, body);
  }

  @Patch('physio/plans/:id/sessions/:sessionId')
  @Header('Cache-Control', 'no-store')
  markSession(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Body() body: SessionMarkDto,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER', 'RECEPTION']);
    return this.modules.markSession(organizationId, id, sessionId, body.attended, body.noteAr);
  }

  @Delete('physio/plans/:id')
  @Header('Cache-Control', 'no-store')
  deletePlan(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.requireRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.modules.deletePlan(organizationId, id);
  }

  /** A role in this clinic at any branch, the same rule the reports and the report switches use. */
  private requireRole(req: AuthenticatedRequest, organizationId: string, roles: string[]) {
    const allowed = (req.authUser?.memberships ?? []).some((m) => m.organizationId === organizationId && roles.includes(m.role));
    if (!allowed) throw new ForbiddenException({ code: 'MODULE_FORBIDDEN', message: 'مش من حقك تفتح الوحدة دي للعيادة.' });
  }
}
