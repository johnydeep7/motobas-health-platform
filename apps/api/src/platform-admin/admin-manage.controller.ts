import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DoctorPublicProfileDto } from '../doctor-profiles/doctor-profile.dto';
import { AddDoctorVideoDto, ReorderDoctorVideosDto, UpdateDoctorVideoDto } from '../doctor-profiles/doctor-videos.dto';
import { DoctorVideosService } from '../doctor-profiles/doctor-videos.service';
import { sendDoctorPortrait } from '../doctor-profiles/doctor-profile-portrait';
import { AdminManageService } from './admin-manage.service';
import { FacilityPageService } from '../facility/facility.service';
import {
  FacilityDeleteDto,
  FacilityItemCreateDto,
  FacilityItemUpdateDto,
  FacilityItemsOrderDto,
  FacilityOfferCreateDto,
  FacilityOfferUpdateDto,
  FacilityPhotoUploadDto,
} from '../facility/facility.dto';
import { AnalyticsService } from '../analytics/analytics.service';
import { DirectoryClaimsService } from '../directory/directory-claims.service';
import { BookingService } from '../booking/booking.service';
import { PlatformAdminGuard, PlatformAdminRequest, PLATFORM_ADMIN_COOKIE } from './platform-admin.guard';
import {
  AdminPasswordDto,
  AdminProfileDto,
  BookingAcceptanceDto,
  CancelCutoffDto,
  ClinicKindDto,
  ClinicModuleDto,
  QueueSwitchDto,
  BranchSeedDto,
  BranchServiceCreateDto,
  BranchServiceUpdateDto,
  BranchUpdateDto,
  DeleteDto,
  DistrictDto,
  DistrictUpdateDto,
  DoctorCreateDto,
  DoctorLinkDto,
  DoctorUpdateDto,
  DoctorVisibilityDto,
  ListingCreateDto,
  ListingConvertOneDto,
  ListingConversionDto,
  ListingHoursDto,
  ListingUpdateDto,
  ListingVisibilityDto,
  MedicalServiceDto,
  MedicalServiceUpdateDto,
  MemberAddDto,
  MemberStatusDto,
  OrganizationCreateDto,
  OrganizationStatusDto,
  OrganizationPlanDto,
  OrganizationUpdateDto,
  ReasonDto,
  SpecialtyDto,
  SpecialtyReorderDto,
  DiagnosisTagDto,
  DiagnosisTagReorderDto,
  UserPasswordDto,
  UserStatusDto,
  UserUpdateDto,
  VillageDto,
  VillageUpdateDto,
} from './dto/manage.dto';

