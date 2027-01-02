import { BadRequestException, Body, Controller, Delete, Get, Header, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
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
import { UpdateBranchWhatsappDto } from './dto/branch-whatsapp.dto';
import {
  FacilityItemCreateDto,
  FacilityItemUpdateDto,
  FacilityOfferCreateDto,
  FacilityOfferUpdateDto,
  FacilityPhotoUploadDto,
} from '../facility/facility.dto';
import { FacilityPageService } from '../facility/facility.service';
import { DoctorDashboardService } from './doctor-dashboard.service';
import { ClinicLimitsService } from '../common/clinic-limits.service';
import { SubmissionsService } from '../submissions/submissions.service';
import type { MembershipRole } from '../generated/prisma/client';

const MANAGEMENT_ROLES = ['OWNER', 'MANAGER'];

@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly facility: FacilityPageService,
    private readonly submissions: SubmissionsService,
    private readonly doctorDashboard: DoctorDashboardService,
    private readonly limits: ClinicLimitsService,
  ) {}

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

  /**
   * The clinic's branches for any active member, so a clinic-wide receptionist or doctor can land on a branch and
   * reach the services, hours and phone-booking screens. `get` above stays owners-and-managers only.
   */
  /**
   * «وصلت للسقف؟»: the clinic's own month against the free plan's booking cap, so the dashboard can say «وصلت للسقف —
   * الترقية تكمل» before a patient is ever told no. Any active member may read it: it is the clinic's own number.
   */
  @Get(':organizationId/booking-cap')
  @Header('Cache-Control', 'no-store')
  bookingCap(@Param('organizationId') organizationId: string) {
    return this.limits.bookingCap(organizationId);
  }

  @Get(':organizationId/branches')
  listBranches(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string) {
    return this.organizations.listBranchesForMember(req.authUser!.id, organizationId);
  }

  @Post(':organizationId/branches')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  createBranch(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Body() body: CreateBranchDto) {
    return this.organizations.createBranch(req.authUser!.id, organizationId, body);
  }

  /**
   * The doctors who actually work in one branch: the ones the clinic added, each with the profile reception reassigns a
   * booking to. Readable by the desk as well as the owners, because handing a visit to another doctor is reception's job.
   */
  @Get(':organizationId/branches/:branchId/doctors')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION', 'DOCTOR')
  listBranchDoctors(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.organizations.listBranchDoctors(organizationId, branchId);
  }

  /** What patients said about this clinic's visits, for the owner or manager who reads its reports. */
  @Get(':organizationId/reviews')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  listReviews(@Param('organizationId') organizationId: string, @Query('doctorId') doctorId?: string) {
    return this.doctorDashboard.reviewsForOrganization(organizationId, doctorId);
  }

  @Post(':organizationId/branches/:branchId/doctors')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  createDoctor(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: CreateDoctorDto,
  ) {
    return this.organizations.createDoctor(req.authUser!.id, organizationId, branchId, body);
  }

  /** The clinic's own page: what it publishes to patients for one branch. */
  @Get(':organizationId/branches/:branchId/profile')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  getBranchProfile(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.organizations.getBranchProfile(organizationId, branchId);
  }

  /** «واتساب المكان»: the number the branch's WhatsApp buttons open, and the switch that shows them. */
  @Get(':organizationId/branches/:branchId/whatsapp')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  getBranchWhatsapp(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    return this.organizations.getBranchWhatsapp(organizationId, branchId);
  }

  @Patch(':organizationId/branches/:branchId/whatsapp')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  updateBranchWhatsapp(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: UpdateBranchWhatsappDto,
  ) {
    return this.organizations.updateBranchWhatsapp(req.authUser!.id, organizationId, branchId, body);
  }

  @Patch(':organizationId/branches/:branchId/profile')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async updateBranchProfile(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: UpdateBranchProfileDto,
  ) {
    // While the owner has the review switch on, an edit is a request to him, not a publication. Saving straight to
    // the live rows here would be a way around his approval, so this refuses instead of quietly publishing.
    if (await this.submissions.reviewOn(organizationId)) {
      throw new BadRequestException('التعديلات بتمر على مراجعة الإدارة دلوقتي. ابعت التعديل كطلب من «بيانات المكان» وهيظهر بعد الموافقة.');
    }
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
  updateBranchService(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: UpdateBranchServiceDto,
  ) {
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

  /** The sections a doctor can be given when the clinic adds him. Read-only, for the team screen's picker. */
  @Get(':organizationId/specialties')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  listSpecialties() {
    return this.organizations.listSpecialties();
  }

  @Get(':organizationId/members')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  listMembers(@Param('organizationId') organizationId: string) {
    return this.organizations.listMembers(organizationId);
  }

  // ---------- The facility's own page: catalogue, offers and uploaded photos ----------

  /** Everything the facility's own screens need for its public page, in one read. */
  @Get(':organizationId/branches/:branchId/page')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async getFacilityPage(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    await this.organizations.assertBranch(organizationId, branchId);
    const [items, offers, photos, seo] = await Promise.all([
      this.facility.listItems(branchId),
      this.facility.listOffers(branchId),
      this.facility.listPhotos(branchId),
      this.facility.seoReadiness(branchId),
    ]);
    return { items, offers, photos, seo };
  }

  @Post(':organizationId/branches/:branchId/items')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async createItem(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: FacilityItemCreateDto,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.createItem(branchId, body, { kind: 'USER', userId: req.authUser!.id });
  }

  @Patch(':organizationId/branches/:branchId/items/:itemId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async updateItem(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('itemId') itemId: string,
    @Body() body: FacilityItemUpdateDto,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.updateItem(branchId, itemId, body, { kind: 'USER', userId: req.authUser!.id });
  }

  @Delete(':organizationId/branches/:branchId/items/:itemId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async deleteItem(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('itemId') itemId: string,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.deleteItem(branchId, itemId, { kind: 'USER', userId: req.authUser!.id });
  }

  @Post(':organizationId/branches/:branchId/offers')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async createOffer(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: FacilityOfferCreateDto,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.createOffer(branchId, body, { kind: 'USER', userId: req.authUser!.id });
  }

  @Patch(':organizationId/branches/:branchId/offers/:offerId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async updateOffer(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('offerId') offerId: string,
    @Body() body: FacilityOfferUpdateDto,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.updateOffer(branchId, offerId, body, { kind: 'USER', userId: req.authUser!.id });
  }

  @Delete(':organizationId/branches/:branchId/offers/:offerId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async deleteOffer(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('offerId') offerId: string,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.deleteOffer(branchId, offerId, { kind: 'USER', userId: req.authUser!.id });
  }

  @Get(':organizationId/branches/:branchId/photos')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async listPhotos(@Param('organizationId') organizationId: string, @Param('branchId') branchId: string) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.listPhotos(branchId);
  }

  @Post(':organizationId/branches/:branchId/photos')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async addPhoto(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: FacilityPhotoUploadDto,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.addPhoto(branchId, body, { kind: 'USER', userId: req.authUser!.id });
  }

  @Delete(':organizationId/branches/:branchId/photos/:photoId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async deletePhoto(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('photoId') photoId: string,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.deletePhoto(branchId, photoId, { kind: 'USER', userId: req.authUser!.id });
  }

  /** «خليها الصورة الرئيسية»: the photo the search card shows for this facility. */
  @Post(':organizationId/branches/:branchId/photos/:photoId/cover')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...MANAGEMENT_ROLES)
  async setPhotoCover(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('photoId') photoId: string,
  ) {
    await this.organizations.assertBranch(organizationId, branchId);
    return this.facility.setCover(branchId, photoId, { kind: 'USER', userId: req.authUser!.id });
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
  setMemberStatus(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body() body: UpdateMemberDto,
  ) {
    return this.organizations.setMemberStatus(
      req.authUser!.id,
      this.actorRole(req, organizationId),
      organizationId,
      membershipId,
      body.status,
    );
  }

  /** The guard already allowed the call; this names which clinic-wide role the caller holds for the service rules. */
  private actorRole(req: AuthenticatedRequest, organizationId: string): MembershipRole {
    const m = req.authUser!.memberships.find(
      (x) => x.organizationId === organizationId && x.branchId === null && (x.role === 'OWNER' || x.role === 'MANAGER'),
    );
    return (m?.role ?? 'MANAGER') as MembershipRole;
  }
}
