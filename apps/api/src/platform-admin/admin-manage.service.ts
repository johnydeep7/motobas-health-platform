import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import {
  AuditActorType,
  ClinicPlan,
  MembershipRole,
  MembershipStatus,
  PaymentStatus,
  UserStatus,
  VerificationStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicLimitsService } from '../common/clinic-limits.service';
import { normalizeHoursInput, toPublicHours } from '../directory/listing-hours';
import { settleDirectoryClaim } from './directory-claim-outcome';
import { hideListingsForOrganization, publishSignupListing } from './directory-listing-from-signup';
import {
  LISTING_SELECT,
  convertListingToFacility,
  previewConversion,
  type ConversionOutcome,
  type ListingRow,
} from './directory-listing-to-facility';
import { generateStrongPassword, passwordProblem, passwordRuleText } from '../auth/password-policy';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { isReadablePlaceName, PLACE_NAME_ERROR } from '../common/place-name';
import { refuseForeignLabRole } from '../common/membership-roles';
import { looksLikeCode } from '../common/name-guard';
import { specialtyClaiming } from '../common/specialty-groups';
import { decodeImagePayload } from '../common/image-payload';
import { DoctorPublicProfileDto, MAX_DOCTOR_PHOTO_BYTES } from '../doctor-profiles/doctor-profile.dto';
import { invalidatePublicCache } from '../common/public-cache';
import { DEFAULT_CANCEL_CUTOFF_HOURS, MAX_CANCEL_CUTOFF_HOURS, cancelCutoffHours } from '../common/cancel-window';
import type {
  AdminPasswordDto,
  AdminProfileDto,
  BranchSeedDto,
  BranchServiceCreateDto,
  BranchServiceUpdateDto,
  BranchUpdateDto,
  DeleteDto,
  DistrictDto,
  DistrictUpdateDto,
  DoctorCreateDto,
  DoctorUpdateDto,
  ListingCreateDto,
  ListingConvertOneDto,
  ListingConversionDto,
  ListingHoursDto,
  ListingUpdateDto,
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

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
/** The UI shows doctors as "د. <name>", so a name typed with its own title must not be stored twice. */
const cleanDoctorName = (raw: string) => {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const stripped = trimmed.replace(/^(د\.?|دكتور|دكتورة|Dr\.?|Doctor)\s+/i, '').trim();
  return stripped.length >= 2 ? stripped : trimmed;
};
/** Every password the platform hands out comes from the same generator, so no account gets a weaker one. */
const newTemporaryPassword = () => generateStrongPassword();

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

@Injectable()
export class AdminManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: PlatformRulesService,
    private readonly limits: ClinicLimitsService,
  ) {}

  /**
   * What is waiting in each section of the panel, in one answer.
   *
   * The phone's sections screen opens on these four numbers, and each one is the same count the section's own list
   * shows: messages nobody has answered, bookings still waiting for a decision, places waiting to be claimed, and
   * facility edits waiting to be published. A section with no queue is not in this answer at all, so the screen cannot
   * print a number that means nothing. Four counts, one round trip: on the free instance a request costs more than a
   * count does.
   */
  async sectionCounts() {
    const [inbox, bookings, claims, review] = await Promise.all([
      this.prisma.inboundMessage.count({ where: { status: 'NEW' } }),
      this.prisma.booking.count({ where: { status: 'PENDING' } }),
      this.prisma.directoryClaim.count({ where: { status: 'PENDING' } }),
      this.prisma.facilitySubmission.count({ where: { status: 'PENDING' } }),
    ]);
    return { inbox, bookings, claims, review };
  }

  private audit(
    tx: Tx,
    adminId: string,
    action: string,
    entityType: string,
    entityId: string,
    reason?: string,
    metadata?: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action,
        entityType,
        entityId,
        reason: reason?.slice(0, 500),
        metadata: { platformAdminId: adminId, ...metadata },
      },
    });
  }

  private assertConfirm(confirmName: string, actual: string) {
    if (confirmName.trim() !== actual.trim())
      throw new BadRequestException({ code: 'ADMIN_CONFIRMATION_NAME_DOES_NOT_MATCH', message: 'Confirmation name does not match' });
  }

  /** The typed name may be any of the identifiers the panel shows for this row: the point is to slow a mis-click, not
   *  to quiz the admin on which of email, phone or display name the server happens to prefer. */
  private assertConfirmAny(confirmName: string, accepted: Array<string | null | undefined>) {
    const typed = confirmName.trim();
    if (!typed || !accepted.some((value) => (value ?? '').trim() === typed)) {
      throw new BadRequestException({ code: 'ADMIN_CONFIRMATION_NAME_DOES_NOT_MATCH', message: 'Confirmation name does not match' });
    }
  }

  // ---------- Organizations ----------
  listOrganizations() {
    return this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: {
        id: true,
        name: true,
        type: true,
        plan: true,
        specialtyAr: true,
        verificationStatus: true,
        verifiedAt: true,
        lastReviewedAt: true,
        createdAt: true,
        bookingAcceptance: true,
        cancelCutoffHours: true,
        clinicKind: true,
        moduleDental: true,
        modulePhysio: true,
        queueEnabled: true,
        followUpsEnabled: true,
        attachmentsEnabled: true,
        paymentDestination: true,
        paymentAccount: { select: { id: true } },
        branches: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            addressLine: true,
            isActive: true,
            phone: true,
            whatsappNumber: true,
            whatsappEnabled: true,
            directions: true,
            village: { select: { id: true, nameAr: true, district: { select: { id: true, nameAr: true } } } },
            services: {
              orderBy: { isActive: 'asc' },
              select: {
                id: true,
                isActive: true,
                bookingMode: true,
                price: true,
                priceVerifiedAt: true,
                currency: true,
                durationMinutes: true,
                capacity: true,
                bufferMinutes: true,
                homeCollectionAvailable: true,
                acceptsOnlinePayment: true,
                preparationInstructions: true,
                medicalService: { select: { id: true, nameAr: true } },
                doctor: { select: { id: true, fullName: true, verification: true } },
                _count: { select: { bookings: true } },
              },
            },
          },
        },
        _count: { select: { memberships: true } },
      },
    });
  }

  /**
   * The organisation-wide booking switch. One transaction changes every service of this facility that takes bookings
   * at all, records the policy for the services it will grow later, and writes the same kind of audit row a per-service
   * change writes. Contact-only services are left alone: a facility saying «تلقائي» does not turn a phone-only service
   * into an online one.
   */
  async setBookingAcceptance(adminId: string, organizationId: string, acceptance: 'AUTO' | 'CONFIRM', reason?: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    const mode = acceptance === 'AUTO' ? 'DIRECT' : 'REQUEST';
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.branchService.updateMany({
        where: { branch: { organizationId }, bookingMode: { in: ['DIRECT', 'REQUEST'] } },
        data: { bookingMode: mode },
      });
      await tx.organization.update({ where: { id: organizationId }, data: { bookingAcceptance: acceptance } });
      await this.audit(tx, adminId, 'ORGANIZATION_BOOKING_ACCEPTANCE_UPDATED', 'Organization', organizationId, reason, {
        acceptance,
        bookingMode: mode,
        servicesChanged: changed.count,
        name: org.name,
      });
      return { acceptance, servicesChanged: changed.count };
    });
  }

  /**
   * «الإلغاء قبل الميعاد»: the window this clinic's patients cancel inside. `null` puts it back on the platform default,
   * which is the honest way to say «مش محددة» rather than storing a number that only looks like a choice.
   */
  async setCancelCutoff(adminId: string, organizationId: string, hours: number | null, reason?: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    const value = hours === null ? null : Math.min(Math.max(Math.floor(hours), 0), MAX_CANCEL_CUTOFF_HOURS);
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { cancelCutoffHours: value } });
      await this.audit(tx, adminId, 'ORGANIZATION_CANCEL_CUTOFF_UPDATED', 'Organization', organizationId, reason, {
        cancelCutoffHours: value,
        defaultHours: DEFAULT_CANCEL_CUTOFF_HOURS,
        name: org.name,
      });
      return { cancelCutoffHours: value, effectiveHours: cancelCutoffHours(value), defaultHours: DEFAULT_CANCEL_CUTOFF_HOURS };
    });
  }

  /**
   * «نوع العيادة»: what this clinic does, which is what makes one of the two modules available to it. Setting a kind
   * does not open a module; it only says which one can be opened. Clearing it closes both, because a module whose kind
   * no longer matches can never be open.
   */
  async setClinicKind(adminId: string, organizationId: string, kind: 'DENTAL' | 'PHYSIO' | null, reason?: string | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, clinicKind: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: organizationId },
        data: {
          clinicKind: kind,
          // A kind that no longer matches a module shuts that module: leaving it open would be a switch that lies.
          ...(kind === 'DENTAL'
            ? { modulePhysio: false }
            : kind === 'PHYSIO'
              ? { moduleDental: false }
              : { moduleDental: false, modulePhysio: false }),
        },
      });
      await this.audit(tx, adminId, 'ORGANIZATION_CLINIC_KIND_UPDATED', 'Organization', organizationId, reason ?? undefined, {
        clinicKind: kind,
        from: org.clinicKind,
        name: org.name,
      });
      return { clinicKind: kind };
    });
  }

  /**
   * One module for one clinic. The kind has to match, or the panel would be opening a screen the clinic can never use;
   * the platform switch (MODULE_DENTAL / MODULE_PHYSIO) still sits above this and closes it everywhere at once.
   */
  async setClinicModule(adminId: string, organizationId: string, module: 'DENTAL' | 'PHYSIO', enabled: boolean, reason?: string | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, clinicKind: true, moduleDental: true, modulePhysio: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    if (enabled && org.clinicKind !== module)
      throw new BadRequestException({
        code: 'CLINIC_KIND_MISMATCH',
        message: 'حدد نوع العيادة الأول (أسنان أو علاج طبيعي) قبل ما تفتح الوحدة دي.',
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: organizationId },
        data: module === 'DENTAL' ? { moduleDental: enabled } : { modulePhysio: enabled },
      });
      await this.audit(
        tx,
        adminId,
        enabled ? `ORGANIZATION_${module}_ON` : `ORGANIZATION_${module}_OFF`,
        'Organization',
        organizationId,
        reason ?? undefined,
        {
          module,
          enabled,
          name: org.name,
        },
      );
      return { module, enabled };
    });
  }

  /**
   * «الطابور الحي» for one clinic: the desk board, the wall screen and the patient's own turn. Off unless the owner
   * opens it here, and the platform switch LIVE_QUEUE still sits above it — closing that one closes the queue at every
   * clinic at once without touching a single clinic's own choice.
   */
  async setQueue(adminId: string, organizationId: string, enabled: boolean, reason?: string | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, queueEnabled: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { queueEnabled: enabled } });
      await this.audit(
        tx,
        adminId,
        enabled ? 'ORGANIZATION_QUEUE_ON' : 'ORGANIZATION_QUEUE_OFF',
        'Organization',
        organizationId,
        reason ?? undefined,
        { queueEnabled: enabled, from: org.queueEnabled, name: org.name },
      );
      return { queueEnabled: enabled };
    });
  }

  /**
   * «تذكير المتابعة» for one clinic: whether this clinic may put a follow-up reminder on a visit it finished. Closed
   * until the owner opens it here — the trial clinics first — and the platform switch VISIT_FOLLOW_UP still sits above
   * it: closing that one stops every clinic's reminders at once.
   */
  async setFollowUps(adminId: string, organizationId: string, enabled: boolean, reason?: string | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, followUpsEnabled: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { followUpsEnabled: enabled } });
      await this.audit(
        tx,
        adminId,
        enabled ? 'ORGANIZATION_FOLLOW_UPS_ON' : 'ORGANIZATION_FOLLOW_UPS_OFF',
        'Organization',
        organizationId,
        reason ?? undefined,
        { followUpsEnabled: enabled, from: org.followUpsEnabled, name: org.name },
      );
      return { followUpsEnabled: enabled };
    });
  }

  /**
   * «مرفقات الزيارة» for one clinic: whether this clinic may file a prescription, a lab result or a scan against a
   * visit. Closed for every clinic until the owner opens it here — the trial clinics first — and the platform switch
   * VISIT_ATTACHMENTS still sits above it: closing that one closes the feature at every clinic at once.
   */
  async setAttachments(adminId: string, organizationId: string, enabled: boolean, reason?: string | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, attachmentsEnabled: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { attachmentsEnabled: enabled } });
      await this.audit(
        tx,
        adminId,
        enabled ? 'ORGANIZATION_ATTACHMENTS_ON' : 'ORGANIZATION_ATTACHMENTS_OFF',
        'Organization',
        organizationId,
        reason ?? undefined,
        { attachmentsEnabled: enabled, from: org.attachmentsEnabled, name: org.name },
      );
      return { attachmentsEnabled: enabled };
    });
  }

  async createOrganization(adminId: string, dto: OrganizationCreateDto) {
    const status = dto.status ?? 'UNVERIFIED';
    // «المنشأة الجديدة تبدأ إزاي»: the add form can name this facility's policy, and left alone it takes the one the owner
    // set for new facilities in «المنشآت والفروع». Before this, a facility added from here stored no policy at all, and
    // every service it added afterwards fell back to «طلب حجز», so the patient picked a day and never a time.
    const acceptance = dto.bookingAcceptance ?? (await this.rules.newFacilityBookingAcceptance());
    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          type: dto.type,
          verificationStatus: status,
          bookingAcceptance: acceptance,
          verifiedAt: status === 'VERIFIED' ? new Date() : null,
          lastReviewedAt: status === 'VERIFIED' ? new Date() : null,
        },
      });
      let branch = null;
      if (dto.branch) {
        const village = await tx.village.findUnique({ where: { id: dto.branch.villageId }, select: { id: true } });
        if (!village) throw new BadRequestException({ code: 'SIGNUP_UNKNOWN_VILLAGE', message: 'Unknown village' });
        // A brand-new organisation has no stage yet, so this passes; it is here so no branch is created anywhere without
        // the same check.
        await this.limits.assertBranchAllowed(org.id, tx);
        branch = await tx.branch.create({
          data: {
            organizationId: org.id,
            villageId: dto.branch.villageId,
            name: dto.branch.name.trim(),
            addressLine: dto.branch.addressLine.trim(),
            directions: dto.branch.directions,
            phone: dto.branch.phone,
            latitude: dto.branch.latitude,
            longitude: dto.branch.longitude,
          },
        });
      }
      let owner: { userId: string; email: string; temporaryPassword?: string } | null = null;
      if (dto.owner) {
        // A brand-new organisation has no stage yet, so the cap passes; the check is here so the owner membership is
        // created through the same rule as every other membership.
        await this.limits.assertStaffAllowed(org.id, tx);
        const email = dto.owner.email.trim().toLowerCase();
        const existing = await tx.user.findUnique({ where: { email }, select: { id: true } });
        if (existing) {
          await tx.organizationMembership.create({
            data: { userId: existing.id, organizationId: org.id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
          });
          owner = { userId: existing.id, email };
        } else {
          const temporaryPassword = dto.owner.temporaryPassword ?? process.env.STAFF_INITIAL_PASSWORD ?? newTemporaryPassword();
          const typed = dto.owner.temporaryPassword
            ? passwordProblem(dto.owner.temporaryPassword, { email }, (await this.rules.get()).passwordMinLength)
            : null;
          if (typed) throw new BadRequestException(typed);
          const user = await tx.user.create({
            data: {
              email,
              displayName: (dto.owner.displayName ?? dto.name).trim(),
              passwordHash: await argon2.hash(temporaryPassword),
              status: UserStatus.ACTIVE,
              passwordChangeRequired: true,
            },
          });
          await tx.organizationMembership.create({
            data: { userId: user.id, organizationId: org.id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
          });
          // A password the caller supplied (or the platform default) is never echoed back.
          owner = {
            userId: user.id,
            email,
            ...(dto.owner.temporaryPassword || process.env.STAFF_INITIAL_PASSWORD ? {} : { temporaryPassword }),
          };
        }
      }
      await this.audit(tx, adminId, 'ORGANIZATION_CREATED', 'Organization', org.id, undefined, {
        name: org.name,
        type: org.type,
        status,
        withBranch: !!branch,
        withOwner: !!owner,
      });
      return { organization: org, branch, owner };
    });
  }

  async updateOrganization(adminId: string, id: string, dto: OrganizationUpdateDto) {
    const current = await this.prisma.organization.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.description !== undefined) data.description = dto.description === null ? null : dto.description.trim() || null;
    if (dto.isFeatured !== undefined) data.isFeatured = dto.isFeatured;
    if (dto.specialtyAr !== undefined) data.specialtyAr = dto.specialtyAr === null ? null : dto.specialtyAr.trim() || null;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({ where: { id }, data });
      await this.audit(tx, adminId, 'ORGANIZATION_UPDATED', 'Organization', id, undefined, { changes: data });
      return updated;
    });
  }

  /**
   * «خطة العيادة»: FREE, TIER_1 or TIER_2, changed from the clinic's own card in the panel.
   *
   * It is a commercial key and nothing else. It says what the clinic pays for - being listed, its reports and data, and
   * what comes after it grows - and it never stands in for a patient's agreement: the switches that decide what is
   * collected on a patient are a separate list, in a separate place, and this one cannot open them.
   *
   * Every change is in the audit log with who did it, what it was before and the reason he typed.
   */
  async setOrganizationPlan(adminId: string, id: string, dto: OrganizationPlanDto) {
    const current = await this.prisma.organization.findUnique({ where: { id }, select: { id: true, name: true, plan: true } });
    if (!current) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id },
        data: { plan: dto.plan as ClinicPlan },
        select: { id: true, name: true, plan: true },
      });
      await this.audit(tx, adminId, 'ORGANIZATION_PLAN_CHANGED', 'Organization', id, dto.reason, {
        name: current.name,
        from: current.plan,
        to: updated.plan,
      });
      return updated;
    });
  }

  async setOrganizationStatus(adminId: string, id: string, dto: OrganizationStatusDto) {
    const current = await this.prisma.organization.findUnique({ where: { id }, select: { id: true, verificationStatus: true } });
    if (!current) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id },
        data: {
          verificationStatus: dto.status as VerificationStatus,
          verifiedAt: dto.status === 'VERIFIED' ? new Date() : null,
          lastReviewedAt: new Date(),
          // The instant the 90-day retention period for this facility's accounts counts from: stamped when the status
          // becomes SUSPENDED, and cleared when the facility leaves SUSPENDED, so the column always answers "since
          // when" and never describes a facility that is running.
          suspendedAt: dto.status === 'SUSPENDED' ? (current.verificationStatus === 'SUSPENDED' ? undefined : new Date()) : null,
        },
      });
      // The facility's verification is the one switch that decides whether it takes bookings at all: the public page,
      // the slots, the nearest-appointment strip and the booking endpoint all ask serviceIsBookable, which reads it.
      // A suspension therefore stops bookings by itself, and an approval opens them again.
      //
      // This used to force every branch and every service off instead, and nothing ever turned them back on: approving
      // a suspended facility left it dead (its page 404 and every booking refused) until someone reopened each switch
      // by hand. It also overrode the owner's own switches, so a branch he had closed for the winter came back with the
      // facility. The owner's switches are his; this one is the platform's.
      const bookingsOpen = dto.status === 'VERIFIED';
      // A place that asked for its page is linked (and a missing phone filled) by this same approval, never earlier.
      const claim =
        dto.status === 'VERIFIED' || dto.status === 'REJECTED'
          ? await settleDirectoryClaim(tx, id, dto.status, { type: 'ADMIN', id: adminId, reason: dto.reason })
          : null;
      // A facility that did not claim an existing place is listed in the directory by the same approval, so a place
      // that signs itself up is visible where patients browse instead of only on its own page. A claim already
      // linked its place, and publishSignupListing leaves that alone.
      const listing = dto.status === 'VERIFIED' ? await publishSignupListing(tx, id, { type: 'ADMIN', id: adminId }) : null;
      // A rejected facility stops being a place in the directory in the same action, so the two never disagree: no
      // live listing with nothing behind it.
      //
      // A **suspended** one does not. Suspension and hiding are two different statements: a clinic that stops paying is
      // still a real place in Mutubas, and a directory that drops it loses a patient the place it exists for. What a
      // suspension closes is the booking — serviceIsBookable reads the status, so no new booking is taken — and the
      // place keeps its page. Hiding stays the owner's own switch on the listing (isPublished), which is the one thing
      // that takes a place out of the directory.
      const hidden = dto.status === 'REJECTED' ? await hideListingsForOrganization(tx, id, { type: 'ADMIN', id: adminId }, dto.reason) : 0;
      await this.audit(tx, adminId, `ORGANIZATION_STATUS_${dto.status}`, 'Organization', id, dto.reason, {
        previousStatus: current.verificationStatus,
        // What this decision did to the place as a patient sees it: whether it takes bookings, and how many directory
        // listings came or went with it.
        bookingsOpen,
        listingsHidden: hidden,
      });
      return { ...updated, claim, listing, listingsHidden: hidden, bookingsOpen };
    });
  }

  async deleteOrganization(adminId: string, id: string, dto: DeleteDto) {
    const org = await this.prisma.organization.findUnique({
      where: { id },
      select: { id: true, name: true, branches: { select: { id: true } } },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    this.assertConfirm(dto.confirmName, org.name);
    // Who works here now, read before the delete takes their memberships with it.
    const members = await this.prisma.organizationMembership.findMany({
      where: { organizationId: id },
      select: { userId: true },
    });
    const memberUserIds = [...new Set(members.map((m) => m.userId))];
    const bookings = await this.prisma.booking.count({ where: { branchService: { branch: { organizationId: id } } } });
    if (bookings > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_ORGANIZATION_WITH_BOOKINGS',
        message: `Cannot delete: ${bookings} bookings reference this organization. Suspend it instead.`,
        // The panel is Arabic. A refusal that only arrives in English is a wall in the middle of the screen, and the
        // staff delete below it already answered in Arabic, so the language was not even the same across one list.
        messageAr: `مقدرناش نحذف المنشأة: فيها ${bookings} حجز. أوقفها بدل ما تحذفها.`,
        bookings: bookings,
      });
    return this.prisma.$transaction(async (tx) => {
      // The place leaves the directory with the facility. The relation is onDelete: SetNull, so without this the
      // listing survived the delete detached from its owner and stayed published in /directory: a clinic that no
      // longer exists was still shown to patients, and nothing in the panel said so. Hiding rather than deleting keeps
      // a place that came from the public sources and was later linked, which the admin can still re-link or remove.
      const listingsHidden = await hideListingsForOrganization(tx, id, { type: 'ADMIN', id: adminId }, dto.reason);
      await tx.branch.deleteMany({ where: { organizationId: id } });
      await tx.organization.delete({ where: { id } });
      // «حساب بلا عيادة»: the facility is gone, and its people's accounts used to stay ACTIVE for ever, able to sign in
      // to nothing. Suspending is the reversible answer: it closes the door at sign-in and on every live session, keeps
      // the history and the audit trail they wrote, and reactivating is one switch if the person is hired somewhere else.
      // Anyone who still belongs to another facility is left exactly as they are.
      const stranded = memberUserIds.length
        ? (
            await tx.user.findMany({
              where: { id: { in: memberUserIds }, status: 'ACTIVE', memberships: { none: {} } },
              select: { id: true },
            })
          ).map((u) => u.id)
        : [];
      if (stranded.length) await tx.user.updateMany({ where: { id: { in: stranded } }, data: { status: 'SUSPENDED' } });
      await this.audit(tx, adminId, 'ORGANIZATION_DELETED', 'Organization', id, dto.reason, {
        name: org.name,
        branchesRemoved: org.branches.length,
        listingsHidden,
        accountsSuspended: stranded.length,
      });
      return { deleted: true, listingsHidden, accountsSuspended: stranded.length };
    });
  }

  // ---------- «ملف المنشأة» ----------
  /**
   * What each facility in «المنشآت» needs beyond the row itself: where it came from, and how much it has been used.
   *
   * It is a separate read on purpose. The panel opens on that list, and every question the opening asks is a round
   * trip the owner waits behind on the free instance; three more of them would slow the whole panel down for two
   * columns. The section asks this beside the list, and if it never answers the list still renders, without them.
   */
  async organizationSummary() {
    const orgs = await this.prisma.organization.findMany({ take: 300, select: { id: true, branches: { select: { id: true } } } });
    const ids = orgs.map((o) => o.id);
    const orgOfBranch = new Map<string, string>();
    for (const org of orgs) for (const branch of org.branches) orgOfBranch.set(branch.id, org.id);
    const [usage, signups, claims, created] = await Promise.all([
      this.prisma.booking.groupBy({
        by: ['branchId'],
        where: { branchId: { in: [...orgOfBranch.keys()] } },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: { action: 'CLINIC_SELF_SIGNUP', entityType: 'Organization', entityId: { in: ids } },
        select: { entityId: true, createdAt: true },
      }),
      this.prisma.directoryClaim.findMany({
        where: { organizationId: { in: ids } },
        select: { organizationId: true, status: true, createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: { action: 'ORGANIZATION_CREATED', entityType: 'Organization', entityId: { in: ids } },
        select: { entityId: true, createdAt: true },
      }),
    ]);
    const bookings = new Map<string, number>();
    const lastBooking = new Map<string, Date>();
    for (const row of usage) {
      const orgId = orgOfBranch.get(row.branchId);
      if (!orgId) continue;
      bookings.set(orgId, (bookings.get(orgId) ?? 0) + row._count._all);
      const at = row._max.createdAt;
      const seen = lastBooking.get(orgId);
      if (at && (!seen || at > seen)) lastBooking.set(orgId, at);
    }
    const selfSignup = new Map(signups.map((r) => [r.entityId, r.createdAt]));
    const adminCreated = new Map(created.map((r) => [r.entityId, r.createdAt]));
    const claimOf = new Map(claims.filter((c) => c.organizationId).map((c) => [c.organizationId as string, c]));
    return orgs.map((org) => {
      const claim = claimOf.get(org.id);
      const signupAt = selfSignup.get(org.id);
      const createdByAdmin = adminCreated.get(org.id);
      // A claim outranks the sign-up that carried it: both rows exist for the same facility, and the claim is what
      // the owner is looking for when he asks where this place came from.
      const source = claim ? 'CLAIM' : signupAt ? 'SELF' : createdByAdmin ? 'ADMIN' : 'UNKNOWN';
      const sourceAt = claim?.createdAt ?? signupAt ?? createdByAdmin ?? null;
      return {
        id: org.id,
        source,
        sourceAt: sourceAt ? sourceAt.toISOString() : null,
        claimStatus: claim?.status ?? null,
        bookings: bookings.get(org.id) ?? 0,
        lastBookingAt: lastBooking.get(org.id)?.toISOString() ?? null,
      };
    });
  }

  /**
   * One facility's whole story on one screen: where it came from, every status it has been through and who moved it,
   * how many bookings it has taken and when it was last touched, and the audit rows behind all of it in one order.
   *
   * Bookings are counted and never listed. The patient's name, phone and note stay in «الحجوزات», the one screen built
   * to show them; nothing here reads a booking row past its date and the branch it belongs to.
   */
  async organizationFile(id: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        type: true,
        plan: true,
        // «بداية ميعاد» and its siblings: the package the clinic sees on its own screen, which is not the internal level.
        planStageKey: true,
        specialtyAr: true,
        description: true,
        verificationStatus: true,
        verifiedAt: true,
        lastReviewedAt: true,
        createdAt: true,
        updatedAt: true,
        bookingAcceptance: true,
        cancelCutoffHours: true,
        clinicKind: true,
        moduleDental: true,
        modulePhysio: true,
        queueEnabled: true,
        followUpsEnabled: true,
        attachmentsEnabled: true,
        isFeatured: true,
        branches: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            isActive: true,
            village: { select: { nameAr: true } },
            services: { select: { id: true, isActive: true } },
          },
        },
        memberships: { select: { id: true, role: true, status: true, user: { select: { displayName: true, email: true } } } },
        directoryListings: { select: { id: true, nameAr: true, isPublished: true, verificationStatus: true } },
        directoryClaims: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, status: true, createdAt: true, decidedAt: true, contactName: true, listing: { select: { nameAr: true } } },
        },
      },
    });
    if (!org) throw new NotFoundException('Organization not found');

    const branchIds = org.branches.map((b) => b.id);
    const serviceIds = org.branches.flatMap((b) => b.services.map((s) => s.id));
    const membershipIds = org.memberships.map((m) => m.id);
    const listingIds = org.directoryListings.map((l) => l.id);
    const [bookings, lastBooking, audit] = await Promise.all([
      this.prisma.booking.count({ where: { branchId: { in: branchIds } } }),
      this.prisma.booking.findFirst({
        where: { branchId: { in: branchIds } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: {
          OR: [
            { entityType: 'Organization', entityId: id },
            { entityType: 'Branch', entityId: { in: branchIds } },
            { entityType: 'BranchService', entityId: { in: serviceIds } },
            { entityType: 'OrganizationMembership', entityId: { in: membershipIds } },
            { entityType: 'DirectoryListing', entityId: { in: listingIds } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          reason: true,
          metadata: true,
          actorType: true,
          createdAt: true,
          actor: { select: { displayName: true, email: true } },
        },
      }),
    ]);

    // Who did it. The panel's own actions carry the platform admin's id in the metadata rather than a user row, so the
    // names behind those ids are read once for the whole file instead of per row.
    const adminIds = new Set<string>();
    for (const row of audit) {
      const meta = row.metadata as Record<string, unknown> | null;
      for (const key of ['platformAdminId', 'adminId']) {
        const value = meta?.[key];
        if (typeof value === 'string') adminIds.add(value);
      }
    }
    const admins = adminIds.size
      ? await this.prisma.platformAdmin.findMany({
          where: { id: { in: [...adminIds] } },
          select: { id: true, displayName: true, email: true },
        })
      : [];
    const adminName = new Map(admins.map((a) => [a.id, a.displayName || a.email]));
    const by = (row: (typeof audit)[number]) => {
      const meta = row.metadata as Record<string, unknown> | null;
      const adminId = (meta?.platformAdminId ?? meta?.adminId) as string | undefined;
      const name = adminId ? adminName.get(adminId) : undefined;
      if (row.actorType === 'ADMIN') return { kind: 'ADMIN' as const, name: name ?? 'إدارة المنصة' };
      if (row.actorType === 'SYSTEM') return { kind: 'SYSTEM' as const, name: 'النظام' };
      return { kind: 'USER' as const, name: row.actor?.displayName || row.actor?.email || 'حساب مش معروف' };
    };

    /** The metadata keys worth showing beside a row. Anything else stays in the log's own detail view. */
    const SHOWN: Record<string, true> = {
      name: true,
      type: true,
      status: true,
      previousStatus: true,
      changes: true,
      fields: true,
      role: true,
      listingName: true,
      listingsHidden: true,
      bookingsOpen: true,
      acceptance: true,
      cancelCutoffHours: true,
      plan: true,
      from: true,
      to: true,
      withBranch: true,
      withOwner: true,
      branchName: true,
      email: true,
    };
    const timeline = audit.map((row) => {
      const meta = row.metadata as Record<string, unknown> | null;
      const details: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(meta ?? {})) if (SHOWN[key] && value !== null && value !== undefined) details[key] = value;
      return {
        id: row.id,
        at: row.createdAt.toISOString(),
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        reason: row.reason,
        actorType: row.actorType,
        by: by(row),
        details,
      };
    });

    // Every status the facility has been through, oldest first, read off the same log: the panel writes one row per
    // decision, and the row carries what it was before, so the history needs no second table.
    const statusRows = audit
      .filter((row) => row.entityType === 'Organization' && row.action.startsWith('ORGANIZATION_STATUS_'))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const createdRow = audit.find((row) => row.action === 'ORGANIZATION_CREATED' && row.entityType === 'Organization');
    const signupRow = audit.find((row) => row.action === 'CLINIC_SELF_SIGNUP');
    // A facility that signed itself up has no ORGANIZATION_CREATED row; the sign-up row is its first moment, and the
    // status it started on is the one that path writes (PENDING, «قيد المراجعة»). Without this the history opened on
    // «غير موثقة» attributed to nobody, and the next row said it came from «قيد المراجعة» — two rows that disagreed.
    const originRow = createdRow ?? signupRow ?? null;
    const originMeta = originRow?.metadata as Record<string, unknown> | null;
    const statusHistory = [
      {
        status: typeof originMeta?.status === 'string' ? originMeta.status : signupRow ? 'PENDING' : 'UNVERIFIED',
        at: (originRow?.createdAt ?? org.createdAt).toISOString(),
        previous: null as string | null,
        by: originRow ? by(originRow) : { kind: 'UNKNOWN' as const, name: 'مش معروف' },
        reason: originRow?.reason ?? null,
      },
      ...statusRows.map((row) => {
        const meta = row.metadata as Record<string, unknown> | null;
        return {
          status: row.action.replace('ORGANIZATION_STATUS_', ''),
          at: row.createdAt.toISOString(),
          previous: typeof meta?.previousStatus === 'string' ? meta.previousStatus : null,
          by: by(row),
          reason: row.reason ?? null,
        };
      }),
    ];

    const claim = org.directoryClaims[0] ?? null;
    const source = claim ? 'CLAIM' : signupRow ? 'SELF' : createdRow ? 'ADMIN' : 'UNKNOWN';
    const sourceAt = claim?.createdAt ?? signupRow?.createdAt ?? createdRow?.createdAt ?? org.createdAt;

    // The last thing that happened to this facility, whichever kind of change it was. A status change is in the same
    // list, so the newest row is the honest answer to «آخر تعديل».
    const lastEditRow = audit[0] ?? null;
    const lastActivity =
      [lastEditRow?.createdAt, lastBooking?.createdAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    return {
      organization: {
        id: org.id,
        name: org.name,
        type: org.type,
        plan: org.plan,
        planStageKey: org.planStageKey,
        specialtyAr: org.specialtyAr,
        description: org.description,
        verificationStatus: org.verificationStatus,
        verifiedAt: org.verifiedAt?.toISOString() ?? null,
        lastReviewedAt: org.lastReviewedAt?.toISOString() ?? null,
        createdAt: org.createdAt.toISOString(),
        updatedAt: org.updatedAt.toISOString(),
        bookingAcceptance: org.bookingAcceptance,
        cancelCutoffHours: org.cancelCutoffHours,
        clinicKind: org.clinicKind,
        moduleDental: org.moduleDental,
        modulePhysio: org.modulePhysio,
        queueEnabled: org.queueEnabled,
        followUpsEnabled: org.followUpsEnabled,
        attachmentsEnabled: org.attachmentsEnabled,
        isFeatured: org.isFeatured,
      },
      source: {
        kind: source,
        at: sourceAt.toISOString(),
        claim: claim
          ? {
              id: claim.id,
              status: claim.status,
              at: claim.createdAt.toISOString(),
              decidedAt: claim.decidedAt?.toISOString() ?? null,
              place: claim.listing?.nameAr ?? null,
              contactName: claim.contactName,
            }
          : null,
      },
      status: {
        current: org.verificationStatus,
        since: statusHistory[statusHistory.length - 1]?.at ?? org.createdAt.toISOString(),
        history: statusHistory,
      },
      counts: {
        bookings,
        lastBookingAt: lastBooking?.createdAt.toISOString() ?? null,
        lastActivityAt: lastActivity ? lastActivity.toISOString() : null,
        branches: org.branches.length,
        activeBranches: org.branches.filter((b) => b.isActive).length,
        services: serviceIds.length,
        activeServices: org.branches.flatMap((b) => b.services).filter((s) => s.isActive).length,
        members: org.memberships.filter((m) => m.status === 'ACTIVE').length,
      },
      lastEdit: lastEditRow
        ? { at: lastEditRow.createdAt.toISOString(), action: lastEditRow.action, entityType: lastEditRow.entityType, by: by(lastEditRow) }
        : null,
      branches: org.branches.map((b) => ({
        id: b.id,
        name: b.name,
        village: b.village.nameAr,
        isActive: b.isActive,
        services: b.services.length,
      })),
      listings: org.directoryListings.map((l) => ({
        id: l.id,
        nameAr: l.nameAr,
        isPublished: l.isPublished,
        verificationStatus: l.verificationStatus,
      })),
      timeline,
    };
  }

  // ---------- Branches ----------
  async createBranch(adminId: string, organizationId: string, dto: BranchSeedDto) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
    if (!village) throw new BadRequestException({ code: 'SIGNUP_UNKNOWN_VILLAGE', message: 'Unknown village' });
    return this.prisma.$transaction(async (tx) => {
      // «حدود الباقة»: the panel adds a branch through the same rule the clinic does, so a free stage cannot be pushed
      // past its cap by the screen that is supposed to enforce it.
      await this.limits.assertBranchAllowed(organizationId, tx);
      const branch = await tx.branch.create({
        data: {
          organizationId,
          villageId: dto.villageId,
          name: dto.name.trim(),
          addressLine: dto.addressLine.trim(),
          directions: dto.directions,
          phone: dto.phone,
          latitude: dto.latitude,
          longitude: dto.longitude,
        },
      });
      await this.audit(tx, adminId, 'BRANCH_CREATED', 'Branch', branch.id, undefined, { organizationId, name: branch.name });
      return branch;
    });
  }

  async updateBranch(adminId: string, organizationId: string, branchId: string, dto: BranchUpdateDto) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    if (dto.villageId) {
      const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
      if (!village) throw new BadRequestException({ code: 'SIGNUP_UNKNOWN_VILLAGE', message: 'Unknown village' });
    }
    const data: Record<string, unknown> = {};
    for (const key of ['villageId', 'directions', 'phone', 'whatsappNumber', 'whatsappEnabled', 'latitude', 'longitude'] as const)
      if (dto[key] !== undefined) data[key] = dto[key];
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.addressLine !== undefined) data.addressLine = dto.addressLine.trim();
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branch.update({ where: { id: branchId }, data });
      await this.audit(tx, adminId, 'BRANCH_UPDATED', 'Branch', branchId, undefined, { organizationId, changes: data });
      return updated;
    });
  }

  async deleteBranch(adminId: string, organizationId: string, branchId: string, dto: DeleteDto) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true, name: true } });
    if (!branch) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    this.assertConfirm(dto.confirmName, branch.name);
    const bookings = await this.prisma.booking.count({ where: { branchId } });
    if (bookings > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_BRANCH_WITH_BOOKINGS',
        message: `Cannot delete: ${bookings} bookings reference this branch. Deactivate it instead.`,
        messageAr: `مقدرناش نحذف الفرع: فيه ${bookings} حجز. عطّله بدل ما تحذفه.`,
        bookings: bookings,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.branch.delete({ where: { id: branchId } });
      await this.audit(tx, adminId, 'BRANCH_DELETED', 'Branch', branchId, dto.reason, { organizationId, name: branch.name });
      return { deleted: true };
    });
  }

  // ---------- Medical services (catalog) ----------
  listMedicalServices() {
    return this.prisma.medicalService.findMany({
      orderBy: [{ category: 'asc' }, { nameAr: 'asc' }],
      take: 500,
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        category: true,
        description: true,
        isActive: true,
        _count: { select: { offerings: true } },
      },
    });
  }

  async createMedicalService(adminId: string, dto: MedicalServiceDto) {
    return this.prisma.$transaction(async (tx) => {
      const service = await tx.medicalService.create({
        data: {
          nameAr: dto.nameAr.trim(),
          nameEn: dto.nameEn,
          category: dto.category,
          description: dto.description,
        },
      });
      await this.audit(tx, adminId, 'MEDICAL_SERVICE_CREATED', 'MedicalService', service.id, undefined, {
        nameAr: service.nameAr,
        category: service.category,
      });
      return service;
    });
  }

  async updateMedicalService(adminId: string, id: string, dto: MedicalServiceUpdateDto) {
    const current = await this.prisma.medicalService.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_MEDICAL_SERVICE_NOT_FOUND', message: 'Medical service not found' });
    const data: Record<string, unknown> = {};
    if (dto.nameAr !== undefined) data.nameAr = dto.nameAr.trim();
    for (const key of ['nameEn', 'category', 'description', 'isActive'] as const) if (dto[key] !== undefined) data[key] = dto[key];
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.medicalService.update({ where: { id }, data });
      await this.audit(tx, adminId, 'MEDICAL_SERVICE_UPDATED', 'MedicalService', id, undefined, { changes: data });
      return updated;
    });
  }

  async deleteMedicalService(adminId: string, id: string, dto: DeleteDto) {
    const service = await this.prisma.medicalService.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!service) throw new NotFoundException({ code: 'ADMIN_MEDICAL_SERVICE_NOT_FOUND', message: 'Medical service not found' });
    this.assertConfirm(dto.confirmName, service.nameAr);
    const offerings = await this.prisma.branchService.count({ where: { medicalServiceId: id } });
    if (offerings > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_SERVICE_IN_USE',
        message: `Cannot delete: ${offerings} branch services use it. Deactivate it instead.`,
        messageAr: `مقدرناش نحذف الخدمة: ${offerings} فرع بيستخدمها. عطّلها بدل ما تحذفها.`,
        offerings: offerings,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.medicalService.delete({ where: { id } });
      await this.audit(tx, adminId, 'MEDICAL_SERVICE_DELETED', 'MedicalService', id, dto.reason, { nameAr: service.nameAr });
      return { deleted: true };
    });
  }

  // ---------- Branch services (offerings) ----------
  async createBranchService(adminId: string, branchId: string, dto: BranchServiceCreateDto) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, organization: { select: { bookingAcceptance: true } } },
    });
    if (!branch) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    const medical = await this.prisma.medicalService.findUnique({ where: { id: dto.medicalServiceId }, select: { id: true } });
    if (!medical) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_MEDICAL_SERVICE', message: 'Unknown medical service' });
    if (dto.doctorId) {
      const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: dto.doctorId }, select: { id: true } });
      if (!doctor) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_DOCTOR', message: 'Unknown doctor' });
    }
    return this.prisma.$transaction(async (tx) => {
      const offering = await tx.branchService.create({
        data: {
          branchId,
          medicalServiceId: dto.medicalServiceId,
          doctorId: dto.doctorId ?? null,
          // A service added to a facility that already chose a policy follows it instead of quietly defaulting to REQUEST.
          bookingMode: dto.bookingMode ?? (branch.organization.bookingAcceptance === 'AUTO' ? 'DIRECT' : 'REQUEST'),
          durationMinutes: dto.durationMinutes,
          bufferMinutes: dto.bufferMinutes ?? 0,
          capacity: dto.capacity ?? 1,
          price: dto.price,
          preparationInstructions: dto.preparationInstructions,
          homeCollectionAvailable: dto.homeCollectionAvailable ?? false,
          acceptsOnlinePayment: dto.acceptsOnlinePayment ?? false,
        },
      });
      await this.audit(tx, adminId, 'BRANCH_SERVICE_CREATED', 'BranchService', offering.id, undefined, {
        branchId,
        medicalServiceId: dto.medicalServiceId,
        doctorId: dto.doctorId ?? null,
      });
      return offering;
    });
  }

  async updateBranchService(adminId: string, branchId: string, serviceId: string, dto: BranchServiceUpdateDto) {
    const offering = await this.prisma.branchService.findFirst({ where: { id: serviceId, branchId }, select: { id: true } });
    if (!offering) throw new NotFoundException({ code: 'ADMIN_BRANCH_SERVICE_NOT_FOUND', message: 'Branch service not found' });
    if (dto.doctorId) {
      const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: dto.doctorId }, select: { id: true } });
      if (!doctor) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_DOCTOR', message: 'Unknown doctor' });
    }
    const data: Record<string, unknown> = {};
    for (const key of [
      'bookingMode',
      'durationMinutes',
      'bufferMinutes',
      'capacity',
      'price',
      'preparationInstructions',
      'homeCollectionAvailable',
      'acceptsOnlinePayment',
    ] as const) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    // The platform admin has the final say on a price. An explicit switch wins; otherwise a price the admin types here
    // is itself a confirmation, so no path can leave a stored price permanently unreadable by patients.
    if (dto.priceVerified !== undefined) data.priceVerifiedAt = dto.priceVerified ? new Date() : null;
    // Clearing a price clears its confirmation with it: a service with no price has nothing to confirm.
    else if (dto.price === null) data.priceVerifiedAt = null;
    else if (dto.price !== undefined) data.priceVerifiedAt = new Date();
    if (dto.clearDoctor) data.doctorId = null;
    else if (dto.doctorId !== undefined) data.doctorId = dto.doctorId;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branchService.update({ where: { id: serviceId }, data });
      await this.audit(tx, adminId, 'BRANCH_SERVICE_UPDATED', 'BranchService', serviceId, undefined, { branchId, changes: data });
      return updated;
    });
  }

  /**
   * A branch's bookable services, as «بنود الفروع والأسعار» lists them next to the catalogue.
   *
   * A clinic's real services are `BranchService` rows, not catalogue items, so a tab that reads only the catalogue says
   * «٠ بند» for every clinic while its page shows three services to patients. Each row carries what the panel needs to
   * edit it safely: whether it is switched on (a switched-off service is not on the page), and how many branches share
   * the name (the name is one catalogue row, not one per branch).
   */
  async catalogueServices(branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'ADMIN_BRANCH_NOT_FOUND', message: 'Branch not found' });
    const rows = await this.prisma.branchService.findMany({
      where: { branchId },
      orderBy: [{ isActive: 'desc' }, { medicalService: { nameAr: 'asc' } }],
      select: {
        id: true,
        isActive: true,
        bookingMode: true,
        durationMinutes: true,
        price: true,
        currency: true,
        priceVerifiedAt: true,
        medicalServiceId: true,
        medicalService: { select: { nameAr: true, category: true, description: true, isActive: true } },
        doctor: { select: { fullName: true } },
      },
    });
    if (!rows.length) return [];
    const shared = await this.prisma.branchService.groupBy({
      by: ['medicalServiceId'],
      where: { medicalServiceId: { in: rows.map((row) => row.medicalServiceId) } },
      _count: { _all: true },
    });
    const sharedBranches = new Map(shared.map((row) => [row.medicalServiceId, row._count._all]));
    return rows.map((row) => ({
      id: row.id,
      nameAr: row.medicalService.nameAr,
      category: row.medicalService.category,
      description: row.medicalService.description,
      // What a patient sees: the branch's own switch and the catalogue's switch both have to be on.
      isActive: row.isActive && row.medicalService.isActive,
      bookingMode: row.bookingMode,
      durationMinutes: row.durationMinutes,
      price: row.price === null ? null : Number(row.price),
      currency: row.currency,
      priceVerified: row.priceVerifiedAt !== null,
      doctorName: row.doctor?.fullName ?? null,
      sharedBranches: sharedBranches.get(row.medicalServiceId) ?? 1,
    }));
  }

  async deleteBranchService(adminId: string, branchId: string, serviceId: string, dto: DeleteDto) {
    const offering = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId },
      select: { id: true, medicalService: { select: { nameAr: true } } },
    });
    if (!offering) throw new NotFoundException({ code: 'ADMIN_BRANCH_SERVICE_NOT_FOUND', message: 'Branch service not found' });
    this.assertConfirm(dto.confirmName, offering.medicalService.nameAr);
    const bookings = await this.prisma.booking.count({ where: { branchServiceId: serviceId } });
    if (bookings > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_SERVICE_WITH_BOOKINGS',
        message: `Cannot delete: ${bookings} bookings reference this service. Deactivate it instead.`,
        messageAr: `مقدرناش نحذف الخدمة: عليها ${bookings} حجز. عطّلها بدل ما تحذفها.`,
        bookings: bookings,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.branchService.delete({ where: { id: serviceId } });
      await this.audit(tx, adminId, 'BRANCH_SERVICE_DELETED', 'BranchService', serviceId, dto.reason, {
        branchId,
        nameAr: offering.medicalService.nameAr,
      });
      return { deleted: true };
    });
  }

  // ---------- What patients said ----------
  /**
   * Every review on the platform, hidden ones included, newest first: what the owner needs to judge one and take it down.
   * A hidden row keeps its place in the list, marked, so undoing a wrong decision is a button and not a lost record.
   */
  listReviews(status: 'all' | 'visible' | 'hidden' = 'all') {
    return this.prisma.visitReview.findMany({
      where: status === 'visible' ? { hiddenAt: null } : status === 'hidden' ? { hiddenAt: { not: null } } : {},
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
      select: {
        id: true,
        rating: true,
        comment: true,
        patientLabel: true,
        createdAt: true,
        replyText: true,
        repliedAt: true,
        hiddenAt: true,
        hiddenReason: true,
        doctor: { select: { id: true, fullName: true } },
        booking: {
          select: {
            publicReference: true,
            branchService: {
              select: {
                medicalService: { select: { nameAr: true } },
                branch: { select: { name: true, organization: { select: { id: true, name: true } } } },
              },
            },
          },
        },
      },
    });
  }

  /** Takes a review down from every list, every average and the patient's page. The reason is kept with the row. */
  async hideReview(adminId: string, reviewId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.visitReview.findUnique({ where: { id: reviewId }, select: { id: true, hiddenAt: true, rating: true } });
      if (!review) throw new NotFoundException({ code: 'DOCTOR_REVIEW_NOT_FOUND', message: 'Review not found' });
      if (review.hiddenAt) return { id: review.id, hidden: true, unchanged: true };
      await tx.visitReview.update({
        where: { id: review.id },
        data: { hiddenAt: new Date(), hiddenById: adminId, hiddenReason: reason.slice(0, 300) },
      });
      await this.audit(tx, adminId, 'VISIT_REVIEW_HIDDEN', 'VisitReview', review.id, reason, { rating: review.rating });
      return { id: review.id, hidden: true, unchanged: false };
    });
  }

  /** Puts a review back. The reason is optional here: undoing a decision needs no justification, but it is logged. */
  async unhideReview(adminId: string, reviewId: string, reason?: string) {
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.visitReview.findUnique({ where: { id: reviewId }, select: { id: true, hiddenAt: true } });
      if (!review) throw new NotFoundException({ code: 'DOCTOR_REVIEW_NOT_FOUND', message: 'Review not found' });
      if (!review.hiddenAt) return { id: review.id, hidden: false, unchanged: true };
      await tx.visitReview.update({ where: { id: review.id }, data: { hiddenAt: null, hiddenById: null, hiddenReason: null } });
      await this.audit(tx, adminId, 'VISIT_REVIEW_UNHIDDEN', 'VisitReview', review.id, reason, {});
      return { id: review.id, hidden: false, unchanged: false };
    });
  }

  // ---------- Doctors ----------
  listDoctors() {
    return this.prisma.doctorProfile.findMany({
      orderBy: { fullName: 'asc' },
      take: 500,
      select: {
        id: true,
        fullName: true,
        professionalBio: true,
        credentialRef: true,
        verification: true,
        userId: true,
        photoUrl: true,
        incomeBasis: true,
        incomeSharePercent: true,
        publicProfileEnabled: true,
        user: { select: { id: true, email: true, displayName: true, status: true } },
        specialties: { select: { specialty: { select: { id: true, nameAr: true } } } },
        organizationLinks: {
          select: { isActive: true, branch: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } } },
        },
        _count: { select: { services: true } },
      },
    });
  }

  async createDoctor(adminId: string, dto: DoctorCreateDto) {
    return this.prisma.$transaction(async (tx) => {
      const doctor = await tx.doctorProfile.create({
        data: {
          fullName: cleanDoctorName(dto.fullName),
          professionalBio: dto.professionalBio,
          credentialRef: dto.credentialRef,
          photoUrl: dto.photoUrl?.trim() || null,
          verification: dto.verification ?? 'UNVERIFIED',
          ...(dto.defaultAppointmentMinutes ? { defaultAppointmentMinutes: dto.defaultAppointmentMinutes } : {}),
        },
      });
      if (dto.specialtyIds?.length)
        await tx.doctorSpecialty.createMany({ data: dto.specialtyIds.map((specialtyId) => ({ doctorId: doctor.id, specialtyId })) });
      if (dto.branchIds?.length)
        await tx.doctorOrganizationLink.createMany({ data: dto.branchIds.map((branchId) => ({ doctorId: doctor.id, branchId })) });
      // The doctor's own login: the profile gets a user account and a DOCTOR membership, so they sign in and edit their own data.
      let account: { userId: string; email: string; temporaryPassword?: string } | null = null;
      if (dto.email) {
        const email = dto.email.trim().toLowerCase();
        if (dto.organizationId) {
          const org = await tx.organization.findUnique({ where: { id: dto.organizationId }, select: { id: true } });
          if (!org) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_ORGANIZATION', message: 'Unknown organization' });
        }
        if (dto.branchId && !dto.organizationId)
          throw new BadRequestException({ code: 'ADMIN_A_BRANCH_NEEDS_ITS_ORGANIZATION', message: 'A branch needs its organization' });
        let user = await tx.user.findUnique({ where: { email }, select: { id: true, doctorProfile: { select: { id: true } } } });
        let temporaryPassword: string | undefined;
        if (!user) {
          if (dto.temporaryPassword) {
            const problem = passwordProblem(dto.temporaryPassword, { email }, (await this.rules.get()).passwordMinLength);
            if (problem) throw new BadRequestException(problem);
          }
          temporaryPassword = dto.temporaryPassword ?? process.env.STAFF_INITIAL_PASSWORD ?? newTemporaryPassword();
          user = await tx.user.create({
            data: {
              email,
              displayName: (dto.accountName ?? dto.fullName).trim(),
              passwordHash: await argon2.hash(temporaryPassword),
              status: UserStatus.ACTIVE,
              passwordChangeRequired: true,
            },
            select: { id: true, doctorProfile: { select: { id: true } } },
          });
        } else if (user.doctorProfile && user.doctorProfile.id !== doctor.id) {
          throw new BadRequestException({
            code: 'ADMIN_THIS_EMAIL_ALREADY_HAS_A_DOCTOR',
            message: 'This email already has a doctor profile',
          });
        }
        await tx.doctorProfile.update({ where: { id: doctor.id }, data: { userId: user.id } });
        if (dto.organizationId) {
          const already = await tx.organizationMembership.findFirst({
            where: { userId: user.id, organizationId: dto.organizationId, branchId: dto.branchId ?? null, role: MembershipRole.DOCTOR },
            select: { id: true },
          });
          if (!already) {
            // «حدود الباقة»: only a new membership meets the staff cap; an existing one is never touched.
            await this.limits.assertStaffAllowed(dto.organizationId, tx);
          }
          if (!already)
            await tx.organizationMembership.create({
              data: {
                userId: user.id,
                organizationId: dto.organizationId,
                branchId: dto.branchId ?? null,
                role: MembershipRole.DOCTOR,
                status: MembershipStatus.ACTIVE,
              },
            });
        }
        // A password the admin typed (or the platform default) is never echoed back.
        account = { userId: user.id, email, ...(dto.temporaryPassword || process.env.STAFF_INITIAL_PASSWORD ? {} : { temporaryPassword }) };
      }
      await this.audit(tx, adminId, 'DOCTOR_CREATED', 'DoctorProfile', doctor.id, undefined, {
        fullName: doctor.fullName,
        verification: doctor.verification,
        withLogin: !!account,
      });
      // Flat doctor fields plus the login that was created: callers read the doctor directly and the account separately.
      return { ...doctor, account };
    });
  }

  async updateDoctor(adminId: string, id: string, dto: DoctorUpdateDto) {
    const current = await this.prisma.doctorProfile.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_DOCTOR_NOT_FOUND', message: 'Doctor not found' });
    const data: Record<string, unknown> = {};
    if (dto.fullName !== undefined) data.fullName = cleanDoctorName(dto.fullName);
    if (dto.professionalBio !== undefined) data.professionalBio = dto.professionalBio;
    if (dto.credentialRef !== undefined) data.credentialRef = dto.credentialRef;
    if (dto.photoUrl !== undefined) data.photoUrl = dto.photoUrl.trim() || null;
    if (dto.incomeBasis !== undefined) data.incomeBasis = dto.incomeBasis;
    if (dto.incomeSharePercent !== undefined) data.incomeSharePercent = dto.incomeSharePercent;
    return this.prisma.$transaction(async (tx) => {
      if (Object.keys(data).length) await tx.doctorProfile.update({ where: { id }, data });
      if (dto.specialtyIds) {
        await tx.doctorSpecialty.deleteMany({ where: { doctorId: id } });
        if (dto.specialtyIds.length)
          await tx.doctorSpecialty.createMany({ data: dto.specialtyIds.map((specialtyId) => ({ doctorId: id, specialtyId })) });
      }
      if (!Object.keys(data).length && !dto.specialtyIds)
        throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
      await this.audit(tx, adminId, 'DOCTOR_UPDATED', 'DoctorProfile', id, undefined, {
        changes: { ...data, ...(dto.specialtyIds ? { specialtyIds: dto.specialtyIds } : {}) },
      });
      return { id, updated: true };
    });
  }

  /**
   * The one switch in «الظهور»: whether this doctor's page is open to patients. It writes the same field the public
   * profile editor writes, with the same rule — a doctor is not published before he is verified — so the two screens can
   * never disagree about what is live.
   */
  async setDoctorVisibility(adminId: string, id: string, published: boolean) {
    const record = await this.prisma.doctorProfile.findUnique({ where: { id }, select: { verification: true } });
    if (!record) throw new NotFoundException('الطبيب غير موجود.');
    if (published && record.verification !== 'VERIFIED') throw new BadRequestException('وثّق الطبيب قبل نشر صفحته للمرضى.');
    await this.prisma.$transaction(async (tx) => {
      await tx.doctorProfile.update({ where: { id }, data: { publicProfileEnabled: published } });
      await this.audit(tx, adminId, 'DOCTOR_UPDATED', 'DoctorProfile', id, undefined, { changes: { publicProfileEnabled: published } });
    });
    return { id, published };
  }

  async readDoctorPublicProfile(id: string) {
    const record = await this.prisma.doctorProfile.findUnique({
      where: { id },
      select: {
        verification: true,
        publicBio: true,
        publicProfileEnabled: true,
        yearsExperience: true,
        publicCredentials: true,
        publicSections: true,
        publicPhoto: { select: { updatedAt: true } },
        specialties: { select: { specialtyId: true } },
      },
    });
    if (!record) throw new NotFoundException('الطبيب غير موجود.');
    return {
      verification: record.verification,
      published: record.publicProfileEnabled,
      publicBio: record.publicBio ?? '',
      yearsExperience: record.yearsExperience,
      credentials: record.publicCredentials,
      sections: record.publicSections,
      specialtyIds: record.specialties.map((row) => row.specialtyId),
      photoVersion: record.publicPhoto?.updatedAt.getTime() ?? null,
    };
  }

  async updateDoctorPublicProfile(adminId: string, id: string, dto: DoctorPublicProfileDto) {
    let photo: ReturnType<typeof decodeImagePayload> | undefined;
    if (dto.photo) {
      try {
        photo = decodeImagePayload(dto.photo, { maxBytes: MAX_DOCTOR_PHOTO_BYTES });
      } catch {
        throw new BadRequestException('الصورة لازم تكون JPEG أو PNG أو WebP وبحجم أقل من ١٥٠ كيلوبايت بعد التصغير.');
      }
    }
    const specialtyIds = [...new Set(dto.specialtyIds)];
    await this.prisma.$transaction(async (tx) => {
      const record = await tx.doctorProfile.findUnique({ where: { id }, select: { verification: true } });
      if (!record) throw new NotFoundException('الطبيب غير موجود.');
      if (dto.published && record.verification !== 'VERIFIED') throw new BadRequestException('وثّق الطبيب قبل نشر صفحته للمرضى.');
      if (specialtyIds.length && (await tx.specialty.count({ where: { id: { in: specialtyIds } } })) !== specialtyIds.length) {
        throw new BadRequestException('أحد التخصصات غير موجود. افتح المحرر من جديد.');
      }
      await tx.doctorProfile.update({
        where: { id },
        data: {
          publicProfileEnabled: dto.published,
          publicBio: dto.publicBio || null,
          yearsExperience: dto.yearsExperience,
          publicCredentials: dto.credentials.map((x) => ({
            kind: x.kind,
            title: x.title,
            issuer: x.issuer,
            year: x.year,
            isVisible: x.isVisible,
          })),
          publicSections: dto.sections.map((x) => ({ heading: x.heading, body: x.body, isVisible: x.isVisible })),
          specialties: {
            deleteMany: { specialtyId: { notIn: specialtyIds } },
            createMany: {
              data: specialtyIds.map((specialtyId) => ({ specialtyId })),
              skipDuplicates: true,
            },
          },
        },
      });
      if (photo) {
        const data = { imageData: new Uint8Array(photo.buffer), mimeType: photo.mimeType };
        await tx.doctorProfilePhoto.upsert({ where: { doctorId: id }, create: { doctorId: id, ...data }, update: data });
      } else if (dto.photo === null) {
        await tx.doctorProfilePhoto.deleteMany({ where: { doctorId: id } });
      }
      await this.audit(tx, adminId, 'DOCTOR_PUBLIC_PROFILE_UPDATED', 'DoctorProfile', id, undefined, {
        published: dto.published,
        credentials: dto.credentials.length,
        sections: dto.sections.length,
        photo: photo ? 'replaced' : dto.photo === null ? 'removed' : 'unchanged',
      });
    });
    invalidatePublicCache();
    return this.readDoctorPublicProfile(id);
  }

  async readDoctorPortrait(id: string) {
    const photo = await this.prisma.doctorProfilePhoto.findUnique({ where: { doctorId: id }, select: { mimeType: true, imageData: true } });
    if (!photo) throw new NotFoundException('لا توجد صورة للطبيب.');
    return photo;
  }

  async linkDoctor(adminId: string, doctorId: string, branchId: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId }, select: { id: true } });
    if (!doctor) throw new NotFoundException({ code: 'ADMIN_DOCTOR_NOT_FOUND', message: 'Doctor not found' });
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branch) throw new BadRequestException({ code: 'ORG_UNKNOWN_BRANCH', message: 'Unknown branch' });
    return this.prisma.$transaction(async (tx) => {
      const link = await tx.doctorOrganizationLink.upsert({
        where: { doctorId_branchId: { doctorId, branchId } },
        create: { doctorId, branchId },
        update: { isActive: true },
      });
      await this.audit(tx, adminId, 'DOCTOR_LINKED', 'DoctorProfile', doctorId, undefined, { branchId });
      return link;
    });
  }

  async unlinkDoctor(adminId: string, doctorId: string, branchId: string, dto: ReasonDto) {
    const link = await this.prisma.doctorOrganizationLink.findUnique({
      where: { doctorId_branchId: { doctorId, branchId } },
      select: { id: true },
    });
    if (!link) throw new NotFoundException({ code: 'ADMIN_LINK_NOT_FOUND', message: 'Link not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.doctorOrganizationLink.delete({ where: { id: link.id } });
      await this.audit(tx, adminId, 'DOCTOR_UNLINKED', 'DoctorProfile', doctorId, dto.reason, { branchId });
      return { deleted: true };
    });
  }

  async deleteDoctor(adminId: string, id: string, dto: DeleteDto) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id }, select: { id: true, fullName: true } });
    if (!doctor) throw new NotFoundException({ code: 'ADMIN_DOCTOR_NOT_FOUND', message: 'Doctor not found' });
    // Both sides go through the same normalisation. The title is stripped from what the admin types, and rows that were
    // imported or seeded kept it, so comparing a cleaned name against a raw one refused every attempt to delete them:
    // the admin typed exactly what the screen showed and got "Confirmation name does not match". The stored name is
    // cleaned the same way, so the title being there or not no longer changes the answer.
    this.assertConfirm(cleanDoctorName(dto.confirmName), cleanDoctorName(doctor.fullName));
    const upcoming = await this.prisma.booking.count({
      where: {
        // A booking names its doctor twice: on the visit itself (booking.doctorId, set when the patient books and moved
        // by reception when the visit goes to someone else) and through the service it was booked on. Counting only the
        // service's doctor let a doctor with a live booking be deleted: the visit stayed CONFIRMED and lost its doctor
        // without a word to anyone. Both routes are counted here.
        AND: [
          { OR: [{ doctorId: id }, { branchService: { doctorId: id } }] },
          { status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] } },
          { OR: [{ confirmedStartAt: { gte: new Date() } }, { confirmedStartAt: null }] },
        ],
      },
    });
    if (upcoming > 0)
      throw new ConflictException(
        `Cannot delete: ${upcoming} upcoming bookings reference this doctor. Cancel them or mark the doctor rejected instead.`,
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.branchService.updateMany({ where: { doctorId: id }, data: { doctorId: null, isActive: false } });
      await tx.doctorProfile.delete({ where: { id } });
      await this.audit(tx, adminId, 'DOCTOR_DELETED', 'DoctorProfile', id, dto.reason, { fullName: doctor.fullName });
      return { deleted: true };
    });
  }

  // ---------- Specialties ----------
  /**
   * The whole list of sections, in the order the owner arranged it, with how many doctors carry each one. The panel
   * shows every row — hidden ones too — because hiding a section is a decision he must be able to see and undo.
   */
  listSpecialties() {
    return this.prisma.specialty.findMany({
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      take: 500,
      select: {
        id: true,
        key: true,
        nameAr: true,
        nameEn: true,
        aliases: true,
        kind: true,
        sortOrder: true,
        isActive: true,
        _count: { select: { doctors: true } },
      },
    });
  }

  async createSpecialty(adminId: string, dto: SpecialtyDto) {
    const nameAr = dto.nameAr.trim();
    // A key saved as a name reaches a patient as «تخصص am7b78d7aa», so it is refused here where it is typed.
    if (looksLikeCode(nameAr))
      throw new BadRequestException({ code: 'SPECIALTY_NAME_LOOKS_LIKE_CODE', message: 'A specialty name must be a name, not a code' });
    // The words are the section: a word another section already answers to would give a patient two sections for one
    // thing, one of them empty. The panel is told which section has the word so he can add it there instead.
    const aliases = (dto.aliases ?? [nameAr]).map((alias) => alias.trim()).filter(Boolean);
    await this.assertNoSpecialtyClaims([nameAr, ...aliases]);
    const key = dto.key?.trim() || `s-${randomUUID().slice(0, 8)}`;
    // A new section lands at the end of the list, so adding one never moves the sections a patient already knows.
    const last = await this.prisma.specialty.aggregate({ _max: { sortOrder: true } });
    return this.prisma.$transaction(async (tx) => {
      const specialty = await tx.specialty.create({
        data: {
          nameAr,
          key,
          nameEn: dto.nameEn ?? null,
          aliases,
          kind: dto.kind ?? 'SPECIALITY',
          sortOrder: dto.sortOrder ?? (last._max.sortOrder ?? 0) + 10,
          isActive: dto.isActive ?? true,
        },
      });
      await this.audit(tx, adminId, 'SPECIALTY_CREATED', 'Specialty', specialty.id, undefined, {
        nameAr: specialty.nameAr,
        key: specialty.key,
      });
      return specialty;
    });
  }

  /**
   * An edit keeps the key: it is the address a link uses, and renaming «علاج طبيعي وتغذية» to «علاج طبيعي» must not
   * break a link a patient saved. Everything else is his to change, including hiding the section from every surface.
   */
  async updateSpecialty(adminId: string, id: string, dto: SpecialtyDto) {
    const current = await this.prisma.specialty.findUnique({ where: { id }, select: { id: true, aliases: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_SPECIALTY_NOT_FOUND', message: 'Specialty not found' });
    if (looksLikeCode(dto.nameAr))
      throw new BadRequestException({ code: 'SPECIALTY_NAME_LOOKS_LIKE_CODE', message: 'A specialty name must be a name, not a code' });
    // The same check as adding one, against the words this section would carry after the edit, so a rename cannot
    // recreate the duplicate that adding one is refused for.
    const aliases = (dto.aliases ?? current.aliases).map((alias) => alias.trim()).filter(Boolean);
    await this.assertNoSpecialtyClaims([dto.nameAr.trim(), ...aliases], id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.specialty.update({
        where: { id },
        data: {
          nameAr: dto.nameAr.trim(),
          nameEn: dto.nameEn ?? null,
          ...(dto.aliases ? { aliases: dto.aliases.map((alias) => alias.trim()).filter(Boolean) } : {}),
          ...(dto.kind ? { kind: dto.kind } : {}),
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        },
      });
      await this.audit(tx, adminId, 'SPECIALTY_UPDATED', 'Specialty', id, undefined, {
        nameAr: updated.nameAr,
        isActive: updated.isActive,
      });
      return updated;
    });
  }

  /**
   * Refuses a section whose words another section already answers to, naming the one that has them.
   *
   * The site carried two sections for one thing: «أشعة» beside «الأشعة», the second empty and reading «مفيش دلوقتي».
   * Nothing in the panel stopped that, so the stop is here, where a section is written: the words are what a section is.
   */
  private async assertNoSpecialtyClaims(words: string[], exceptId?: string): Promise<void> {
    const rows = await this.prisma.specialty.findMany({ select: { id: true, nameAr: true, aliases: true }, take: 500 });
    const claimed = specialtyClaiming(rows, words, exceptId);
    if (claimed)
      throw new BadRequestException({
        code: 'SPECIALTY_ALREADY_EXISTS',
        message: `A section already answers to that word: ${claimed.nameAr}`,
        name: claimed.nameAr,
      });
  }

  /** The order he dragged the sections into, written in one step so no half-reordered list is ever visible. */
  async reorderSpecialties(adminId: string, dto: SpecialtyReorderDto) {
    const ids = [...new Set(dto.ids)];
    const found = await this.prisma.specialty.count({ where: { id: { in: ids } } });
    if (found !== ids.length)
      throw new NotFoundException({ code: 'ADMIN_ONE_OF_THESE_SECTIONS_NO_LONGER', message: 'One of these sections no longer exists' });
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.specialty.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } });
      }
      await this.audit(tx, adminId, 'SPECIALTY_REORDERED', 'Specialty', ids[0], undefined, { count: ids.length });
      return { reordered: ids.length };
    });
  }

  async deleteSpecialty(adminId: string, id: string, dto: DeleteDto) {
    const specialty = await this.prisma.specialty.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!specialty) throw new NotFoundException({ code: 'ADMIN_SPECIALTY_NOT_FOUND', message: 'Specialty not found' });
    this.assertConfirm(dto.confirmName, specialty.nameAr);
    return this.prisma.$transaction(async (tx) => {
      await tx.specialty.delete({ where: { id } });
      await this.audit(tx, adminId, 'SPECIALTY_DELETED', 'Specialty', id, dto.reason, { nameAr: specialty.nameAr });
      return { deleted: true };
    });
  }

  // ---------- Diagnosis tags ----------
  /**
   * Every «وسم تشخيص», in the owner's order, with how many visits carry it. Hidden tags are listed too: hiding one is a
   * decision he has to be able to see and undo, and the visits that already carry it keep counting.
   */
  listDiagnosisTags() {
    return this.prisma.diagnosisTag.findMany({
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      take: 500,
      select: { id: true, nameAr: true, sortOrder: true, isActive: true, _count: { select: { visitNotes: true } } },
    });
  }

  /** A new tag lands at the end of the list, so adding one never moves the ones a doctor already knows. */
  async createDiagnosisTag(adminId: string, dto: DiagnosisTagDto) {
    const nameAr = dto.nameAr.trim();
    const clash = await this.prisma.diagnosisTag.findFirst({ where: { nameAr }, select: { id: true } });
    if (clash) throw new ConflictException('الوسم ده موجود بالفعل');
    const last = await this.prisma.diagnosisTag.aggregate({ _max: { sortOrder: true } });
    return this.prisma.$transaction(async (tx) => {
      const tag = await tx.diagnosisTag.create({
        data: {
          nameAr,
          sortOrder: dto.sortOrder ?? (last._max.sortOrder ?? 0) + 10,
          isActive: dto.isActive ?? true,
        },
        select: { id: true, nameAr: true, sortOrder: true, isActive: true },
      });
      await this.audit(tx, adminId, 'DIAGNOSIS_TAG_CREATED', 'DiagnosisTag', tag.id, undefined, { nameAr: tag.nameAr });
      return tag;
    });
  }

  /** A rename or a hide. The tag keeps its id, so the visits already carrying it follow the new name. */
  async updateDiagnosisTag(adminId: string, id: string, dto: DiagnosisTagDto) {
    const current = await this.prisma.diagnosisTag.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_DIAGNOSIS_TAG_NOT_FOUND', message: 'Diagnosis tag not found' });
    const nameAr = dto.nameAr.trim();
    const clash = await this.prisma.diagnosisTag.findFirst({ where: { nameAr, id: { not: id } }, select: { id: true } });
    if (clash) throw new ConflictException('فيه وسم تاني بنفس الاسم');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.diagnosisTag.update({
        where: { id },
        data: {
          nameAr,
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        },
        select: { id: true, nameAr: true, sortOrder: true, isActive: true },
      });
      await this.audit(tx, adminId, 'DIAGNOSIS_TAG_UPDATED', 'DiagnosisTag', id, undefined, {
        from: current.nameAr,
        to: updated.nameAr,
        isActive: updated.isActive,
      });
      return updated;
    });
  }

  /** The order he dragged the tags into, written in one step so the doctor never sees a half-reordered list. */
  async reorderDiagnosisTags(adminId: string, dto: DiagnosisTagReorderDto) {
    const ids = [...new Set(dto.ids)];
    const found = await this.prisma.diagnosisTag.count({ where: { id: { in: ids } } });
    if (found !== ids.length)
      throw new NotFoundException({ code: 'ADMIN_ONE_OF_THESE_TAGS_NO_LONGER', message: 'One of these tags no longer exists' });
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.diagnosisTag.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } });
      }
      await this.audit(tx, adminId, 'DIAGNOSIS_TAG_REORDERED', 'DiagnosisTag', ids[0], undefined, { count: ids.length });
      return { reordered: ids.length };
    });
  }

  /**
   * Removing a tag for good. The visits that carried it keep their notes and lose the label (the database sets the
   * reference to null, it never deletes a note), so the answer says how many visits were detached and the audit row
   * records it: nothing about a patient disappears quietly.
   */
  async deleteDiagnosisTag(adminId: string, id: string, dto: DeleteDto) {
    const tag = await this.prisma.diagnosisTag.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!tag) throw new NotFoundException({ code: 'ADMIN_DIAGNOSIS_TAG_NOT_FOUND', message: 'Diagnosis tag not found' });
    this.assertConfirm(dto.confirmName, tag.nameAr);
    const used = await this.prisma.visitNote.count({ where: { diagnosisTagId: id } });
    return this.prisma.$transaction(async (tx) => {
      await tx.diagnosisTag.delete({ where: { id } });
      await this.audit(tx, adminId, 'DIAGNOSIS_TAG_DELETED', 'DiagnosisTag', id, dto.reason, {
        nameAr: tag.nameAr,
        detachedVisits: used,
      });
      return { deleted: true, detachedVisits: used };
    });
  }

  // ---------- Directory claims ----------
  /**
   * Owners asking for their place's page, newest first. Each row carries the organisation and account the claim
   * created, so the admin can approve it in the existing organisation review (which is what links the place).
   */
  async listDirectoryClaims(status?: string) {
    const wanted = status === 'PENDING' || status === 'APPROVED' || status === 'REJECTED' ? status : undefined;
    const [rows, grouped] = await Promise.all([
      this.prisma.directoryClaim.findMany({
        where: wanted ? { status: wanted } : {},
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          status: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          submittedPlacePhone: true,
          specialtyAr: true,
          message: true,
          createdAt: true,
          decidedAt: true,
          listing: { select: { id: true, nameAr: true, kind: true, villageNameAr: true, phone: true, organizationId: true } },
          organization: { select: { id: true, name: true, verificationStatus: true } },
          user: { select: { id: true, displayName: true, email: true, phone: true } },
        },
      }),
      this.prisma.directoryClaim.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return { items: rows, counts: Object.fromEntries(grouped.map((row) => [row.status, row._count._all])) };
  }

  // ---------- Directory listings ----------
  /**
   * A directory write, with the public reads behind it forgotten. Wrapped in one place so a write added later cannot
   * quietly skip it: the next request for the directory, a village page or the sitemap sees the change, rather than a
   * copy that stands until the cache's own 30 seconds run out.
   */
  private async directoryWrite<T>(work: Promise<T>): Promise<T> {
    const value = await work;
    invalidatePublicCache();
    return value;
  }

  async createDirectoryListing(adminId: string, dto: ListingCreateDto) {
    if (looksLikeCode(dto.specialtyAr))
      throw new BadRequestException({ code: 'SPECIALTY_NAME_LOOKS_LIKE_CODE', message: 'A specialty name must be a name, not a code' });
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        const listing = await tx.directoryListing.create({
          data: {
            key: `manual-${randomBytes(6).toString('hex')}`,
            kind: dto.kind.toUpperCase(),
            nameAr: dto.nameAr.trim(),
            specialtyAr: dto.specialtyAr.trim(),
            villageNameAr: dto.villageNameAr.trim(),
            addressText: dto.addressText,
            latitude: dto.latitude,
            longitude: dto.longitude,
            phone: dto.phone,
            notes: dto.notes,
            sources: dto.sources as object[],
          },
        });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_CREATED', 'DirectoryListing', listing.id, undefined, {
          nameAr: listing.nameAr,
          kind: listing.kind,
        });
        return listing;
      }),
    );
  }

  /** Listings with the organisation they are linked to, so the admin can see and correct a wrong match. */
  async listDirectoryListings() {
    const rows = await this.prisma.directoryListing.findMany({
      orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }],
      take: 500,
      select: {
        id: true,
        kind: true,
        nameAr: true,
        specialtyAr: true,
        villageNameAr: true,
        addressText: true,
        phone: true,
        notes: true,
        sources: true,
        verificationStatus: true,
        isPublished: true,
        isFeatured: true,
        organizationId: true,
        organization: { select: { id: true, name: true } },
        // The branch the place is, so the panel shows which address a facility with several branches answers with.
        branchId: true,
        branch: { select: { id: true, name: true } },
        hoursNote: true,
        hoursCheckedAt: true,
        hours: { select: { weekday: true, isClosed: true, opensAt: true, closesAt: true, endsNextDay: true } },
      },
    });
    return {
      items: rows.map(({ hours, hoursNote, hoursCheckedAt, ...row }) => ({
        ...row,
        hours: toPublicHours(hours, hoursNote, hoursCheckedAt),
      })),
      // How much of the directory is a facility that takes bookings and how much is still a page of information: the
      // number that says whether the expansion is moving. Counted over the whole table rather than over the rows the
      // panel happens to be showing, and administrator-only: the public answer carries no operational counts.
      counts: await this.listingLinkCounts(),
    };
  }

  /** The directory by whether it can be booked: linked to a facility, or still a page of information. */
  private async listingLinkCounts() {
    const [total, linked] = await Promise.all([
      this.prisma.directoryListing.count(),
      this.prisma.directoryListing.count({ where: { organizationId: { not: null } } }),
    ]);
    return { total, linked, unlinked: total - linked };
  }

  /** Links a place to the organisation that owns it. Never automatic: an admin decides, and the reason is audited. */
  async linkDirectoryListing(adminId: string, id: string, organizationId: string, reason: string, branchId?: string) {
    const [listing, org] = await Promise.all([
      this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, nameAr: true, organizationId: true, branchId: true } }),
      this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } }),
    ]);
    if (!listing) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    // Which branch this place is. Named by the admin when the organisation runs several; when it runs exactly one, that
    // branch is the place and nobody has to choose. Several with none named leaves it empty rather than guessing: the
    // page then answers with every branch, which is what it did before the column existed.
    const branch = await this.branchOfLink(organizationId, branchId);
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        await tx.directoryListing.update({ where: { id }, data: { organizationId, branchId: branch?.id ?? null } });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_LINKED', 'DirectoryListing', id, reason, {
          listing: listing.nameAr,
          organization: org.name,
          branch: branch?.name ?? null,
          previousOrganizationId: listing.organizationId,
          previousBranchId: listing.branchId,
        });
        return { id, organizationId, branchId: branch?.id ?? null, organization: org.name };
      }),
    );
  }

  /**
   * The branch a link points at: the one the admin named, or the organisation's only active branch.
   *
   * A branch that belongs to another organisation is refused rather than quietly ignored: the two rows would otherwise
   * say the place is somewhere it is not.
   */
  private async branchOfLink(organizationId: string, branchId?: string) {
    if (branchId) {
      const named = await this.prisma.branch.findFirst({
        where: { id: branchId, organizationId },
        select: { id: true, name: true },
      });
      if (!named) throw new NotFoundException({ code: 'ADMIN_BRANCH_NOT_IN_ORGANIZATION', message: 'That branch is not this facility' });
      return named;
    }
    const active = await this.prisma.branch.findMany({
      where: { organizationId, isActive: true },
      take: 2,
      select: { id: true, name: true },
    });
    return active.length === 1 ? active[0] : null;
  }

  async unlinkDirectoryListing(adminId: string, id: string, reason: string) {
    const listing = await this.prisma.directoryListing.findUnique({
      where: { id },
      select: { id: true, nameAr: true, organizationId: true, branchId: true },
    });
    if (!listing) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    if (!listing.organizationId) return { id, organizationId: null, branchId: null };
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        // Both halves of the link go together: a place left pointing at a branch of an organisation it no longer
        // belongs to would answer with that branch's services and times.
        await tx.directoryListing.update({ where: { id }, data: { organizationId: null, branchId: null } });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_UNLINKED', 'DirectoryListing', id, reason, {
          listing: listing.nameAr,
          previousOrganizationId: listing.organizationId,
          previousBranchId: listing.branchId,
        });
        return { id, organizationId: null, branchId: null };
      }),
    );
  }

  /**
   * «حوّل المكان لمنشأة»: one directory place becomes an organisation, a branch and one default service, and the place
   * is linked to them. Idempotent and audited, and it writes nothing for a place that is already a facility.
   *
   * What it is not: a migration. The place keeps its own name, address, phone and pin and stays the source of them; this
   * only builds the facility its page needs. Nothing is sent to anybody: no owner account is created, and the service it
   * adds is CONTACT_ONLY, which the booking service refuses outright.
   */
  async convertDirectoryListing(adminId: string, id: string, dto: ListingConvertOneDto) {
    const outcome = await this.directoryWrite(
      this.prisma.$transaction((tx) =>
        convertListingToFacility(
          tx,
          id,
          (t, action, entityType, entityId, reason, metadata) => this.audit(t, adminId, action, entityType, entityId, reason, metadata),
          { villageId: dto.villageId, reason: dto.reason },
        ),
      ),
    );
    if (outcome.status === 'NOT_FOUND') throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    if (outcome.status === 'NEEDS_VILLAGE')
      throw new BadRequestException({
        code: 'ADMIN_LISTING_VILLAGE_MISSING',
        message: `The village «${outcome.villageNameAr}» has no row yet`,
        messageAr: `القرية «${outcome.villageNameAr}» مش موجودة في جدول القرى. ضيفها الأول وبعدين حوّل المكان.`,
      });
    return outcome;
  }

  /**
   * The same conversion for a batch: one transaction per place, so a single failure does not take the batch with it and
   * every place that did convert stays converted. With `dryRun` it answers place by place and writes nothing at all.
   */
  async convertDirectoryListings(adminId: string, dto: ListingConversionDto) {
    const villages = await this.prisma.village.findMany({ select: { id: true, nameAr: true } });
    const where = dto.ids?.length ? { id: { in: dto.ids } } : { organizationId: null };
    // A dry run with no limit covers every place that is not a facility yet: that is the number the owner approves.
    // A real run without a limit takes the next 20, so one request can never rewrite the whole directory by accident.
    const take = dto.ids?.length ? undefined : (dto.limit ?? (dto.dryRun ? undefined : 20));
    const rows = (await this.prisma.directoryListing.findMany({
      where,
      select: LISTING_SELECT,
      orderBy: [{ villageNameAr: 'asc' }, { nameAr: 'asc' }],
      ...(take ? { take } : {}),
    })) as ListingRow[];

    if (dto.dryRun) {
      const preview = rows.map((row) => previewConversion(row, villages));
      const ready = preview.filter((r) => r.status === 'READY');
      const needsVillage = preview.filter((r) => r.status === 'NEEDS_VILLAGE');
      const villagesNeeded = [...new Set(needsVillage.map((r) => r.villageNameAr))]
        .map((villageNameAr) => ({ villageNameAr, places: needsVillage.filter((r) => r.villageNameAr === villageNameAr).length }))
        .sort((a, b) => b.places - a.places);
      return {
        dryRun: true,
        considered: rows.length,
        ready: ready.length,
        already: preview.filter((r) => r.status === 'ALREADY').length,
        needsVillage: needsVillage.length,
        villagesNeeded,
        addressFromVillage: ready.filter((r) => r.addressFromVillage).length,
        organizations: ready.length,
        branches: ready.length,
        services: ready.length,
        rows: preview.slice(0, 60),
      };
    }

    const done: ConversionOutcome[] = [];
    const failed: Array<{ listingId: string; listingName: string; error: string }> = [];
    for (const row of rows) {
      try {
        done.push(
          await this.prisma.$transaction((tx) =>
            convertListingToFacility(
              tx,
              row.id,
              (t, action, entityType, entityId, reason, metadata) => this.audit(t, adminId, action, entityType, entityId, reason, metadata),
              { villageId: dto.villageId, reason: dto.reason, villages },
            ),
          ),
        );
      } catch (error) {
        failed.push({ listingId: row.id, listingName: row.nameAr, error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (done.length) invalidatePublicCache();
    const made = done.filter((r) => r.status === 'CONVERTED').length;
    return {
      dryRun: false,
      considered: rows.length,
      converted: made,
      already: done.filter((r) => r.status === 'ALREADY').length,
      needsVillage: done.flatMap((r) => (r.status === 'NEEDS_VILLAGE' ? [r.villageNameAr] : [])),
      failed,
      organizations: made,
      branches: made,
      services: made,
      rows: done.slice(0, 60),
    };
  }

  async updateDirectoryListing(adminId: string, id: string, dto: ListingUpdateDto) {
    const current = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    const { reason, sources, ...rest } = dto;
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) if (value !== undefined) data[key] = typeof value === 'string' ? value.trim() : value;
    if (typeof data.kind === 'string') data.kind = data.kind.toUpperCase();
    if (sources) data.sources = sources;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.directoryListing.update({ where: { id }, data });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_UPDATED', 'DirectoryListing', id, reason, { changes: Object.keys(data) });
        return updated;
      }),
    );
  }

  /**
   * The switch next to a place's name: whether it appears on the public pages at all. Hiding keeps every field and
   * only takes the place out of the directory (and its page), so the owner can put it back with one click.
   */
  async setDirectoryListingVisibility(adminId: string, id: string, active: boolean, reason?: string) {
    const current = await this.prisma.directoryListing.findUnique({
      where: { id },
      select: { id: true, nameAr: true, isPublished: true, verificationStatus: true },
    });
    if (!current) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    // A switch already in that state is not a change: nothing is written and nothing is audited.
    if (current.isPublished === active) return { id, isPublished: active, verificationStatus: current.verificationStatus };
    // A rejected, suspended or still-in-review place is held back by its review state, not by the switch. Putting it
    // back online is a decision to show it, so the review state goes back to «لسه مش متأكد» in the same step and the
    // audit log records the state it came from.
    const heldBack =
      current.verificationStatus !== VerificationStatus.VERIFIED && current.verificationStatus !== VerificationStatus.UNVERIFIED;
    const restored = active && heldBack;
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.directoryListing.update({
          where: { id },
          data: {
            isPublished: active,
            ...(restored ? { verificationStatus: VerificationStatus.UNVERIFIED, verifiedAt: null, verifiedBy: null } : {}),
          },
        });
        await this.audit(
          tx,
          adminId,
          active ? 'DIRECTORY_LISTING_ACTIVATED' : 'DIRECTORY_LISTING_DEACTIVATED',
          'DirectoryListing',
          id,
          reason?.trim() || (active ? 'إظهار المكان على الموقع من لوحة التحكم' : 'إخفاء المكان من الموقع من لوحة التحكم'),
          {
            listing: current.nameAr,
            previousPublished: current.isPublished,
            newPublished: active,
            verificationStatus: current.verificationStatus,
            ...(restored ? { restoredFrom: current.verificationStatus } : {}),
          },
        );
        return updated;
      }),
    );
  }

  /**
   * Replaces the whole week of a place's opening hours. Nothing is invented here: a day the admin left empty stays
   * unknown, a closed day carries no time, and the audit log records who changed what.
   */
  async setDirectoryListingHours(adminId: string, id: string, dto: ListingHoursDto) {
    const listing = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!listing) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    const { note, rows } = normalizeHoursInput(dto);
    // The admin has just read or entered these hours, so the page can show how fresh they are.
    const checkedAt = rows.length ? new Date() : null;
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        await tx.directoryListingHours.deleteMany({ where: { listingId: id } });
        if (rows.length) await tx.directoryListingHours.createMany({ data: rows.map((row) => ({ ...row, listingId: id })) });
        await tx.directoryListing.update({ where: { id }, data: { hoursNote: note, hoursCheckedAt: checkedAt } });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_HOURS_UPDATED', 'DirectoryListing', id, dto.reason, {
          listing: listing.nameAr,
          storedRows: rows.length,
          note,
        });
        return { id, hours: toPublicHours(rows, note, checkedAt) };
      }),
    );
  }

  async deleteDirectoryListing(adminId: string, id: string, dto: DeleteDto) {
    const listing = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!listing) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    this.assertConfirm(dto.confirmName, listing.nameAr);
    return this.directoryWrite(
      this.prisma.$transaction(async (tx) => {
        await tx.directoryListing.delete({ where: { id } });
        await this.audit(tx, adminId, 'DIRECTORY_LISTING_DELETED', 'DirectoryListing', id, dto.reason, { nameAr: listing.nameAr });
        return { deleted: true };
      }),
    );
  }

  // ---------- Places (governorates / districts / villages) ----------
  listPlaces() {
    return this.prisma.governorate.findMany({
      orderBy: { nameAr: 'asc' },
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        districts: {
          orderBy: { nameAr: 'asc' },
          select: {
            id: true,
            nameAr: true,
            villages: { orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true, _count: { select: { branches: true } } } },
          },
        },
      },
    });
  }

  async createDistrict(adminId: string, dto: DistrictDto) {
    if (!isReadablePlaceName(dto.nameAr)) throw new BadRequestException(PLACE_NAME_ERROR);
    const gov = await this.prisma.governorate.findUnique({ where: { id: dto.governorateId }, select: { id: true } });
    if (!gov) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_GOVERNORATE', message: 'Unknown governorate' });
    return this.prisma.$transaction(async (tx) => {
      const district = await tx.district.create({ data: { governorateId: dto.governorateId, nameAr: dto.nameAr.trim() } });
      await this.audit(tx, adminId, 'DISTRICT_CREATED', 'District', district.id, undefined, {
        nameAr: district.nameAr,
        governorateId: dto.governorateId,
      });
      return district;
    });
  }

  async updateDistrict(adminId: string, id: string, dto: DistrictUpdateDto) {
    if (!isReadablePlaceName(dto.nameAr)) throw new BadRequestException(PLACE_NAME_ERROR);
    const current = await this.prisma.district.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_DISTRICT_NOT_FOUND', message: 'District not found' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.district.update({ where: { id }, data: { nameAr: dto.nameAr.trim() } });
      await this.audit(tx, adminId, 'DISTRICT_UPDATED', 'District', id, undefined, { nameAr: updated.nameAr });
      return updated;
    });
  }

  async deleteGovernorate(adminId: string, id: string, dto: DeleteDto) {
    const governorate = await this.prisma.governorate.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!governorate) throw new NotFoundException({ code: 'ADMIN_GOVERNORATE_NOT_FOUND', message: 'Governorate not found' });
    this.assertConfirm(dto.confirmName, governorate.nameAr);
    const districts = await this.prisma.district.count({ where: { governorateId: id } });
    if (districts > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_GOVERNORATE_WITH_DISTRICTS',
        message: `Cannot delete: ${districts} districts belong to this governorate. Delete them first.`,
        districts: districts,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.governorate.delete({ where: { id } });
      await this.audit(tx, adminId, 'GOVERNORATE_DELETED', 'Governorate', id, dto.reason, { nameAr: governorate.nameAr });
      return { deleted: true };
    });
  }

  async deleteDistrict(adminId: string, id: string, dto: DeleteDto) {
    const district = await this.prisma.district.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!district) throw new NotFoundException({ code: 'ADMIN_DISTRICT_NOT_FOUND', message: 'District not found' });
    this.assertConfirm(dto.confirmName, district.nameAr);
    const villages = await this.prisma.village.count({ where: { districtId: id } });
    if (villages > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_DISTRICT_WITH_VILLAGES',
        message: `Cannot delete: ${villages} villages belong to this district.`,
        villages: villages,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.district.delete({ where: { id } });
      await this.audit(tx, adminId, 'DISTRICT_DELETED', 'District', id, dto.reason, { nameAr: district.nameAr });
      return { deleted: true };
    });
  }

  async createVillage(adminId: string, dto: VillageDto) {
    if (!isReadablePlaceName(dto.nameAr)) throw new BadRequestException(PLACE_NAME_ERROR);
    const district = await this.prisma.district.findUnique({ where: { id: dto.districtId }, select: { id: true } });
    if (!district) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_DISTRICT', message: 'Unknown district' });
    return this.prisma.$transaction(async (tx) => {
      const village = await tx.village.create({ data: { districtId: dto.districtId, nameAr: dto.nameAr.trim() } });
      await this.audit(tx, adminId, 'VILLAGE_CREATED', 'Village', village.id, undefined, {
        nameAr: village.nameAr,
        districtId: dto.districtId,
      });
      return village;
    });
  }

  async updateVillage(adminId: string, id: string, dto: VillageUpdateDto) {
    if (dto.nameAr !== undefined && !isReadablePlaceName(dto.nameAr)) throw new BadRequestException(PLACE_NAME_ERROR);
    const current = await this.prisma.village.findUnique({ where: { id }, select: { id: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_VILLAGE_NOT_FOUND', message: 'Village not found' });
    if (dto.districtId) {
      const district = await this.prisma.district.findUnique({ where: { id: dto.districtId }, select: { id: true } });
      if (!district) throw new BadRequestException({ code: 'ADMIN_UNKNOWN_DISTRICT', message: 'Unknown district' });
    }
    const data: Record<string, unknown> = {};
    if (dto.nameAr !== undefined) data.nameAr = dto.nameAr.trim();
    if (dto.districtId !== undefined) data.districtId = dto.districtId;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.village.update({ where: { id }, data });
      await this.audit(tx, adminId, 'VILLAGE_UPDATED', 'Village', id, undefined, { changes: data });
      return updated;
    });
  }

  async deleteVillage(adminId: string, id: string, dto: DeleteDto) {
    const village = await this.prisma.village.findUnique({ where: { id }, select: { id: true, nameAr: true } });
    if (!village) throw new NotFoundException({ code: 'ADMIN_VILLAGE_NOT_FOUND', message: 'Village not found' });
    this.assertConfirm(dto.confirmName, village.nameAr);
    const branches = await this.prisma.branch.count({ where: { villageId: id } });
    if (branches > 0)
      throw new ConflictException({
        code: 'ADMIN_CANNOT_DELETE_VILLAGE_WITH_BRANCHES',
        message: `Cannot delete: ${branches} branches are located in this village.`,
        branches: branches,
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.village.delete({ where: { id } });
      await this.audit(tx, adminId, 'VILLAGE_DELETED', 'Village', id, dto.reason, { nameAr: village.nameAr });
      return { deleted: true };
    });
  }

  // ---------- Users ----------
  listUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: {
        id: true,
        email: true,
        phone: true,
        displayName: true,
        status: true,
        createdAt: true,
        memberships: { select: { id: true, role: true, status: true, organization: { select: { id: true, name: true } } } },
        doctorProfile: { select: { id: true, fullName: true } },
        patientProfile: { select: { id: true } },
      },
    });
  }

  // ---------- Patient accounts ----------
  /**
   * «حساب المريض» in the panel: who opened an account, on which number (masked to its last three digits like every
   * other list here), whether a clinic confirmed it and which one, and how many visits the number holds. It reads no
   * visit and no note: the owner manages the account, not the medical content behind it.
   */
  async listPatientAccounts(query?: string) {
    const q = (query ?? '').trim();
    const rows = await this.prisma.patientAccount.findMany({
      where: q ? { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {},
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: {
        id: true,
        fullName: true,
        phone: true,
        verifiedAt: true,
        verifiedBranchId: true,
        createdAt: true,
        user: { select: { id: true, status: true } },
      },
    });
    if (!rows.length) return { count: 0, accounts: [] };
    const branchIds = [...new Set(rows.map((r) => r.verifiedBranchId).filter((id): id is string => !!id))];
    const branches = branchIds.length
      ? await this.prisma.branch.findMany({
          where: { id: { in: branchIds } },
          select: { id: true, name: true, organization: { select: { name: true } } },
        })
      : [];
    const branchById = new Map(branches.map((b) => [b.id, b]));
    const counts = await this.prisma.booking.groupBy({
      by: ['patientPhoneSnapshot'],
      where: { patientPhoneSnapshot: { in: rows.map((r) => r.phone) } },
      _count: { _all: true },
    });
    const visitsByPhone = new Map(counts.map((c) => [c.patientPhoneSnapshot, c._count._all]));
    return {
      count: rows.length,
      accounts: rows.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        phoneTail: r.phone.slice(-3),
        phoneMasked: `${'•'.repeat(Math.max(0, r.phone.length - 3))}${r.phone.slice(-3)}`,
        verified: !!r.verifiedAt,
        verifiedAt: r.verifiedAt,
        verifiedBy: r.verifiedAt ? (r.verifiedBranchId ? (branchById.get(r.verifiedBranchId)?.name ?? null) : 'لوحة الإدارة') : null,
        verifiedFacility: r.verifiedBranchId ? (branchById.get(r.verifiedBranchId)?.organization.name ?? null) : null,
        visits: visitsByPhone.get(r.phone) ?? 0,
        accountStatus: r.user.status,
        userId: r.user.id,
        createdAt: r.createdAt,
      })),
    };
  }

  /** The owner confirms a number himself, for a patient he knows. Audited with the source, so it reads as his act. */
  async verifyPatientAccountAsAdmin(adminId: string, id: string) {
    const account = await this.prisma.patientAccount.findUnique({ where: { id }, select: { id: true, verifiedAt: true } });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    if (account.verifiedAt) return { verified: true, alreadyVerified: true };
    return this.prisma.$transaction(async (tx) => {
      await tx.patientAccount.update({
        where: { id },
        data: { verifiedAt: new Date(), verifiedByUserId: adminId, verifiedBranchId: null },
      });
      await this.audit(tx, adminId, 'PATIENT_ACCOUNT_VERIFIED', 'PatientAccount', id, undefined, { source: 'ADMIN' });
      return { verified: true, alreadyVerified: false };
    });
  }

  /**
   * «نسيت كلمة المرور» from the panel: a temporary password the patient must change on their next sign-in. The panel is
   * the way back in when no clinic is at hand; the clinic's own screen does the same thing with a served visit as proof.
   */
  async resetPatientAccountPassword(adminId: string, id: string, reason: string) {
    const account = await this.prisma.patientAccount.findUnique({
      where: { id },
      select: { id: true, userId: true, fullName: true, phone: true },
    });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    const password = generateStrongPassword();
    const passwordHash = await argon2.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: account.userId }, data: { passwordHash, passwordChangeRequired: true } });
      // The panel's reset has no clinic behind it, so it names none: the account runs on a temporary password whose
      // issuer is the platform, and its record stays closed until the patient chooses a password of their own. Nothing
      // to widen to, so nothing to leak.
      await tx.patientAccount.update({
        where: { id: account.id },
        data: {
          tempPasswordIssuedAt: new Date(),
          tempPasswordIssuedByUserId: null,
          tempPasswordIssuedBranchId: null,
          tempPasswordIssuedOrganizationId: null,
        },
      });
      const now = new Date();
      await tx.authSession.updateMany({ where: { userId: account.userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({ where: { userId: account.userId, revokedAt: null }, data: { revokedAt: now } });
      await this.audit(tx, adminId, 'PATIENT_ACCOUNT_PASSWORD_RESET', 'PatientAccount', id, reason, {
        source: 'ADMIN',
        phoneTail: account.phone.slice(-3),
      });
    });
    return { name: account.fullName, password, passwordChangeRequired: true };
  }

  /** Taking a confirmation back, whoever gave it: the panel is the last resort when a desk confirms the wrong person. */
  async unverifyPatientAccountAsAdmin(adminId: string, id: string, reason: string) {
    const account = await this.prisma.patientAccount.findUnique({ where: { id }, select: { id: true, verifiedAt: true } });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    if (!account.verifiedAt) return { verified: false, alreadyUnverified: true };
    return this.prisma.$transaction(async (tx) => {
      await tx.patientAccount.update({ where: { id }, data: { verifiedAt: null, verifiedByUserId: null, verifiedBranchId: null } });
      await this.audit(tx, adminId, 'PATIENT_ACCOUNT_UNVERIFIED', 'PatientAccount', id, reason);
      return { verified: false, alreadyUnverified: false };
    });
  }

  /**
   * Deleting an account removes the person's way in and nothing else: the visits stay with the clinics that recorded
   * them, exactly as deleting a staff account leaves a clinic's bookings alone.
   */
  async deletePatientAccount(adminId: string, id: string, reason: string) {
    const account = await this.prisma.patientAccount.findUnique({
      where: { id },
      select: { id: true, userId: true, fullName: true, phone: true },
    });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    return this.prisma.$transaction(async (tx) => {
      await tx.authSession.deleteMany({ where: { userId: account.userId } });
      await tx.refreshToken.deleteMany({ where: { userId: account.userId } });
      await tx.patientAccount.delete({ where: { id } });
      await tx.user.delete({ where: { id: account.userId } });
      await this.audit(tx, adminId, 'PATIENT_ACCOUNT_DELETED', 'PatientAccount', id, reason, { phoneTail: account.phone.slice(-3) });
      return { deleted: true };
    });
  }

  async setUserStatus(adminId: string, id: string, dto: UserStatusDto) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!user) throw new NotFoundException({ code: 'ADMIN_USER_NOT_FOUND', message: 'User not found' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data: { status: dto.status as UserStatus } });
      if (dto.status === 'SUSPENDED') {
        const now = new Date();
        await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      }
      await this.audit(tx, adminId, `USER_${dto.status}`, 'User', id, dto.reason, { previousStatus: user.status });
      return updated;
    });
  }

  /**
   * The platform admin sets the password on a clinic or staff account: typed by them, or generated by the server.
   * A typed one is held to the platform rule and refused with the rule stated; a generated one is strong, comes back
   * exactly once in this response for the admin to hand over, and is never stored or returned in plain text again.
   * Either way every open session of that account ends, so the old password cannot keep one alive, and the audit row
   * records the admin, the account and the time, never the password.
   */
  async setUserPassword(adminId: string, id: string, dto: UserPasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true, phone: true, displayName: true } });
    if (!user) throw new NotFoundException({ code: 'ADMIN_USER_NOT_FOUND', message: 'User not found' });
    const typed = dto.mode === 'generate' ? undefined : dto.temporaryPassword;
    const minLength = (await this.rules.get()).passwordMinLength;
    if (dto.mode === 'typed' && !typed) throw new BadRequestException(passwordRuleText(minLength));
    if (typed !== undefined) {
      const problem = passwordProblem(typed, user, minLength);
      if (problem) throw new BadRequestException(problem);
    }
    const generated = typed === undefined;
    const password = typed ?? generateStrongPassword();
    const passwordHash = await argon2.hash(password);
    return this.prisma.$transaction(async (tx) => {
      // Setting a password hands the account a working login, so it is active afterwards; the suspension control is
      // separate and stays the admin's decision.
      await tx.user.update({ where: { id }, data: { passwordHash, passwordChangeRequired: true, status: UserStatus.ACTIVE } });
      const now = new Date();
      await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      await this.audit(tx, adminId, 'USER_PASSWORD_SET', 'User', id, dto.reason, {
        account: user.email ?? user.phone ?? user.displayName,
        source: generated ? 'GENERATED' : 'TYPED',
        sessionsRevoked: true,
      });
      return { reset: true, generated, passwordChangeRequired: true, ...(generated ? { password } : {}) };
    });
  }

  async deleteUser(adminId: string, id: string, dto: DeleteDto) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        displayName: true,
        email: true,
        phone: true,
        memberships: { where: { status: { not: MembershipStatus.REVOKED } }, select: { id: true } },
        patientProfile: { select: { id: true } },
        doctorProfile: { select: { id: true } },
      },
    });
    if (!user) throw new NotFoundException({ code: 'ADMIN_USER_NOT_FOUND', message: 'User not found' });
    const identity = user.email ?? user.phone ?? user.displayName;
    this.assertConfirmAny(dto.confirmName, [user.email, user.phone, user.displayName]);
    if (user.memberships.length) throw new ConflictException('مقدرناش نحذف الحساب: لسه عضو في منشأة. افصل العضوية الأول وبعدين احذفه.');
    if (user.patientProfile) throw new ConflictException('مقدرناش نحذف الحساب: عنده ملف مريض وتاريخ حجوزات. أوقفه بدل ما تحذفه.');
    if (user.doctorProfile) throw new ConflictException('مقدرناش نحذف الحساب: عنده ملف طبيب. احذف ملف الطبيب الأول.');
    return this.prisma.$transaction(async (tx) => {
      await tx.user.delete({ where: { id } });
      await this.audit(tx, adminId, 'USER_DELETED', 'User', id, dto.reason, { identity });
      return { deleted: true };
    });
  }

  // ---------- Organization members ----------
  async listMembers(organizationId: string) {
    const rows = await this.prisma.organizationMembership.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        status: true,
        createdAt: true,
        revokedAt: true,
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, displayName: true, email: true, phone: true, status: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      role: r.role,
      status: r.status,
      createdAt: r.createdAt,
      revokedAt: r.revokedAt,
      branchId: r.branch?.id ?? null,
      branchName: r.branch?.name ?? null,
      userId: r.user.id,
      displayName: r.user.displayName,
      email: r.user.email,
      phone: r.user.phone,
      userStatus: r.user.status,
    }));
  }

  async addMember(adminId: string, organizationId: string, dto: MemberAddDto) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, type: true } });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    // «فني معمل» exists only where there is a result to hand over. The panel offers the role in the same list as the
    // others, so the refusal is here rather than in a screen that could be bypassed.
    refuseForeignLabRole(dto.role, org.type);
    const email = dto.email.trim().toLowerCase();
    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { id: dto.branchId, organizationId }, select: { id: true } });
      if (!branch) throw new BadRequestException({ code: 'ORG_UNKNOWN_BRANCH', message: 'Unknown branch' });
    }
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!existing && !dto.displayName)
      throw new BadRequestException({ code: 'ADMIN_A_NEW_ACCOUNT_NEEDS_A_DISPLAY', message: 'A new account needs a display name' });
    const temporaryPassword = existing
      ? undefined
      : (dto.temporaryPassword ?? process.env.STAFF_INITIAL_PASSWORD ?? newTemporaryPassword());
    return this.prisma.$transaction(async (tx) => {
      const user =
        existing ??
        (await tx.user.create({
          data: {
            email,
            displayName: dto.displayName!.trim(),
            passwordHash: await argon2.hash(temporaryPassword!),
            status: UserStatus.ACTIVE,
            passwordChangeRequired: true,
          },
        }));
      const current = await tx.organizationMembership.findFirst({
        where: { userId: user.id, organizationId, role: dto.role as MembershipRole, branchId: dto.branchId ?? null },
        select: { id: true, status: true },
      });
      if (current && current.status !== MembershipStatus.REVOKED)
        throw new ConflictException({ code: 'ADMIN_ALREADY_A_MEMBER_WITH_THIS_ROLE', message: 'Already a member with this role' });
      const data = { status: MembershipStatus.ACTIVE, revokedAt: null };
      // «حدود الباقة»: a new membership meets the cap; bringing back someone this clinic already had does not.
      if (!current) await this.limits.assertStaffAllowed(organizationId, tx);
      const membership = current
        ? await tx.organizationMembership.update({ where: { id: current.id }, data })
        : await tx.organizationMembership.create({
            data: { ...data, userId: user.id, organizationId, role: dto.role as MembershipRole, branchId: dto.branchId ?? null },
          });
      await this.audit(tx, adminId, current ? 'MEMBER_REACTIVATED' : 'MEMBER_ADDED', 'OrganizationMembership', membership.id, dto.reason, {
        organizationId,
        role: dto.role,
        newAccount: !existing,
      });
      return {
        id: membership.id,
        userId: user.id,
        role: membership.role,
        status: membership.status,
        createdAccount: !existing,
        // A caller-supplied or platform-default password is never echoed back.
        ...(temporaryPassword && !dto.temporaryPassword && !process.env.STAFF_INITIAL_PASSWORD ? { temporaryPassword } : {}),
      };
    });
  }

  async setMemberStatus(adminId: string, organizationId: string, membershipId: string, dto: MemberStatusDto) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { id: membershipId, organizationId },
      select: { id: true, role: true, status: true, userId: true },
    });
    if (!membership) throw new NotFoundException({ code: 'ORG_MEMBER_NOT_FOUND', message: 'Member not found in this clinic' });
    if (membership.role === MembershipRole.OWNER && dto.status === 'REVOKED') {
      const owners = await this.prisma.organizationMembership.count({
        where: { organizationId, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
      });
      if (owners <= 1) throw new BadRequestException({ code: 'ORG_NEEDS_OWNER', message: 'The clinic needs at least one active owner' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organizationMembership.update({
        where: { id: membership.id },
        data: {
          status: dto.status === 'ACTIVE' ? MembershipStatus.ACTIVE : MembershipStatus.REVOKED,
          revokedAt: dto.status === 'REVOKED' ? new Date() : null,
        },
      });
      if (dto.status === 'REVOKED') {
        const now = new Date();
        await tx.authSession.updateMany({ where: { userId: membership.userId, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { userId: membership.userId, revokedAt: null }, data: { revokedAt: now } });
      }
      await this.audit(
        tx,
        adminId,
        dto.status === 'REVOKED' ? 'MEMBER_ACCESS_REVOKED' : 'MEMBER_ACCESS_RESTORED',
        'OrganizationMembership',
        membership.id,
        dto.reason,
        { organizationId, role: membership.role },
      );
      return updated;
    });
  }

  // ---------- Payments overview ----------
  async listPayments(status?: string, organizationId?: string, days?: number) {
    const d = Math.min(Math.max(Math.floor(days ?? 30) || 30, 1), 365);
    const since = new Date(Date.now() - d * 86400_000);
    const rows = await this.prisma.payment.findMany({
      where: {
        createdAt: { gte: since },
        ...(status && ['PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUND_DUE', 'REFUNDED'].includes(status)
          ? { status: status as PaymentStatus }
          : {}),
        ...(organizationId ? { booking: { branchService: { branch: { organizationId } } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        provider: true,
        providerRef: true,
        destination: true,
        status: true,
        amountCents: true,
        currency: true,
        paidAt: true,
        createdAt: true,
        booking: {
          select: {
            publicReference: true,
            status: true,
            branchService: {
              select: {
                medicalService: { select: { nameAr: true } },
                branch: { select: { name: true, organization: { select: { id: true, name: true } } } },
              },
            },
          },
        },
      },
    });
    return {
      days: d,
      payments: rows.map((p) => ({
        id: p.id,
        provider: p.provider,
        providerRef: p.providerRef,
        destination: p.destination,
        status: p.status,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
        amountCents: p.amountCents,
        currency: p.currency,
        bookingReference: p.booking.publicReference,
        bookingStatus: p.booking.status,
        serviceName: p.booking.branchService.medicalService.nameAr,
        branchName: p.booking.branchService.branch.name,
        organizationId: p.booking.branchService.branch.organization.id,
        organizationName: p.booking.branchService.branch.organization.name,
      })),
    };
  }

  // ---------- Admin's own password ----------
  async updateUser(adminId: string, id: string, dto: UserUpdateDto) {
    const current = await this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_USER_NOT_FOUND', message: 'User not found' });
    const data: Record<string, unknown> = {};
    if (dto.displayName !== undefined) data.displayName = dto.displayName.trim();
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
    // An emptied phone is a decision, not a missing value: the number goes away instead of the row keeping one nobody
    // can remove. The sign-in screen accepts an email or a phone, so a number that is the only way in is refused:
    // clearing it would lock the person out of their own account.
    if (dto.phone !== undefined) {
      const phone = dto.phone?.trim() || null;
      if (!phone && !current.email)
        throw new BadRequestException({ code: 'ADMIN_USER_NEEDS_A_LOGIN', message: 'User has no other way to sign in' });
      data.phone = phone;
    }
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    if (typeof data.email === 'string') {
      const clash = await this.prisma.user.findFirst({ where: { email: data.email, id: { not: id } }, select: { id: true } });
      if (clash)
        throw new ConflictException({ code: 'ADMIN_EMAIL_ALREADY_USED_BY_ANOTHER_USER', message: 'Email already used by another user' });
    }
    if (typeof data.phone === 'string') {
      const clash = await this.prisma.user.findFirst({ where: { phone: data.phone, id: { not: id } }, select: { id: true } });
      if (clash)
        throw new ConflictException({ code: 'ADMIN_PHONE_ALREADY_USED_BY_ANOTHER_USER', message: 'Phone already used by another user' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data,
        select: { id: true, displayName: true, email: true, phone: true, status: true },
      });
      await this.audit(tx, adminId, 'USER_UPDATED', 'User', id, dto.reason, { changes: Object.keys(data) });
      return updated;
    });
  }

  async updateAdminProfile(adminId: string, dto: AdminProfileDto) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId } });
    if (!admin || admin.status !== 'ACTIVE')
      throw new UnauthorizedException({ code: 'ADMIN_ADMINISTRATOR_NOT_FOUND', message: 'Administrator not found' });
    if (!(await argon2.verify(admin.passwordHash, dto.currentPassword).catch(() => false)))
      throw new UnauthorizedException({ code: 'ADMIN_CURRENT_PASSWORD_IS_INCORRECT', message: 'Current password is incorrect' });
    const data: Record<string, unknown> = {};
    if (dto.displayName !== undefined) data.displayName = dto.displayName.trim();
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    if (typeof data.email === 'string' && data.email !== admin.email) {
      const clash = await this.prisma.platformAdmin.findUnique({ where: { email: data.email }, select: { id: true } });
      if (clash)
        throw new ConflictException({
          code: 'ADMIN_EMAIL_ALREADY_USED_BY_ANOTHER_ADMINISTRATOR',
          message: 'Email already used by another administrator',
        });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.platformAdmin.update({ where: { id: adminId }, data, select: { id: true, email: true, displayName: true } });
      await this.audit(tx, adminId, 'ADMIN_PROFILE_UPDATED', 'PlatformAdmin', adminId, undefined, { changes: Object.keys(data) });
      return updated;
    });
  }

  async changeAdminPassword(adminId: string, currentToken: string | undefined, dto: AdminPasswordDto) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId } });
    if (!admin || admin.status !== 'ACTIVE')
      throw new UnauthorizedException({ code: 'ADMIN_ADMINISTRATOR_NOT_FOUND', message: 'Administrator not found' });
    if (!(await argon2.verify(admin.passwordHash, dto.currentPassword).catch(() => false)))
      throw new UnauthorizedException({ code: 'ADMIN_CURRENT_PASSWORD_IS_INCORRECT', message: 'Current password is incorrect' });
    const passwordHash = await argon2.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.platformAdmin.update({ where: { id: adminId }, data: { passwordHash } });
      if (currentToken)
        await tx.platformAdminSession.updateMany({
          where: { adminId, revokedAt: null, tokenHash: { not: digest(currentToken) } },
          data: { revokedAt: new Date() },
        });
      await this.audit(tx, adminId, 'ADMIN_PASSWORD_CHANGED', 'PlatformAdmin', adminId);
    });
    return { changed: true };
  }
}
