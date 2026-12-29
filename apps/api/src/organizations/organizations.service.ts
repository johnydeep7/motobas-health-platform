import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { resolveWhatsappNumber, whatsappNumberProblem } from '@motobas/contracts';
import { AuditActorType, MembershipRole, MembershipStatus, Prisma, UserStatus } from '../generated/prisma/client';
import { refuseForeignLabRole } from '../common/membership-roles';
import { CreateMemberDto } from './dto/create-member.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicLimitsService } from '../common/clinic-limits.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { CreateBranchServiceDto, UpdateBranchServiceDto } from './dto/create-branch-service.dto';
import { BranchHourInput, UpdateBranchProfileDto } from './dto/update-branch-profile.dto';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: ClinicLimitsService,
    private readonly rules: PlatformRulesService,
  ) {}

  async createOrganization(userId: string, dto: CreateOrganizationDto) {
    // Same policy as every other door that creates a facility, read from «قواعد المنصة» rather than written here: the
    // owner decides in «المنشآت والفروع» whether a new facility books directly or takes requests, and a rule nobody
    // saved still means direct booking, so a service added without a mode takes an appointment on a published time.
    const bookingAcceptance = await this.rules.newFacilityBookingAcceptance();
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: dto.name.trim(), type: dto.type, bookingAcceptance } });
      // A brand-new organisation has no stage yet, so the cap passes; the check is here so the owner membership is
      // created through the same rule as every other membership.
      await this.limits.assertStaffAllowed(organization.id, tx);
      await tx.organizationMembership.create({
        data: {
          userId,
          organizationId: organization.id,
          role: MembershipRole.OWNER,
          status: MembershipStatus.ACTIVE,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'ORGANIZATION_CREATED',
          entityType: 'Organization',
          entityId: organization.id,
        },
      });
      return { ...organization, membershipRole: MembershipRole.OWNER };
    });
  }

  /**
   * Clinic manager edits price, visit length and booking mode of one of the branch's services. Activation stays with the
   * platform admin.
   *
   * A price the clinic types is a price the clinic confirmed: the facility is the one that knows what it charges, so
   * saving it stamps `priceVerifiedAt` and the patient pages may print it. That flag is the single gate every price
   * passes (`common/patient-price.ts`), and for a long time nothing in the app ever set it, so every price a clinic
   * entered stayed «مش مؤكد» for patients forever and online payment could never be switched on. The platform admin
   * keeps the final say: it can un-confirm or re-confirm any price from «المنشآت والفروع».
   */
  async updateBranchService(userId: string, organizationId: string, branchId: string, serviceId: string, dto: UpdateBranchServiceDto) {
    const svc = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId, branch: { organizationId } },
      select: { id: true },
    });
    if (!svc) throw new NotFoundException({ code: 'ORG_SERVICE_NOT_IN_BRANCH', message: 'Service not found in this branch' });
    await this.prisma.$transaction(async (tx) => {
      await tx.branchService.update({
        where: { id: serviceId },
        data: {
          bookingMode: dto.bookingMode,
          durationMinutes: dto.durationMinutes,
          price: dto.price === undefined ? undefined : new Prisma.Decimal(dto.price),
          ...(dto.price === undefined ? {} : { priceVerifiedAt: new Date() }),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'BRANCH_SERVICE_UPDATED',
          entityType: 'BranchService',
          entityId: serviceId,
          metadata: { fields: Object.keys(dto) },
        },
      });
    });
    return { id: serviceId, updated: true };
  }

  /** Services of one branch for the clinic manager's schedule screen. */
  async listBranchServices(organizationId: string, branchId: string) {
    const rows = await this.prisma.branchService.findMany({
      where: { branchId, branch: { organizationId } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        isActive: true,
        price: true,
        bookingMode: true,
        durationMinutes: true,
        medicalService: { select: { nameAr: true } },
        doctor: { select: { fullName: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.medicalService.nameAr,
      doctor: r.doctor?.fullName ?? null,
      bookingMode: r.bookingMode,
      durationMinutes: r.durationMinutes,
      isActive: r.isActive,
      price: r.price === null ? null : Number(r.price),
    }));
  }

  /**
   * The doctors who work in one branch. A doctor is here because the clinic linked him to this branch, whether or not he
   * has a login yet, so reception can hand him a visit the moment he is added.
   */
  async listBranchDoctors(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    const rows = await this.prisma.doctorProfile.findMany({
      where: { organizationLinks: { some: { branchId, isActive: true } } },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        photoUrl: true,
        verification: true,
        specialties: { select: { specialty: { select: { nameAr: true } } } },
        user: { select: { id: true, status: true } },
      },
    });
    return rows.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      photoUrl: d.photoUrl,
      verification: d.verification,
      specialties: d.specialties.map((s) => s.specialty.nameAr),
      hasAccount: !!d.user,
      accountStatus: d.user?.status ?? null,
    }));
  }

  /** One branch of this clinic, or a 404: the staff screens for the page, the catalogue and the photos all start here. */
  async assertBranch(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true, name: true } });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    return branch;
  }

  /**
   * «واتساب المكان»: the branch's own number and switch, read for its own screen.
   *
   * The resolved number is answered too, so the screen can say «الزرار هيظهر على الرقم ده» before anyone saves — the
   * same resolution the public pages use, which is what keeps the panel and the page from disagreeing.
   */
  async getBranchWhatsapp(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: { id: true, name: true, phone: true, whatsappNumber: true, whatsappEnabled: true },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    return {
      branchId: branch.id,
      branchName: branch.name,
      phone: branch.phone,
      whatsappNumber: branch.whatsappNumber,
      whatsappEnabled: branch.whatsappEnabled,
      resolved: resolveWhatsappNumber({ whatsappNumber: branch.whatsappNumber, whatsappEnabled: branch.whatsappEnabled }),
    };
  }

  /**
   * The clinic writes its WhatsApp number and switch. An empty number means «no WhatsApp button», not «use the phone on
   * the record»: a landline is a valid phone and an impossible chat, and a button that cannot work is worse than none.
   */
  async updateBranchWhatsapp(
    userId: string,
    organizationId: string,
    branchId: string,
    dto: { whatsappNumber?: string | null; whatsappEnabled?: boolean },
  ) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: { id: true, phone: true, whatsappNumber: true, whatsappEnabled: true },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    const data: Prisma.BranchUpdateInput = {};
    if (dto.whatsappNumber !== undefined) {
      const cleaned = dto.whatsappNumber === null ? '' : dto.whatsappNumber.trim();
      // A landline is a real phone number and an impossible WhatsApp chat. Saving it would draw a button that cannot
      // work, so it is refused here with the words the clinic can act on.
      const problem = cleaned ? whatsappNumberProblem(cleaned) : null;
      if (problem) throw new BadRequestException({ code: 'BRANCH_WHATSAPP_INVALID', message: problem });
      data.whatsappNumber = cleaned === '' ? null : cleaned;
    }
    if (dto.whatsappEnabled !== undefined) data.whatsappEnabled = dto.whatsappEnabled;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    await this.prisma.$transaction(async (tx) => {
      await tx.branch.update({ where: { id: branchId }, data });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'BRANCH_WHATSAPP_UPDATED',
          entityType: 'Branch',
          entityId: branchId,
          metadata: {
            organizationId,
            whatsappNumber: data.whatsappNumber ?? null,
            whatsappEnabled: data.whatsappEnabled ?? branch.whatsappEnabled,
          },
        },
      });
    });
    return this.getBranchWhatsapp(organizationId, branchId);
  }

  /** What the clinic has chosen to publish about one branch: intro, logo, photo links, opening hours and the map point. */
  async getBranchProfile(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: {
        id: true,
        name: true,
        addressLine: true,
        phone: true,
        whatsappNumber: true,
        whatsappEnabled: true,
        directions: true,
        latitude: true,
        longitude: true,
        photoUrls: true,
        hours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }], select: { weekday: true, opensAt: true, closesAt: true } },
        organization: { select: { id: true, name: true, description: true, logoUrl: true } },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    return {
      organization: branch.organization,
      branch: {
        id: branch.id,
        name: branch.name,
        addressLine: branch.addressLine,
        phone: branch.phone,
        whatsappNumber: branch.whatsappNumber,
        whatsappEnabled: branch.whatsappEnabled,
        directions: branch.directions,
        latitude: branch.latitude === null ? null : Number(branch.latitude),
        longitude: branch.longitude === null ? null : Number(branch.longitude),
        photoUrls: branch.photoUrls,
        hours: branch.hours,
      },
    };
  }

  /**
   * The clinic edits its public page. Text sent as an empty string clears the field. Coordinates must be sent as a pair.
   * The platform admin still owns verification and activation; this only changes what the page says.
   */
  async updateBranchProfile(userId: string, organizationId: string, branchId: string, dto: UpdateBranchProfileDto) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: { id: true, latitude: true, longitude: true },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });

    const hours = dto.hours === undefined ? undefined : this.normalizeHours(dto.hours);
    const nextLat = dto.latitude === undefined ? (branch.latitude === null ? null : Number(branch.latitude)) : dto.latitude;
    const nextLng = dto.longitude === undefined ? (branch.longitude === null ? null : Number(branch.longitude)) : dto.longitude;
    if ((nextLat === null) !== (nextLng === null)) {
      throw new BadRequestException({ code: 'ORG_LOCATION_PAIR', message: 'Send latitude and longitude together, or clear both.' });
    }

    const orgData: Prisma.OrganizationUpdateInput = {};
    if (dto.organizationDescription !== undefined) orgData.description = this.cleanText(dto.organizationDescription, 1200);
    if (dto.logoUrl !== undefined) orgData.logoUrl = this.cleanText(dto.logoUrl, 500);
    const branchData: Prisma.BranchUpdateInput = {};
    if (dto.addressLine !== undefined) {
      const address = (dto.addressLine ?? '').trim();
      if (address.length < 2)
        throw new BadRequestException({ code: 'ORG_ADDRESS_TOO_SHORT', message: 'addressLine must be at least 2 characters' });
      branchData.addressLine = address;
    }
    // A phone number is optional; an empty string means "remove it", which the page then leaves out.
    if (dto.phone !== undefined) branchData.phone = dto.phone === null ? null : dto.phone.trim() === '' ? null : dto.phone.trim();
    // «واتساب»: the number the branch answers on, and whether it shows the buttons. An empty value puts the branch back
    // on its own published phone instead of leaving a dead number behind.
    if (dto.whatsappNumber !== undefined)
      branchData.whatsappNumber = dto.whatsappNumber === null ? null : dto.whatsappNumber.trim() === '' ? null : dto.whatsappNumber.trim();
    if (dto.whatsappEnabled !== undefined) branchData.whatsappEnabled = dto.whatsappEnabled;
    if (dto.directions !== undefined) branchData.directions = this.cleanText(dto.directions, 500);
    if (dto.photoUrls !== undefined) branchData.photoUrls = dto.photoUrls.map((u) => u.trim()).filter(Boolean);
    if (dto.latitude !== undefined) branchData.latitude = nextLat === null ? null : new Prisma.Decimal(nextLat.toFixed(6));
    if (dto.longitude !== undefined) branchData.longitude = nextLng === null ? null : new Prisma.Decimal(nextLng.toFixed(6));

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(orgData).length) {
        await tx.organization.update({ where: { id: organizationId }, data: orgData });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorType: AuditActorType.USER,
            action: 'ORGANIZATION_PROFILE_UPDATED',
            entityType: 'Organization',
            entityId: organizationId,
            metadata: { fields: Object.keys(orgData) },
          },
        });
      }
      if (Object.keys(branchData).length) {
        await tx.branch.update({ where: { id: branchId }, data: branchData });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorType: AuditActorType.USER,
            action: 'BRANCH_PROFILE_UPDATED',
            entityType: 'Branch',
            entityId: branchId,
            metadata: { fields: Object.keys(branchData) },
          },
        });
      }
      if (hours !== undefined) {
        await tx.branchHours.deleteMany({ where: { branchId } });
        if (hours.length) await tx.branchHours.createMany({ data: hours.map((h) => ({ branchId, ...h })) });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorType: AuditActorType.USER,
            action: 'BRANCH_HOURS_UPDATED',
            entityType: 'Branch',
            entityId: branchId,
            metadata: { blocks: hours.length },
          },
        });
      }
    });
    return this.getBranchProfile(organizationId, branchId);
  }

  /** Rejects a closing time that is not after its opening time, and duplicate blocks, before anything is stored. */
  private normalizeHours(rows: BranchHourInput[]) {
    const seen = new Set<string>();
    return rows.map((r) => {
      if (r.closesAt <= r.opensAt)
        throw new BadRequestException({
          code: 'ORG_HOURS_CLOSE_AFTER_OPEN',
          message: `Opening hours ${r.opensAt}-${r.closesAt} must close after they open.`,
          opensAt: r.opensAt,
          closesAt: r.closesAt,
        });
      const key = `${r.weekday}-${r.opensAt}`;
      if (seen.has(key))
        throw new BadRequestException({ code: 'ORG_HOURS_DUPLICATE', message: 'The same opening time was sent twice for one day.' });
      seen.add(key);
      return { weekday: r.weekday, opensAt: r.opensAt, closesAt: r.closesAt };
    });
  }

  private cleanText(value: string | null, max: number): string | null {
    const text = (value ?? '').trim();
    return text ? text.slice(0, max) : null;
  }

  async getOrganization(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        type: true,
        verificationStatus: true,
        verifiedAt: true,
        createdAt: true,
        branches: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            addressLine: true,
            phone: true,
            isActive: true,
            village: {
              select: {
                id: true,
                nameAr: true,
                district: { select: { id: true, nameAr: true, governorate: { select: { id: true, nameAr: true } } } },
              },
            },
          },
        },
        memberships: {
          where: { status: MembershipStatus.ACTIVE },
          select: { id: true, userId: true, branchId: true, role: true, status: true },
        },
      },
    });
    if (!organization) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return organization;
  }

  /**
   * The clinic's branches, for any active member of it.
   *
   * The full organization read is for owners and managers. A receptionist or a doctor who was added for the whole
   * clinic still has to know which branch they are working on, so this read is open to every active member: it
   * carries only what a staff screen needs to pick a branch, and a member tied to one branch sees just that one.
   */
  async listBranchesForMember(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { userId, organizationId, status: MembershipStatus.ACTIVE },
      select: { branchId: true, role: true },
    });
    if (!membership) throw new ForbiddenException({ code: 'ORG_NOT_MEMBER', message: 'Not a member of this organization' });
    const branches = await this.prisma.branch.findMany({
      where: { organizationId, ...(membership.branchId ? { id: membership.branchId } : {}) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, addressLine: true, phone: true, isActive: true, village: { select: { nameAr: true } } },
    });
    return {
      organizationId,
      role: membership.role,
      /** True when the membership covers the whole clinic, so the caller knows it may offer every branch. */
      clinicWide: membership.branchId === null,
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        addressLine: b.addressLine,
        phone: b.phone,
        isActive: b.isActive,
        villageNameAr: b.village.nameAr,
      })),
    };
  }

  async createBranch(userId: string, organizationId: string, dto: CreateBranchDto) {
    const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
    if (!village) throw new BadRequestException({ code: 'ORG_UNKNOWN_VILLAGE', message: 'Unknown village' });
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
      if (!organization) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
      // «حدود الباقة»: a clinic on the free stage gets one branch; a clinic already above the cap keeps what it has.
      await this.limits.assertBranchAllowed(organizationId, tx);
      const branch = await tx.branch.create({
        data: {
          organizationId,
          villageId: dto.villageId,
          name: dto.name.trim(),
          addressLine: dto.addressLine.trim(),
          directions: dto.directions?.trim(),
          phone: dto.phone,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'BRANCH_CREATED',
          entityType: 'Branch',
          entityId: branch.id,
        },
      });
      return branch;
    });
  }

  async createDoctor(userId: string, organizationId: string, branchId: string, dto: CreateDoctorDto) {
    const actorMembership = await this.prisma.organizationMembership.findFirst({
      where: {
        userId,
        organizationId,
        status: MembershipStatus.ACTIVE,
        role: { in: [MembershipRole.OWNER, MembershipRole.MANAGER] },
        OR: [{ branchId: null }, { branchId }],
      },
      select: { id: true },
    });
    if (!actorMembership) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    const specialtyIds = [...new Set(dto.specialtyIds ?? [])];
    if (specialtyIds.length) {
      const count = await this.prisma.specialty.count({ where: { id: { in: specialtyIds } } });
      if (count !== specialtyIds.length)
        throw new BadRequestException({ code: 'ORG_SPECIALTIES_MISSING', message: 'One or more specialties do not exist' });
    }
    return this.prisma.$transaction(async (tx) => {
      const doctor = await tx.doctorProfile.create({
        data: {
          fullName: dto.fullName.trim(),
          professionalBio: dto.professionalBio?.trim(),
          specialties: specialtyIds.length
            ? {
                create: specialtyIds.map((specialtyId) => ({ specialty: { connect: { id: specialtyId } } })),
              }
            : undefined,
          organizationLinks: { create: { branch: { connect: { id: branchId } } } },
        },
        include: { specialties: { include: { specialty: { select: { id: true, nameAr: true } } } } },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'DOCTOR_PROFILE_CREATED',
          entityType: 'DoctorProfile',
          entityId: doctor.id,
        },
      });
      return doctor;
    });
  }

  async createBranchService(userId: string, organizationId: string, branchId: string, dto: CreateBranchServiceDto) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: { id: true, organization: { select: { bookingAcceptance: true } } },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    let medicalServiceId = dto.medicalServiceId;
    if (!medicalServiceId) {
      const name = dto.serviceName?.trim().replace(/\s+/g, ' ');
      if (!name) throw new BadRequestException({ code: 'ORG_CHOOSE_SERVICE', message: 'Choose a service or type its name' });
      const found = await this.prisma.medicalService.findFirst({ where: { nameAr: name, isActive: true }, select: { id: true } });
      medicalServiceId =
        found?.id ??
        (await this.prisma.medicalService.create({ data: { nameAr: name, category: 'CONSULTATION' }, select: { id: true } })).id;
    }
    const service = await this.prisma.medicalService.findUnique({ where: { id: medicalServiceId }, select: { id: true, isActive: true } });
    if (!service || !service.isActive)
      throw new BadRequestException({ code: 'ORG_SERVICE_UNAVAILABLE', message: 'Medical service is unavailable' });
    if (dto.doctorId) {
      const link = await this.prisma.doctorOrganizationLink.findFirst({
        where: { doctorId: dto.doctorId, branchId, isActive: true },
        select: { id: true },
      });
      if (!link) throw new BadRequestException({ code: 'ORG_DOCTOR_NOT_IN_BRANCH', message: 'Doctor is not linked to this branch' });
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const offering = await tx.branchService.create({
        data: {
          branchId,
          medicalServiceId,
          doctorId: dto.doctorId,
          // No mode sent means the facility's own policy, the same rule the admin panel applies when it adds a service:
          // «تلقائي» confirms instantly, and anything else (including a facility that never stated one) waits for the clinic.
          bookingMode: dto.bookingMode ?? (branch.organization.bookingAcceptance === 'AUTO' ? 'DIRECT' : 'REQUEST'),
          durationMinutes: dto.durationMinutes,
          bufferMinutes: dto.bufferMinutes ?? 0,
          capacity: dto.capacity ?? 1,
          homeCollectionAvailable: dto.homeCollectionAvailable ?? false,
          preparationInstructions: dto.preparationInstructions?.trim(),
          price: dto.price === undefined ? undefined : new Prisma.Decimal(dto.price),
          // The clinic stated this price itself, so it is confirmed from the moment it exists (see updateBranchService).
          priceVerifiedAt: dto.price === undefined ? undefined : new Date(),
          isActive: false,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'BRANCH_SERVICE_CREATED_INACTIVE',
          entityType: 'BranchService',
          entityId: offering.id,
          metadata: { activationRequiresVerification: true },
        },
      });
      return offering;
    });
    return created;
  }

  /** The sections a doctor can be given: the same taxonomy the directory uses, read-only. */
  listSpecialties() {
    return this.prisma.specialty.findMany({
      where: { isActive: true },
      orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { nameAr: 'asc' }],
      take: 300,
      select: { id: true, nameAr: true, kind: true },
    });
  }

  /** Everyone with access to this clinic, revoked people included, so an owner can see the history. */
  async listMembers(organizationId: string) {
    const rows = await this.prisma.organizationMembership.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        role: true,
        status: true,
        createdAt: true,
        revokedAt: true,
        branchId: true,
        branch: { select: { name: true } },
        user: { select: { id: true, displayName: true, email: true, phone: true, status: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      role: r.role,
      status: r.status,
      createdAt: r.createdAt,
      revokedAt: r.revokedAt,
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      userId: r.user.id,
      displayName: r.user.displayName,
      email: r.user.email,
      phone: r.user.phone,
      userStatus: r.user.status,
    }));
  }

  /**
   * Adds one person to the clinic by email. An existing account is linked as it is; an email with no
   * account needs a name and a temporary password that the owner hands over in person.
   */
  async addMember(actorUserId: string, actorRole: MembershipRole, organizationId: string, dto: CreateMemberDto) {
    // «فني معمل» exists only where there is a result to hand over, and this is the screen a lab's owner adds people from.
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { type: true } });
    if (!organization) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    refuseForeignLabRole(dto.role, organization.type);
    const email = dto.email.trim().toLowerCase();
    // The DTO already refuses OWNER, so ownership never moves through this screen.
    if (dto.role === 'MANAGER' && actorRole !== MembershipRole.OWNER)
      throw new ForbiddenException({ code: 'ORG_ONLY_OWNER_ADDS_MANAGER', message: 'Only the owner can add a manager' });
    // A receptionist works at one branch: the day view, the bookings list and the door queue are all per branch, so a
    // reception account with no branch signs in to «الحساب مش مربوط بأي مكان». A doctor or a manager can work across
    // the clinic's branches, so the branch stays optional for them.
    if (dto.role === 'RECEPTION' && !dto.branchId) {
      throw new BadRequestException('اختار الفرع اللي الاستقبال بيشتغل فيه. من غير فرع، الحساب مش هيشوف حجوزات ولا طابور.');
    }
    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { id: dto.branchId, organizationId }, select: { id: true } });
      if (!branch) throw new BadRequestException({ code: 'ORG_UNKNOWN_BRANCH', message: 'Unknown branch' });
    }
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true, status: true } });
    if (!existing && (!dto.displayName || !dto.temporaryPassword))
      throw new BadRequestException({ code: 'ORG_NEW_ACCOUNT_FIELDS', message: 'A new account needs a name and a temporary password' });
    const passwordHash = existing ? null : await argon2.hash(dto.temporaryPassword!);
    return this.prisma.$transaction(async (tx) => {
      const user =
        existing ??
        (await tx.user.create({
          data: {
            email,
            displayName: dto.displayName!.trim(),
            passwordHash: passwordHash!,
            status: UserStatus.ACTIVE,
          },
          select: { id: true, displayName: true, status: true },
        }));
      const current = await tx.organizationMembership.findFirst({
        where: { userId: user.id, organizationId },
        select: { id: true, status: true },
      });
      if (current && current.status !== MembershipStatus.REVOKED)
        throw new ConflictException({ code: 'ORG_ALREADY_MEMBER', message: 'Already a member of this clinic' });
      const data = { role: dto.role as MembershipRole, branchId: dto.branchId ?? null, status: MembershipStatus.ACTIVE, revokedAt: null };
      // «حدود الباقة»: only a NEW membership meets the cap. Bringing back someone this clinic already had is churn inside
      // its own count, so a grandfathered clinic keeps the right to do it.
      if (!current) await this.limits.assertStaffAllowed(organizationId, tx);
      const membership = current
        ? await tx.organizationMembership.update({ where: { id: current.id }, data })
        : await tx.organizationMembership.create({ data: { ...data, userId: user.id, organizationId } });
      // A doctor added from this screen lands linked to a doctor profile. Without it he signs in to an empty platform:
      // no day, no patients, no numbers. The profile is made once and reused when the same person is added again.
      const doctorProfileId =
        dto.role === 'DOCTOR'
          ? await this.ensureDoctorProfile(tx, {
              actorUserId,
              organizationId,
              userId: user.id,
              displayName: user.displayName,
              branchId: dto.branchId ?? null,
              specialtyIds: dto.specialtyIds,
              photoUrl: dto.photoUrl,
              professionalBio: dto.professionalBio,
            })
          : null;
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: AuditActorType.USER,
          action: current ? 'MEMBER_REACTIVATED' : 'MEMBER_ADDED',
          entityType: 'OrganizationMembership',
          entityId: membership.id,
          metadata: { role: dto.role, newAccount: !existing },
        },
      });
      return {
        id: membership.id,
        userId: user.id,
        displayName: user.displayName,
        role: membership.role,
        status: membership.status,
        createdAccount: !existing,
        doctorProfileId,
      };
    });
  }

  /**
   * The doctor profile behind a staff account, made once and linked to the branches the person works in. A doctor who
   * was added for one branch is linked to that branch; one added for the whole clinic is linked to all of them, so he
   * can be picked for any of its services and any of its bookings.
   */
  private async ensureDoctorProfile(
    tx: Prisma.TransactionClient,
    args: {
      actorUserId: string;
      organizationId: string;
      userId: string;
      displayName: string;
      branchId: string | null;
      specialtyIds?: string[];
      photoUrl?: string;
      professionalBio?: string;
    },
  ): Promise<string> {
    const specialtyIds = [...new Set(args.specialtyIds ?? [])];
    if (specialtyIds.length) {
      const found = await tx.specialty.count({ where: { id: { in: specialtyIds } } });
      if (found !== specialtyIds.length)
        throw new BadRequestException({ code: 'ORG_SPECIALTIES_MISSING', message: 'One or more specialties do not exist' });
    }
    const existing = await tx.doctorProfile.findUnique({ where: { userId: args.userId }, select: { id: true } });
    let doctorId = existing?.id;
    if (!doctorId) {
      const created = await tx.doctorProfile.create({
        data: {
          userId: args.userId,
          fullName: args.displayName.trim().slice(0, 160) || 'طبيب',
          photoUrl: args.photoUrl?.trim() || null,
          professionalBio: args.professionalBio?.trim() || null,
          ...(specialtyIds.length
            ? { specialties: { create: specialtyIds.map((specialtyId) => ({ specialty: { connect: { id: specialtyId } } })) } }
            : {}),
        },
        select: { id: true },
      });
      doctorId = created.id;
      await tx.auditLog.create({
        data: {
          actorUserId: args.actorUserId,
          actorType: AuditActorType.USER,
          action: 'DOCTOR_PROFILE_CREATED',
          entityType: 'DoctorProfile',
          entityId: doctorId,
          metadata: { from: 'TEAM' },
        },
      });
    }
    const branches = args.branchId
      ? [{ id: args.branchId }]
      : await tx.branch.findMany({ where: { organizationId: args.organizationId }, select: { id: true } });
    for (const branch of branches) {
      await tx.doctorOrganizationLink.upsert({
        where: { doctorId_branchId: { doctorId, branchId: branch.id } },
        create: { doctorId, branchId: branch.id },
        update: { isActive: true },
      });
    }
    return doctorId;
  }

  /** Suspends (REVOKED) or restores (ACTIVE) one person's access. Suspending signs them out everywhere. */
  async setMemberStatus(
    actorUserId: string,
    actorRole: MembershipRole,
    organizationId: string,
    membershipId: string,
    status: 'ACTIVE' | 'REVOKED',
  ) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { id: membershipId, organizationId },
      select: { id: true, userId: true, role: true, status: true },
    });
    if (!membership) throw new NotFoundException({ code: 'ORG_MEMBER_NOT_FOUND', message: 'Member not found in this clinic' });
    if (membership.userId === actorUserId)
      throw new BadRequestException({ code: 'ORG_CANNOT_CHANGE_OWN_ACCESS', message: 'You cannot change your own access' });
    if (membership.role === MembershipRole.MANAGER && actorRole !== MembershipRole.OWNER)
      throw new ForbiddenException({ code: 'ORG_ONLY_OWNER_CHANGES_MANAGER', message: 'Only the owner can change a manager access' });
    if (membership.role === MembershipRole.OWNER) {
      if (actorRole !== MembershipRole.OWNER)
        throw new ForbiddenException({ code: 'ORG_ONLY_OWNER_CHANGES_OWNER', message: 'Only the owner can change the owner access' });
      if (status === 'REVOKED') {
        const owners = await this.prisma.organizationMembership.count({
          where: { organizationId, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
        });
        if (owners <= 1) throw new BadRequestException({ code: 'ORG_NEEDS_OWNER', message: 'The clinic needs at least one active owner' });
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organizationMembership.update({
        where: { id: membership.id },
        data: {
          status: status === 'ACTIVE' ? MembershipStatus.ACTIVE : MembershipStatus.REVOKED,
          revokedAt: status === 'REVOKED' ? new Date() : null,
        },
        select: { id: true, role: true, status: true, userId: true },
      });
      if (status === 'REVOKED') {
        // A suspended person must lose the sessions they already hold, not only future logins.
        const now = new Date();
        await tx.authSession.updateMany({ where: { userId: membership.userId, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { userId: membership.userId, revokedAt: null }, data: { revokedAt: now } });
      }
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: AuditActorType.USER,
          action: status === 'REVOKED' ? 'MEMBER_ACCESS_REVOKED' : 'MEMBER_ACCESS_RESTORED',
          entityType: 'OrganizationMembership',
          entityId: membership.id,
          metadata: { role: membership.role },
        },
      });
      return updated;
    });
  }
}
