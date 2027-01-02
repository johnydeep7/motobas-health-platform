import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * «تصدير كل بيانات العيادة»: one JSON document holding everything the clinic wrote on the platform — its profile, its
 * branches and services, its people, its slots, its bookings and its directory listing. A member of the clinic reads
 * their own clinic only; the document carries patient names and phones, so it is never public and never cached.
 */
@Injectable()
export class ClinicExportService {
  constructor(private readonly prisma: PrismaService) {}

  async export(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { userId, organizationId, status: 'ACTIVE' },
      select: { role: true, branchId: true },
    });
    if (!membership) throw new ForbiddenException({ code: 'ORG_NOT_MEMBER', message: 'Not a member of this organization' });

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, type: true, plan: true, planStageKey: true, description: true, specialtyAr: true, createdAt: true },
    });
    if (!organization) throw new NotFoundException('العيادة مش موجودة.');

    const branchScope = membership.branchId ? { id: membership.branchId } : {};
    const branches = await this.prisma.branch.findMany({
      where: { organizationId, ...branchScope },
      select: { id: true, name: true, addressLine: true, phone: true, isActive: true },
      orderBy: { name: 'asc' },
    });
    const branchIds = branches.map((b) => b.id);

    const [members, services, slots, bookings, listings] = await Promise.all([
      this.prisma.organizationMembership.findMany({
        where: { organizationId, status: 'ACTIVE' },
        select: {
          role: true,
          createdAt: true,
          branchId: true,
          user: { select: { id: true, displayName: true, email: true, phone: true } },
        },
      }),
      this.prisma.branchService.findMany({
        where: { branchId: { in: branchIds } },
        select: {
          id: true,
          branchId: true,
          bookingMode: true,
          durationMinutes: true,
          capacity: true,
          price: true,
          currency: true,
          isActive: true,
          medicalService: { select: { nameAr: true } },
        },
      }),
      this.prisma.availabilitySlot.findMany({
        where: { branchService: { branchId: { in: branchIds } } },
        select: { id: true, branchServiceId: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true, status: true },
        orderBy: { startsAt: 'asc' },
        take: 5000,
      }),
      this.prisma.booking.findMany({
        where: { branchId: { in: branchIds } },
        select: {
          id: true,
          publicReference: true,
          branchId: true,
          status: true,
          mode: true,
          source: true,
          patientNameSnapshot: true,
          patientPhoneSnapshot: true,
          preferredStartAt: true,
          confirmedStartAt: true,
          confirmedEndAt: true,
          createdAt: true,
          isTest: true,
        },
        orderBy: { createdAt: 'asc' },
        take: 20000,
      }),
      this.prisma.directoryListing.findMany({
        where: { organizationId },
        select: { id: true, nameAr: true, phone: true, specialtyAr: true, villageNameAr: true, organizationId: true },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      organization,
      branches,
      members,
      services,
      slots,
      bookings,
      directoryListings: listings,
    };
  }
}
