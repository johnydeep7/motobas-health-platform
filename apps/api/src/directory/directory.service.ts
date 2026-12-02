import { PaymentsService } from '../payments/payments.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ServiceCategory, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';

@Injectable()
export class DirectoryService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  async listPublicServices(filters: { query?: string; villageId?: string; category?: string }) {
    const q = filters.query?.trim();
    const category = filters.category && Object.values(ServiceCategory).includes(filters.category as ServiceCategory)
      ? filters.category as ServiceCategory : undefined;
    const where: Prisma.BranchServiceWhereInput = {
      isActive: true,
      AND: [
        { OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }] },
        ...(q ? [{ OR: [
          { medicalService: { nameAr: { contains: q, mode: 'insensitive' as const } } },
          { branch: { name: { contains: q, mode: 'insensitive' as const } } },
          { branch: { village: { nameAr: { contains: q, mode: 'insensitive' as const } } } },
          { branch: { village: { district: { nameAr: { contains: q, mode: 'insensitive' as const } } } } },
          { branch: { organization: { name: { contains: q, mode: 'insensitive' as const } } } },
          { doctor: { fullName: { contains: q, mode: 'insensitive' as const } } },
        ] }] : []),
      ],
      branch: {
        isActive: true,
        villageId: filters.villageId || undefined,
        organization: { verificationStatus: VerificationStatus.VERIFIED },
      },
      medicalService: {
        isActive: true,
        category,
      },
    };
    const rows = await this.prisma.branchService.findMany({
      where,
      orderBy: [{ medicalService: { nameAr: 'asc' } }, { branch: { name: 'asc' } }],
      take: 50,
      select: {
        id: true, bookingMode: true, durationMinutes: true, price: true, currency: true, acceptsOnlinePayment: true, priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true } },
        branch: { select: {
          id: true, organizationId: true, name: true, addressLine: true, phone: true,
          village: { select: { nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } } },
          organization: { select: { name: true, type: true } },
        } },
        doctor: { select: { id: true, fullName: true, professionalBio: true, verification: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } },
      },
    });
    const nextSlots = await this.nextSlotMap(rows.map((r) => r.id));
    const onlineOrgs = await this.payments.organizationsWithOnline([...new Set(rows.map((r) => r.branch.organizationId))]);
    return { items: rows.map(({ acceptsOnlinePayment, priceVerifiedAt, ...r }) => ({ ...r, price: priceVerifiedAt ? r.price : null, onlinePaymentAvailable: this.payments.canPayOnline({ acceptsOnlinePayment, price: r.price, priceVerifiedAt }, onlineOrgs.has(r.branch.organizationId)), nextSlotAt: nextSlots.get(r.id) ?? null })), count: rows.length, limit: 50 };
  }

  /** Villages and towns that currently have at least one bookable service, for the area filter. */
  /** Information-only listings. REJECTED rows are never public. UNVERIFIED rows are included by default because the
   *  owner asked for places gathered from public sources to be listed before they are confirmed; set
   *  DIRECTORY_SHOW_UNVERIFIED=false to go back to verified-only. No source URLs or internal notes are ever returned. */
  async listPublicListings(f: { specialty?: string; village?: string; kind?: string }) {
    const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
    const rows = await this.prisma.directoryListing.findMany({
      where: {
        verificationStatus: includeUnverified
          ? { in: [VerificationStatus.VERIFIED, VerificationStatus.UNVERIFIED] }
          : VerificationStatus.VERIFIED,
        ...(f.specialty ? { specialtyAr: f.specialty } : {}),
        ...(f.village ? { villageNameAr: f.village } : {}),
        ...(f.kind ? { kind: f.kind } : {}),
      },
      orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, kind: true, nameAr: true, specialtyAr: true, villageNameAr: true, addressText: true, phone: true, verificationStatus: true },
    });
    // Confirmed places come first inside each specialty; the rest keep their name order.
    const sorted = [...rows].sort((a, b) => Number(b.verificationStatus === VerificationStatus.VERIFIED) - Number(a.verificationStatus === VerificationStatus.VERIFIED));
    const items = sorted.map(({ verificationStatus, ...r }) => ({ ...r, verification: verificationStatus }));
    const bySpecialty: Record<string, typeof items> = {};
    for (const r of items) (bySpecialty[r.specialtyAr] ??= []).push(r);
    const verified = items.filter((r) => r.verification === VerificationStatus.VERIFIED).length;
    return { count: items.length, verified, unverified: items.length - verified, bySpecialty };
  }

  /** Every village in the platform's districts. Used by forms (clinic sign-up) that must offer a place even before it has a bookable service. */
  async listAreas() {
    const rows = await this.prisma.village.findMany({
      orderBy: [{ district: { nameAr: 'asc' } }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true, district: { select: { nameAr: true, governorate: { select: { nameAr: true } } } } },
    });
    return { items: rows.map((v) => ({ id: v.id, nameAr: v.nameAr, districtNameAr: v.district.nameAr, governorateNameAr: v.district.governorate.nameAr })) };
  }

  async listVillages() {
    const branches = await this.prisma.branch.findMany({
      where: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED }, services: { some: { isActive: true, medicalService: { isActive: true } } } },
      select: { villageId: true, village: { select: { nameAr: true, district: { select: { nameAr: true } } } }, _count: { select: { services: { where: { isActive: true } } } } },
    });
    const m = new Map<string, { id: string; nameAr: string; districtNameAr: string; serviceCount: number }>();
    for (const b of branches) {
      const cur = m.get(b.villageId) ?? { id: b.villageId, nameAr: b.village.nameAr, districtNameAr: b.village.district.nameAr, serviceCount: 0 };
      cur.serviceCount += b._count.services; m.set(b.villageId, cur);
    }
    return { items: [...m.values()].sort((a, b) => b.serviceCount - a.serviceCount || a.nameAr.localeCompare(b.nameAr, 'ar')) };
  }

  /** Earliest open future slot per service (one query), so patients can see "next available" without opening each service. */
  private async nextSlotMap(ids: string[]): Promise<Map<string, Date>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.availabilitySlot.groupBy({
      by: ['branchServiceId'], _min: { startsAt: true },
      where: { branchServiceId: { in: ids }, status: 'OPEN', startsAt: { gt: new Date() }, bookedCount: { lt: 1_000_000 } },
    });
    // capacity check cannot be expressed in groupBy; verify the candidates individually (few rows).
    const out = new Map<string, Date>();
    for (const r of rows) {
      const slot = await this.prisma.availabilitySlot.findFirst({
        where: { branchServiceId: r.branchServiceId, status: 'OPEN', startsAt: { gte: r._min.startsAt!, gt: new Date() } },
        orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true, capacity: true, bookedCount: true },
      });
      if (slot && slot.bookedCount < slot.capacity) { out.set(r.branchServiceId, slot.startsAt); continue; }
      const open = await this.prisma.$queryRaw<Array<{ starts_at: Date }>>(Prisma.sql`
        SELECT starts_at FROM availability_slots WHERE branch_service_id = ${r.branchServiceId}::uuid AND status = 'OPEN' AND starts_at > NOW() AND booked_count < capacity ORDER BY starts_at LIMIT 1`);
      if (open[0]) out.set(r.branchServiceId, open[0].starts_at);
    }
    return out;
  }

  /** Public profile of one active, verified service. Only fields meant for patients. */
  async getPublicService(serviceId: string) {
    const row = await this.prisma.branchService.findFirst({
      where: {
        id: serviceId, isActive: true,
        branch: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
        medicalService: { isActive: true },
      },
      select: {
        id: true, branchId: true, bookingMode: true, durationMinutes: true, homeCollectionAvailable: true, acceptsOnlinePayment: true, preparationInstructions: true, price: true, currency: true, priceVerifiedAt: true,
        medicalService: { select: { nameAr: true, category: true, description: true } },
        branch: { select: { name: true, addressLine: true, phone: true, organizationId: true,
          village: { select: { nameAr: true, district: { select: { nameAr: true } } } },
          organization: { select: { name: true, type: true, verifiedAt: true } } } },
        doctor: { select: { fullName: true, professionalBio: true, specialties: { select: { specialty: { select: { nameAr: true } } } } } },
      },
    });
    if (!row) throw new NotFoundException('Service not found');
    const next = await this.nextSlotMap([row.id]);
    const { price, priceVerifiedAt, ...rest } = row;
    const orgRow = await this.prisma.branch.findUniqueOrThrow({ where: { id: row.branchId }, select: { organizationId: true } });
    const onlinePaymentAvailable = this.payments.canPayOnline({ acceptsOnlinePayment: row.acceptsOnlinePayment, price, priceVerifiedAt }, (await this.payments.organizationsWithOnline([orgRow.organizationId])).has(orgRow.organizationId));
    // Show a price only when the clinic's price has been verified; otherwise patients are told to ask.
    return { ...rest, onlinePaymentAvailable, price: priceVerifiedAt ? price : null, priceVerifiedAt, nextSlotAt: next.get(row.id) ?? null };
  }

  async listPublicSlots(serviceId: string, dateText: string) {
    const date = parseLocalDate(dateText);
    const nextDate = addDays(date, 1);
    const startUtc = localDateTimeToUtc(dateText, '00:00');
    const endUtc = localDateTimeToUtc(nextDate.toISOString().slice(0, 10), '00:00');
    const service = await this.prisma.branchService.findFirst({
      where: {
        id: serviceId, isActive: true,
        branch: { isActive: true, organization: { verificationStatus: VerificationStatus.VERIFIED } },
        OR: [{ doctorId: null }, { doctor: { verification: VerificationStatus.VERIFIED } }],
      },
      select: { id: true, bookingMode: true },
    });
    if (!service || service.bookingMode === 'CONTACT_ONLY') return { serviceId, date: dateText, items: [] };
    const slots = await this.prisma.availabilitySlot.findMany({
      where: {
        branchServiceId: serviceId, status: 'OPEN', startsAt: { gte: startUtc, lt: endUtc, gt: new Date() },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true },
    });
    return {
      serviceId, date: dateText,
      items: slots.filter(slot => slot.bookedCount < slot.capacity).map(slot => ({
        id: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt,
        remainingCapacity: slot.capacity - slot.bookedCount,
      })),
    };
  }

}
