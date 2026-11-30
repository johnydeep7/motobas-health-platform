import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, MembershipRole, MembershipStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { CreateBranchServiceDto, UpdateBranchServiceDto } from './dto/create-branch-service.dto';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrganization(userId: string, dto: CreateOrganizationDto) {
    return this.prisma.$transaction(async tx => {
      const organization = await tx.organization.create({ data: { name: dto.name.trim(), type: dto.type } });
      await tx.organizationMembership.create({ data: {
        userId, organizationId: organization.id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE,
      } });
      await tx.auditLog.create({ data: {
        actorUserId: userId, actorType: AuditActorType.USER, action: 'ORGANIZATION_CREATED',
        entityType: 'Organization', entityId: organization.id,
      } });
      return { ...organization, membershipRole: MembershipRole.OWNER };
    });
  }

  /** Clinic manager edits price, visit length and booking mode of one of the branch's services. Activation stays with the platform admin. */
  async updateBranchService(userId: string, organizationId: string, branchId: string, serviceId: string, dto: UpdateBranchServiceDto) {
    const svc = await this.prisma.branchService.findFirst({ where: { id: serviceId, branchId, branch: { organizationId } }, select: { id: true } });
    if (!svc) throw new NotFoundException('Service not found in this branch');
    await this.prisma.$transaction(async (tx) => {
      await tx.branchService.update({ where: { id: serviceId }, data: {
        bookingMode: dto.bookingMode, durationMinutes: dto.durationMinutes,
        price: dto.price === undefined ? undefined : new Prisma.Decimal(dto.price),
        ...(dto.price === undefined ? {} : { priceVerifiedAt: null }),
      } });
      await tx.auditLog.create({ data: { actorUserId: userId, actorType: AuditActorType.USER, action: 'BRANCH_SERVICE_UPDATED', entityType: 'BranchService', entityId: serviceId, metadata: { fields: Object.keys(dto) } } });
    });
    return { id: serviceId, updated: true };
  }

  /** Services of one branch for the clinic manager's schedule screen. */
  async listBranchServices(organizationId: string, branchId: string) {
    const rows = await this.prisma.branchService.findMany({
      where: { branchId, branch: { organizationId } },
      orderBy: { id: 'asc' },
      select: { id: true, isActive: true, price: true, bookingMode: true, durationMinutes: true, medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true } } },
    });
    return rows.map((r) => ({ id: r.id, name: r.medicalService.nameAr, doctor: r.doctor?.fullName ?? null, bookingMode: r.bookingMode, durationMinutes: r.durationMinutes, isActive: r.isActive, price: r.price === null ? null : Number(r.price) }));
  }

  async getOrganization(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true, name: true, type: true, verificationStatus: true, verifiedAt: true, createdAt: true,
        branches: { orderBy: { name: 'asc' }, select: {
          id: true, name: true, addressLine: true, phone: true, isActive: true,
          village: { select: { id: true, nameAr: true, district: { select: { id: true, nameAr: true, governorate: { select: { id: true, nameAr: true } } } } } },
        } },
        memberships: { where: { status: MembershipStatus.ACTIVE }, select: { id: true, userId: true, branchId: true, role: true, status: true } },
      },
    });
    if (!organization) throw new NotFoundException('Organization not found');
    return organization;
  }

  async createBranch(userId: string, organizationId: string, dto: CreateBranchDto) {
    const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
    if (!village) throw new BadRequestException('Unknown village');
    return this.prisma.$transaction(async tx => {
      const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
      if (!organization) throw new NotFoundException('Organization not found');
      const branch = await tx.branch.create({ data: {
        organizationId, villageId: dto.villageId, name: dto.name.trim(), addressLine: dto.addressLine.trim(),
        directions: dto.directions?.trim(), phone: dto.phone,
      } });
      await tx.auditLog.create({ data: {
        actorUserId: userId, actorType: AuditActorType.USER, action: 'BRANCH_CREATED',
        entityType: 'Branch', entityId: branch.id,
      } });
      return branch;
    });
  }

  async createDoctor(userId: string, organizationId: string, branchId: string, dto: CreateDoctorDto) {
    const actorMembership = await this.prisma.organizationMembership.findFirst({
      where: {
        userId, organizationId, status: MembershipStatus.ACTIVE,
        role: { in: [MembershipRole.OWNER, MembershipRole.MANAGER] },
        OR: [{ branchId: null }, { branchId }],
      },
      select: { id: true },
    });
    if (!actorMembership) throw new NotFoundException('Branch not found in this organization');
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException('Branch not found in this organization');
    const specialtyIds = [...new Set(dto.specialtyIds ?? [])];
    if (specialtyIds.length) {
      const count = await this.prisma.specialty.count({ where: { id: { in: specialtyIds } } });
      if (count !== specialtyIds.length) throw new BadRequestException('One or more specialties do not exist');
    }
    return this.prisma.$transaction(async tx => {
      const doctor = await tx.doctorProfile.create({ data: {
        fullName: dto.fullName.trim(), professionalBio: dto.professionalBio?.trim(),
        specialties: specialtyIds.length ? {
          create: specialtyIds.map(specialtyId => ({ specialty: { connect: { id: specialtyId } } })),
        } : undefined,
        organizationLinks: { create: { branch: { connect: { id: branchId } } } },
      }, include: { specialties: { include: { specialty: { select: { id: true, nameAr: true } } } } } });
      await tx.auditLog.create({ data: {
        actorUserId: userId, actorType: AuditActorType.USER, action: 'DOCTOR_PROFILE_CREATED',
        entityType: 'DoctorProfile', entityId: doctor.id,
      } });
      return doctor;
    });
  }

  async createBranchService(userId: string, organizationId: string, branchId: string, dto: CreateBranchServiceDto) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException('Branch not found in this organization');
    let medicalServiceId = dto.medicalServiceId;
    if (!medicalServiceId) {
      const name = dto.serviceName?.trim().replace(/\s+/g, ' ');
      if (!name) throw new BadRequestException('Choose a service or type its name');
      const found = await this.prisma.medicalService.findFirst({ where: { nameAr: name, isActive: true }, select: { id: true } });
      medicalServiceId = found?.id ?? (await this.prisma.medicalService.create({ data: { nameAr: name, category: 'CONSULTATION' }, select: { id: true } })).id;
    }
    const service = await this.prisma.medicalService.findUnique({ where: { id: medicalServiceId }, select: { id: true, isActive: true } });
    if (!service || !service.isActive) throw new BadRequestException('Medical service is unavailable');
    if (dto.doctorId) {
      const link = await this.prisma.doctorOrganizationLink.findFirst({
        where: { doctorId: dto.doctorId, branchId, isActive: true }, select: { id: true },
      });
      if (!link) throw new BadRequestException('Doctor is not linked to this branch');
    }
    const created = await this.prisma.$transaction(async tx => {
      const offering = await tx.branchService.create({ data: {
        branchId, medicalServiceId, doctorId: dto.doctorId,
        bookingMode: dto.bookingMode, durationMinutes: dto.durationMinutes, bufferMinutes: dto.bufferMinutes ?? 0,
        capacity: dto.capacity ?? 1, homeCollectionAvailable: dto.homeCollectionAvailable ?? false,
        preparationInstructions: dto.preparationInstructions?.trim(),
        price: dto.price === undefined ? undefined : new Prisma.Decimal(dto.price),
        isActive: false,
      } });
      await tx.auditLog.create({ data: {
        actorUserId: userId, actorType: AuditActorType.USER, action: 'BRANCH_SERVICE_CREATED_INACTIVE',
        entityType: 'BranchService', entityId: offering.id,
        metadata: { activationRequiresVerification: true },
      } });
      return offering;
    });
    return created;
  }
}