/** Full owner control: create, edit, suspend and delete everything on the platform. Every mutation is audited. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class AdminManageController {
  constructor(
    private readonly manage: AdminManageService,
    private readonly facility: FacilityPageService,
    private readonly analytics: AnalyticsService,
    private readonly claims: DirectoryClaimsService,
    private readonly bookings: BookingService,
    private readonly videos: DoctorVideosService,
  ) {}

  // ---------- A facility's own page: catalogue, offers, photos ----------

  /** The same page content the facility sees in its own account, so the admin can fix anything the facility left wrong. */
  @Get('branches/:branchId/page')
  async facilityPage(@Param('branchId', new ParseUUIDPipe()) branchId: string) {
    const [items, offers, photos, seo, services] = await Promise.all([
      this.facility.listItems(branchId),
      this.facility.listOffers(branchId),
      this.facility.listPhotos(branchId),
      this.facility.seoReadiness(branchId),
      // The bookable services live in another table, but a panel that shows a place's catalogue without them shows an
      // empty screen for every clinic. They come with the catalogue, labelled by source, so one tab lists what a patient
      // actually sees and each row is edited where it lives.
      this.manage.catalogueServices(branchId),
    ]);
    return { items, offers, photos, seo, services };
  }

  @Post('branches/:branchId/items')
  createFacilityItem(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: FacilityItemCreateDto,
  ) {
    return this.facility.createItem(branchId, body, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Patch('branches/:branchId/items/:itemId')
  updateFacilityItem(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() body: FacilityItemUpdateDto,
  ) {
    return this.facility.updateItem(branchId, itemId, body, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Delete('branches/:branchId/items/:itemId')
  deleteFacilityItem(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() body: FacilityDeleteDto,
  ) {
    return this.facility.deleteItem(branchId, itemId, { kind: 'ADMIN', adminId: req.platformAdmin!.id }, body.reason);
  }

  /**
   * The catalogue in the panel's new order. A drag sends the whole list, so the write is one transaction and a screen
   * that went stale is refused rather than half-applied.
   */
  @Post('branches/:branchId/items/reorder')
  reorderFacilityItems(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: FacilityItemsOrderDto,
  ) {
    return this.facility.reorderItems(branchId, body.ids, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Post('branches/:branchId/offers')
  createFacilityOffer(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: FacilityOfferCreateDto,
  ) {
    return this.facility.createOffer(branchId, body, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Patch('branches/:branchId/offers/:offerId')
  updateFacilityOffer(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Body() body: FacilityOfferUpdateDto,
  ) {
    return this.facility.updateOffer(branchId, offerId, body, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Delete('branches/:branchId/offers/:offerId')
  deleteFacilityOffer(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Body() body: FacilityDeleteDto,
  ) {
    return this.facility.deleteOffer(branchId, offerId, { kind: 'ADMIN', adminId: req.platformAdmin!.id }, body.reason);
  }

  @Get('branches/:branchId/photos')
  facilityPhotos(@Param('branchId', new ParseUUIDPipe()) branchId: string) {
    return this.facility.listPhotos(branchId);
  }

  @Post('branches/:branchId/photos')
  addFacilityPhoto(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: FacilityPhotoUploadDto,
  ) {
    return this.facility.addPhoto(branchId, body, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  @Delete('branches/:branchId/photos/:photoId')
  deleteFacilityPhoto(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('photoId', new ParseUUIDPipe()) photoId: string,
    @Body() body: FacilityDeleteDto,
  ) {
    return this.facility.deletePhoto(branchId, photoId, { kind: 'ADMIN', adminId: req.platformAdmin!.id }, body.reason);
  }

  /** The same «الصورة الرئيسية» switch the facility has, so the admin can fix a card that shows the wrong picture. */
  @Post('branches/:branchId/photos/:photoId/cover')
  setFacilityPhotoCover(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('photoId', new ParseUUIDPipe()) photoId: string,
  ) {
    return this.facility.setCover(branchId, photoId, { kind: 'ADMIN', adminId: req.platformAdmin!.id });
  }

  // ---------- Organizations ----------
  /**
   * The phone's sections screen: how much work is waiting in each section that has a queue. Counts only, no rows.
   *
   * `Cache-Control: no-store` because it is a number about right now: a cached count is a count that lies about a
   * booking that just came in.
   */
  @Get('section-counts')
  @Header('Cache-Control', 'no-store')
  sectionCounts() {
    return this.manage.sectionCounts();
  }

  @Get('organizations') listOrganizations() {
    return this.manage.listOrganizations();
  }
  /** Where each facility came from and how much it has been used: the list's extra columns and its filters. */
  @Get('organizations/summary') organizationSummary() {
    return this.manage.organizationSummary();
  }
  /** «ملف المنشأة»: one facility's source, status history, usage and audit timeline on one screen. */
  @Get('organizations/:id/file') organizationFile(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.manage.organizationFile(id);
  }
  @Post('organizations') createOrganization(@Req() req: PlatformAdminRequest, @Body() body: OrganizationCreateDto) {
    return this.manage.createOrganization(req.platformAdmin!.id, body);
  }
  @Patch('organizations/:id') updateOrganization(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: OrganizationUpdateDto,
  ) {
    return this.manage.updateOrganization(req.platformAdmin!.id, id, body);
  }
  @Post('organizations/:id/status') setOrganizationStatus(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: OrganizationStatusDto,
  ) {
    return this.manage.setOrganizationStatus(req.platformAdmin!.id, id, body);
  }
  @Delete('organizations/:id') deleteOrganization(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteOrganization(req.platformAdmin!.id, id, body);
  }

  // ---------- Branches ----------
  @Post('organizations/:orgId/branches') createBranch(
    @Req() req: PlatformAdminRequest,
    @Param('orgId', new ParseUUIDPipe()) orgId: string,
    @Body() body: BranchSeedDto,
  ) {
    return this.manage.createBranch(req.platformAdmin!.id, orgId, body);
  }
  @Patch('organizations/:orgId/branches/:branchId') updateBranch(
    @Req() req: PlatformAdminRequest,
    @Param('orgId', new ParseUUIDPipe()) orgId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: BranchUpdateDto,
  ) {
    return this.manage.updateBranch(req.platformAdmin!.id, orgId, branchId, body);
  }
  @Delete('organizations/:orgId/branches/:branchId') deleteBranch(
    @Req() req: PlatformAdminRequest,
    @Param('orgId', new ParseUUIDPipe()) orgId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteBranch(req.platformAdmin!.id, orgId, branchId, body);
  }

  // ---------- Organization members ----------
  @Get('organizations/:orgId/members') listMembers(@Param('orgId', new ParseUUIDPipe()) orgId: string) {
    return this.manage.listMembers(orgId);
  }
  @Post('organizations/:orgId/members') addMember(
    @Req() req: PlatformAdminRequest,
    @Param('orgId', new ParseUUIDPipe()) orgId: string,
    @Body() body: MemberAddDto,
  ) {
    return this.manage.addMember(req.platformAdmin!.id, orgId, body);
  }
  @Post('organizations/:orgId/members/:membershipId/status') setMemberStatus(
    @Req() req: PlatformAdminRequest,
    @Param('orgId', new ParseUUIDPipe()) orgId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() body: MemberStatusDto,
  ) {
    return this.manage.setMemberStatus(req.platformAdmin!.id, orgId, membershipId, body);
  }

  // ---------- Medical services (catalog) ----------
  @Get('medical-services') listMedicalServices() {
    return this.manage.listMedicalServices();
  }
  @Post('medical-services') createMedicalService(@Req() req: PlatformAdminRequest, @Body() body: MedicalServiceDto) {
    return this.manage.createMedicalService(req.platformAdmin!.id, body);
  }
  @Patch('medical-services/:id') updateMedicalService(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: MedicalServiceUpdateDto,
  ) {
    return this.manage.updateMedicalService(req.platformAdmin!.id, id, body);
  }
  @Delete('medical-services/:id') deleteMedicalService(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteMedicalService(req.platformAdmin!.id, id, body);
  }

  /** One switch for the whole facility: does a booking confirm instantly, or wait for the clinic? */
  @Patch('organizations/:organizationId/booking-acceptance')
  setBookingAcceptance(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: BookingAcceptanceDto,
  ) {
    return this.manage.setBookingAcceptance(req.platformAdmin!.id, organizationId, body.acceptance, (body as { reason?: string }).reason);
  }

  /**
   * «الإلغاء قبل الميعاد»: how late this clinic's patients can still cancel their own booking. The clinic's own cancel is
   * never subject to it; the window only closes the patient's own door, and the server enforces it either way.
   */
  @Patch('organizations/:organizationId/cancel-cutoff')
  setCancelCutoff(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: CancelCutoffDto,
  ) {
    return this.manage.setCancelCutoff(req.platformAdmin!.id, organizationId, body.hours, body.reason);
  }

  /** «نوع العيادة»: which module this clinic can be given. It does not open anything by itself. */
  @Patch('organizations/:organizationId/clinic-kind')
  setClinicKind(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: ClinicKindDto,
  ) {
    return this.manage.setClinicKind(req.platformAdmin!.id, organizationId, body.kind ?? null, body.reason);
  }

  /** One module for one clinic, behind the platform switch of the same name. */
  @Patch('organizations/:organizationId/modules')
  setClinicModule(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: ClinicModuleDto,
  ) {
    return this.manage.setClinicModule(req.platformAdmin!.id, organizationId, body.module, body.enabled, body.reason);
  }

  /**
   * «الطابور الحي» for one clinic. The platform switch stays the emergency stop; this is the clinic's own choice, and it
   * starts closed for everyone.
   */
  @Patch('organizations/:organizationId/queue')
  setQueue(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: QueueSwitchDto,
  ) {
    return this.manage.setQueue(req.platformAdmin!.id, organizationId, body.enabled, body.reason);
  }

  /** «تذكير المتابعة» for one clinic, behind the platform switch of the same name. */
  @Patch('organizations/:organizationId/follow-ups')
  setFollowUps(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: QueueSwitchDto,
  ) {
    return this.manage.setFollowUps(req.platformAdmin!.id, organizationId, body.enabled, body.reason);
  }

  /**
   * «مرفقات الزيارة» for one clinic. The platform switch stays the emergency stop; this is the clinic's own choice, and
   * it starts closed for every clinic.
   */
  @Patch('organizations/:organizationId/attachments')
  setAttachments(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: QueueSwitchDto,
  ) {
    return this.manage.setAttachments(req.platformAdmin!.id, organizationId, body.enabled, body.reason);
  }

  // ---------- Branch services (offerings) ----------
  @Post('branches/:branchId/services') createBranchService(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: BranchServiceCreateDto,
  ) {
    return this.manage.createBranchService(req.platformAdmin!.id, branchId, body);
  }
  @Patch('branches/:branchId/services/:serviceId') updateBranchService(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('serviceId', new ParseUUIDPipe()) serviceId: string,
    @Body() body: BranchServiceUpdateDto,
  ) {
    return this.manage.updateBranchService(req.platformAdmin!.id, branchId, serviceId, body);
  }
  @Delete('branches/:branchId/services/:serviceId') deleteBranchService(
    @Req() req: PlatformAdminRequest,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('serviceId', new ParseUUIDPipe()) serviceId: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteBranchService(req.platformAdmin!.id, branchId, serviceId, body);
  }

  // ---------- What patients said ----------
  @Get('reviews')
  listReviews(@Query('status') status?: string) {
    const which = status === 'visible' || status === 'hidden' ? status : 'all';
    return this.manage.listReviews(which);
  }

  @Post('reviews/:id/hide')
  hideReview(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReasonDto) {
    return this.manage.hideReview(req.platformAdmin!.id, id, body.reason);
  }

  @Post('reviews/:id/unhide')
  unhideReview(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: { reason?: string }) {
    return this.manage.unhideReview(req.platformAdmin!.id, id, body?.reason);
  }

  // ---------- Doctors ----------
  @Get('doctors') listDoctors() {
    return this.manage.listDoctors();
  }
  @Post('doctors') createDoctor(@Req() req: PlatformAdminRequest, @Body() body: DoctorCreateDto) {
    return this.manage.createDoctor(req.platformAdmin!.id, body);
  }
  @Patch('doctors/:id') updateDoctor(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DoctorUpdateDto,
  ) {
    return this.manage.updateDoctor(req.platformAdmin!.id, id, body);
  }
  /** One switch in «الظهور»: whether his page is public. The rest of the profile is edited in its own editor. */
  @Post('doctors/:id/visibility')
  @Header('Cache-Control', 'no-store')
  setDoctorVisibility(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: DoctorVisibilityDto) {
    return this.manage.setDoctorVisibility(req.platformAdmin!.id, id, body.published);
  }
  @Get('doctors/:id/public-profile')
  @Header('Cache-Control', 'no-store')
  getDoctorPublicProfile(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.manage.readDoctorPublicProfile(id);
  }
  @Patch('doctors/:id/public-profile')
  @Header('Cache-Control', 'no-store')
  editDoctorPublicProfile(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DoctorPublicProfileDto,
  ) {
    return this.manage.updateDoctorPublicProfile(req.platformAdmin!.id, id, body);
  }
  /**
   * «فيديوهات الأطباء» in the panel: the same rows the doctor edits on his own screen, reached for any doctor. Every
   * change lands in the audit log with the admin's id, like the rest of this panel.
   */
  @Get('doctors/:id/videos')
  @Header('Cache-Control', 'no-store')
  listDoctorVideos(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.videos.list({ kind: 'ADMIN', adminId: req.platformAdmin!.id }, id);
  }
  @Post('doctors/:id/videos')
  addDoctorVideo(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AddDoctorVideoDto) {
    return this.videos.add({ kind: 'ADMIN', adminId: req.platformAdmin!.id }, body, id);
  }
  @Put('doctors/:id/videos/order')
  reorderDoctorVideos(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ReorderDoctorVideosDto,
  ) {
    return this.videos.reorder({ kind: 'ADMIN', adminId: req.platformAdmin!.id }, body.ids, id);
  }
  @Patch('doctors/:id/videos/:videoId')
  updateDoctorVideo(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('videoId', new ParseUUIDPipe()) videoId: string,
    @Body() body: UpdateDoctorVideoDto,
  ) {
    return this.videos.update({ kind: 'ADMIN', adminId: req.platformAdmin!.id }, videoId, body, id);
  }
  @Delete('doctors/:id/videos/:videoId')
  removeDoctorVideo(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('videoId', new ParseUUIDPipe()) videoId: string,
  ) {
    return this.videos.remove({ kind: 'ADMIN', adminId: req.platformAdmin!.id }, videoId, id);
  }
  @Get('doctors/:id/portrait')
  async doctorPortrait(@Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    sendDoctorPortrait(res, await this.manage.readDoctorPortrait(id));
  }
  @Post('doctors/:id/link') linkDoctor(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DoctorLinkDto,
  ) {
    return this.manage.linkDoctor(req.platformAdmin!.id, id, body.branchId);
  }
  @Delete('doctors/:id/link/:branchId') unlinkDoctor(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: ReasonDto,
  ) {
    return this.manage.unlinkDoctor(req.platformAdmin!.id, id, branchId, body);
  }
  @Delete('doctors/:id') deleteDoctor(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteDoctor(req.platformAdmin!.id, id, body);
  }

  // ---------- Specialties ----------
  @Get('specialties') listSpecialties() {
    return this.manage.listSpecialties();
  }
  @Post('specialties') createSpecialty(@Req() req: PlatformAdminRequest, @Body() body: SpecialtyDto) {
    return this.manage.createSpecialty(req.platformAdmin!.id, body);
  }
  @Patch('specialties/:id') updateSpecialty(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SpecialtyDto,
  ) {
    return this.manage.updateSpecialty(req.platformAdmin!.id, id, body);
  }
  /** The order he dragged the sections into. One call, so the list is never half-reordered. */
  @Post('specialties/reorder') reorderSpecialties(@Req() req: PlatformAdminRequest, @Body() body: SpecialtyReorderDto) {
    return this.manage.reorderSpecialties(req.platformAdmin!.id, body);
  }

  @Delete('specialties/:id') deleteSpecialty(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteSpecialty(req.platformAdmin!.id, id, body);
  }

  // ---------- Clinic plans ----------
  /**
   * «خطة العيادة»: FREE (listed), TIER_1 (its reports and data), TIER_2 (what comes after it grows).
   *
   * Its own control, beside the clinic's card and away from the switches that decide what may be collected on a
   * patient: a plan is what the clinic pays for, never a stand-in for a patient's agreement.
   */
  @Patch('organizations/:id/plan') setOrganizationPlan(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: OrganizationPlanDto,
  ) {
    return this.manage.setOrganizationPlan(req.platformAdmin!.id, id, body);
  }

  // ---------- Diagnosis tags ----------
  /** «وسم التشخيص»: the short list a doctor picks from beside his note. The owner writes it here. */
  @Get('diagnosis-tags') listDiagnosisTags() {
    return this.manage.listDiagnosisTags();
  }
  @Post('diagnosis-tags') createDiagnosisTag(@Req() req: PlatformAdminRequest, @Body() body: DiagnosisTagDto) {
    return this.manage.createDiagnosisTag(req.platformAdmin!.id, body);
  }
  @Patch('diagnosis-tags/:id') updateDiagnosisTag(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DiagnosisTagDto,
  ) {
    return this.manage.updateDiagnosisTag(req.platformAdmin!.id, id, body);
  }
  /** The order he dragged the tags into. One call, so the doctor's list is never half-reordered. */
  @Post('diagnosis-tags/reorder') reorderDiagnosisTags(@Req() req: PlatformAdminRequest, @Body() body: DiagnosisTagReorderDto) {
    return this.manage.reorderDiagnosisTags(req.platformAdmin!.id, body);
  }
  @Delete('diagnosis-tags/:id') deleteDiagnosisTag(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteDiagnosisTag(req.platformAdmin!.id, id, body);
  }

  // ---------- Directory listings ----------
  /** Places' owners asking to take over their page: the queue behind the «استلم الصفحة» button on each place. */
  @Get('directory-claims') listDirectoryClaims(@Query('status') status?: string) {
    return this.manage.listDirectoryClaims(status);
  }

  /** The owner's decision on a claim that has no account behind it yet: a record of who he spoke to, and when. */
  @Post('directory-claims/:id/decision')
  decideDirectoryClaim(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { approve?: boolean; note?: string },
  ) {
    return this.claims.decide(req.platformAdmin!.id, id, body?.approve === true, body?.note);
  }

  @Get('directory-listings') listDirectoryListings() {
    return this.manage.listDirectoryListings();
  }

  @Post('directory-listings/:id/link') linkListing(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { organizationId: string; reason: string; branchId?: string },
  ) {
    return this.manage.linkDirectoryListing(req.platformAdmin!.id, id, body.organizationId, body.reason, body.branchId);
  }

  /**
   * «حوّل المكان لمنشأة»: one place becomes an organisation, a branch and one default service, and the place is linked
   * to them. Idempotent: a place that is already a facility comes back as ALREADY with nothing written.
   */
  @Post('directory-listings/:id/convert') convertListing(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ListingConvertOneDto,
  ) {
    return this.manage.convertDirectoryListing(req.platformAdmin!.id, id, body);
  }

  /**
   * The same for a batch, with `dryRun` for the count that comes before it: what would be made, what is already a
   * facility, and which villages have no row yet. A dry run writes nothing.
   */
  @Post('directory-listings/convert') convertListings(@Req() req: PlatformAdminRequest, @Body() body: ListingConversionDto) {
    return this.manage.convertDirectoryListings(req.platformAdmin!.id, body);
  }

  @Post('directory-listings/:id/unlink') unlinkListing(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { reason: string },
  ) {
    return this.manage.unlinkDirectoryListing(req.platformAdmin!.id, id, body.reason);
  }

  @Post('directory-listings') createDirectoryListing(@Req() req: PlatformAdminRequest, @Body() body: ListingCreateDto) {
    return this.manage.createDirectoryListing(req.platformAdmin!.id, body);
  }
  @Patch('directory-listings/:id') updateDirectoryListing(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ListingUpdateDto,
  ) {
    return this.manage.updateDirectoryListing(req.platformAdmin!.id, id, body);
  }
  /** The one-click switch next to a place's name: show it on the public pages, or hide it from them. */
  @Post('directory-listings/:id/visibility') setDirectoryListingVisibility(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ListingVisibilityDto,
  ) {
    return this.manage.setDirectoryListingVisibility(req.platformAdmin!.id, id, body.active, body.reason);
  }
  /** The whole week of opening hours at once; an empty week clears them, so a place with no published hours says so. */
  @Put('directory-listings/:id/hours') setDirectoryListingHours(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ListingHoursDto,
  ) {
    return this.manage.setDirectoryListingHours(req.platformAdmin!.id, id, body);
  }
  @Delete('directory-listings/:id') deleteDirectoryListing(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteDirectoryListing(req.platformAdmin!.id, id, body);
  }

  // ---------- Places ----------
  @Get('places') listPlaces() {
    return this.manage.listPlaces();
  }
  @Post('districts') createDistrict(@Req() req: PlatformAdminRequest, @Body() body: DistrictDto) {
    return this.manage.createDistrict(req.platformAdmin!.id, body);
  }
  @Patch('districts/:id') updateDistrict(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DistrictUpdateDto,
  ) {
    return this.manage.updateDistrict(req.platformAdmin!.id, id, body);
  }
  /** Removing a governorate is how a duplicate that was inserted by hand gets cleaned up. Refused while it still holds
   *  districts, so nothing can be orphaned by one click. */
  @Delete('governorates/:id') deleteGovernorate(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteGovernorate(req.platformAdmin!.id, id, body);
  }

  @Delete('districts/:id') deleteDistrict(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteDistrict(req.platformAdmin!.id, id, body);
  }
  @Post('villages') createVillage(@Req() req: PlatformAdminRequest, @Body() body: VillageDto) {
    return this.manage.createVillage(req.platformAdmin!.id, body);
  }
  @Patch('villages/:id') updateVillage(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: VillageUpdateDto,
  ) {
    return this.manage.updateVillage(req.platformAdmin!.id, id, body);
  }
  @Delete('villages/:id') deleteVillage(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteDto,
  ) {
    return this.manage.deleteVillage(req.platformAdmin!.id, id, body);
  }

  // ---------- Users ----------
  @Get('users') listUsers() {
    return this.manage.listUsers();
  }

  // ---------- «حساب المريض» ----------
  // The accounts patients opened for themselves, and the owner's control over them. No visit and no note is read here.
  @Get('patient-accounts') listPatientAccounts(@Query('q') q?: string) {
    return this.manage.listPatientAccounts(q);
  }

  @Post('patient-accounts/:id/verify')
  verifyPatientAccount(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.manage.verifyPatientAccountAsAdmin(req.platformAdmin!.id, id);
  }

  @Post('patient-accounts/:id/reset-password')
  resetPatientAccountPassword(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReasonDto) {
    return this.manage.resetPatientAccountPassword(req.platformAdmin!.id, id, body.reason);
  }

  @Post('patient-accounts/:id/unverify')
  unverifyPatientAccount(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReasonDto) {
    return this.manage.unverifyPatientAccountAsAdmin(req.platformAdmin!.id, id, body.reason);
  }

  @Delete('patient-accounts/:id')
  deletePatientAccount(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReasonDto) {
    return this.manage.deletePatientAccount(req.platformAdmin!.id, id, body.reason);
  }
  @Patch('users/:id') updateUser(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UserUpdateDto,
  ) {
    return this.manage.updateUser(req.platformAdmin!.id, id, body);
  }
  @Post('users/:id/status') setUserStatus(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UserStatusDto,
  ) {
    return this.manage.setUserStatus(req.platformAdmin!.id, id, body);
  }
  @Post('users/:id/password') setUserPassword(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UserPasswordDto,
  ) {
    return this.manage.setUserPassword(req.platformAdmin!.id, id, body);
  }
  @Delete('users/:id') deleteUser(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: DeleteDto) {
    return this.manage.deleteUser(req.platformAdmin!.id, id, body);
  }

  // ---------- Analytics ----------
  @Get('analytics') analyticsStats(@Query('days') days?: string) {
    return this.analytics.stats(days ? Number(days) : 30);
  }

  // ---------- Bookings: every booking on the platform ----------

  /** One page of bookings across every clinic, filtered by text, status, clinic, branch or a Cairo date range. */
  @Get('bookings')
  listBookings(
    @Req() req: PlatformAdminRequest,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('organizationId') organizationId?: string,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bookings.listForAdmin(
      { search, status, organizationId, branchId, from, to, limit: limit ? Number(limit) : undefined },
      req.platformAdmin!.id,
    );
  }

  /** The clinic's own cancellation, done by the administrator: the slot goes back to available. */
  @Post('bookings/:id/cancel')
  cancelBooking(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReasonDto) {
    return this.bookings.cancelForAdmin(req.platformAdmin!.id, id, body.reason);
  }

  /** Removes a booking that no longer holds a slot and took no money. Kept in the audit log with what it was. */
  @Delete('bookings/:id')
  deleteBooking(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: DeleteDto) {
    return this.bookings.deleteForAdmin(req.platformAdmin!.id, id, body);
  }

  /** The notice the patient agreed to on any booking on the platform, read-only: the version, the text, and when. */
  @Get('bookings/:id/consent')
  bookingConsent(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.bookings.consentForAdmin(id);
  }

  // ---------- Payments ----------
  @Get('payments') listPayments(
    @Query('status') status?: string,
    @Query('organizationId') organizationId?: string,
    @Query('days') days?: string,
  ) {
    return this.manage.listPayments(status, organizationId, days ? Number(days) : undefined);
  }

  // ---------- Admin's own profile and password ----------
  @Patch('profile') updateProfile(@Req() req: PlatformAdminRequest, @Body() body: AdminProfileDto) {
    return this.manage.updateAdminProfile(req.platformAdmin!.id, body);
  }
  @Post('change-password') changePassword(@Req() req: PlatformAdminRequest, @Body() body: AdminPasswordDto) {
    const token =
      (req.cookies?.[PLATFORM_ADMIN_COOKIE] as string | undefined) ??
      /^Bearer (\S+)$/.exec((req as Request).get('authorization') ?? '')?.[1];
    return this.manage.changeAdminPassword(req.platformAdmin!.id, token, body);
  }
}
