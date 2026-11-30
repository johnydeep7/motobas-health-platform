import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { OrganizationsService } from './organizations.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { CreateBranchServiceDto, UpdateBranchServiceDto } from './dto/create-branch-service.dto';

const MANAGEMENT_ROLES = ['OWNER', 'MANAGER'];

@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: CreateOrganizationDto) {
    return this.organizations.createOrganization(req.authUser!.id, body);
  }

  @Get(':organizationId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  get(@Param('organizationId') organizationId: string) {
    return this.organizations.getOrganization(organizationId);
  }

  @Post(':organizationId/branches')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  createBranch(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Body() body: CreateBranchDto) {
    return this.organizations.createBranch(req.authUser!.id, organizationId, body);
  }

  @Post(':organizationId/branches/:branchId/doctors')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  createDoctor(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Param('branchId') branchId: string, @Body() body: CreateDoctorDto) {
    return this.organizations.createDoctor(req.authUser!.id, organizationId, branchId, body);
  }

  @Get(':organizationId/branches/:branchId/services')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  listBranchServices(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.organizations.listBranchServices(organizationId, branchId);
  }

  @Patch(':organizationId/branches/:branchId/services/:serviceId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  updateBranchService(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Param('branchId') branchId: string, @Param('serviceId') serviceId: string, @Body() body: UpdateBranchServiceDto) {
    return this.organizations.updateBranchService(req.authUser!.id, organizationId, branchId, serviceId, body);
  }

  @Post(':organizationId/branches/:branchId/services')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  createBranchService(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateBranchServiceDto,
  ) {
    return this.organizations.createBranchService(req.authUser!.id, organizationId, branchId, body);
  }
}
