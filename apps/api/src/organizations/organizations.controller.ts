import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { OrganizationsService } from './organizations.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { CreateBranchServiceDto, UpdateBranchServiceDto } from './dto/create-branch-service.dto';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UpdateBranchProfileDto } from './dto/update-branch-profile.dto';
import type { MembershipRole } from '../generated/prisma/client';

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

  /** The clinic's own page: what it publishes to patients for one branch. */
  @Get(':organizationId/branches/:branchId/profile')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  getBranchProfile(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.organizations.getBranchProfile(organizationId, branchId);
  }

  @Patch(':organizationId/branches/:branchId/profile')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  updateBranchProfile(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Param('branchId') branchId: string, @Body() body: UpdateBranchProfileDto) {
    return this.organizations.updateBranchProfile(req.authUser!.id, organizationId, branchId, body);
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

  @Get(':organizationId/members')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  listMembers(@Param('organizationId') organizationId: string) {
    return this.organizations.listMembers(organizationId);
  }

  @Post(':organizationId/members')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  addMember(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Body() body: CreateMemberDto) {
    return this.organizations.addMember(req.authUser!.id, this.actorRole(req, organizationId), organizationId, body);
  }

  @Patch(':organizationId/members/:membershipId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  setMemberStatus(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Param('membershipId') membershipId: string, @Body() body: UpdateMemberDto) {
    return this.organizations.setMemberStatus(req.authUser!.id, this.actorRole(req, organizationId), organizationId, membershipId, body.status);
  }

  /** The guard already allowed the call; this names which clinic-wide role the caller holds for the service rules. */
  private actorRole(req: AuthenticatedRequest, organizationId: string): MembershipRole {
    const m = req.authUser!.memberships.find((x) => x.organizationId === organizationId && x.branchId === null && (x.role === 'OWNER' || x.role === 'MANAGER'));
    return (m?.role ?? 'MANAGER') as MembershipRole;
  }
}
