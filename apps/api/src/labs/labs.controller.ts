import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { DeskLabRequestDto, LabOrderMoveDto, LabRequestDto } from './labs.dto';
import { LAB_WORK_ROLES } from '../common/membership-roles';
import { LabsService } from './labs.service';
import { FeaturesService } from '../growth/features.service';

/**
 * A patient's door to a laboratory: one request, sent from the lab's own page with no account and no code.
 *
 * The answer is deliberately small — a reference to quote and the branch — and says nothing about the platform or about
 * the number that sent it. The rate limit in main.ts is the protection, and the service checks everything else.
 */
@Controller('public/lab-requests')
export class LabPublicController {
  constructor(
    private readonly labs: LabsService,
    private readonly features: FeaturesService,
  ) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  async create(@Body() body: LabRequestDto) {
    if (!(await this.features.isOn('LAB_QUEUES'))) throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
    return this.labs.createFromPatient(body);
  }
}

/**
 * The lab's own screen: its three queues, the tests it offers, and the one move on a request.
 *
 * The owner, the manager and the lab's own role all work the queues; the catalogue the desk reads is the same one the
 * page shows, so a test cannot be ordered at the desk that the patient cannot see.
 */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class LabClinicController {
  constructor(
    private readonly labs: LabsService,
    private readonly features: FeaturesService,
  ) {}

  /** طوابير المعمل بقت ليها مفتاح: مقفولة = الطوابير مش بتفتح، والطلبات اللي موجودة بتفضل زي ما هي في قاعدة البيانات. */
  private async assertOpen(organizationId: string) {
    if (!(await this.features.featureOpenForClinic(organizationId, 'LAB_QUEUES')))
      throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
  }

  @Get(':organizationId/branches/:branchId/lab/orders')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...LAB_WORK_ROLES)
  @Header('Cache-Control', 'no-store')
  async list(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('status') status?: string,
  ) {
    await this.assertOpen(organizationId);
    return this.labs.list(organizationId, branchId, status);
  }

  @Get(':organizationId/branches/:branchId/lab/catalog')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...LAB_WORK_ROLES)
  @Header('Cache-Control', 'no-store')
  async catalog(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
  ) {
    await this.assertOpen(organizationId);
    return this.labs.catalog(organizationId, branchId);
  }

  @Post(':organizationId/branches/:branchId/lab/orders')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...LAB_WORK_ROLES)
  @Header('Cache-Control', 'no-store')
  async createAtDesk(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: DeskLabRequestDto,
  ) {
    await this.assertOpen(organizationId);
    return this.labs.createFromDesk(req.authUser!.id, organizationId, branchId, body);
  }

  @Patch(':organizationId/branches/:branchId/lab/orders/:orderId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...LAB_WORK_ROLES)
  @Header('Cache-Control', 'no-store')
  move(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() body: LabOrderMoveDto,
  ) {
    return this.labs.move(req.authUser!.id, organizationId, branchId, orderId, body.status, body.reason);
  }
}

/**
 * The owner's side: a lab calls because it cannot find a request, and the panel answers with the same queue the lab
 * sees, and moves it on the same rules the lab's own screen does.
 *
 * The read was here first, and the move came second for the case the read exists for: a request the lab cannot find is
 * often one sitting in the wrong queue. Both are audited, and the move says an administrator made it and which one.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class LabAdminController {
  constructor(private readonly labs: LabsService) {}

  @Get('branches/:branchId/lab/orders')
  @Header('Cache-Control', 'no-store')
  list(@Param('branchId', new ParseUUIDPipe()) branchId: string) {
    return this.labs.listForAdmin(branchId);
  }

  /** One move on a request, on the lab's own rules: the panel asks before it sends this, and the log keeps the row. */
  @Patch('branches/:branchId/lab/orders/:orderId')
  @Header('Cache-Control', 'no-store')
  move(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() body: LabOrderMoveDto,
  ) {
    return this.labs.moveForAdmin(req.platformAdmin!.id, branchId, orderId, body.status, body.reason);
  }
}
