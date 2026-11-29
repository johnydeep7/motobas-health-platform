import { Body, Controller, Get, NotFoundException, Patch, Req, UseGuards } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

class UpdateDoctorBioDto { @IsString() @MaxLength(1500) professionalBio!: string; }

/** A doctor's own profile and read-only schedule. Doctors never see other doctors' data or patient details here. */
@Controller('me/doctor')
@UseGuards(SessionAuthGuard)
export class DoctorMeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@Req() req: AuthenticatedRequest) {
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { userId: req.authUser!.id },
      select: { id: true, fullName: true, professionalBio: true, verification: true,
        specialties: { select: { specialty: { select: { nameAr: true } } } },
        services: { orderBy: { id: 'asc' }, select: { id: true, isActive: true, bookingMode: true, durationMinutes: true, capacity: true,
          medicalService: { select: { nameAr: true } },
          branch: { select: { id: true, name: true, isActive: true, organization: { select: { name: true } } } },
          schedules: { where: { isActive: true }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }], select: { id: true, weekday: true, startTime: true, endTime: true, effectiveFrom: true, effectiveTo: true } },
        } },
      },
    });
    if (!doctor) throw new NotFoundException('No doctor profile is linked to this account');
    const now = new Date();
    const slots = await this.prisma.availabilitySlot.findMany({
      where: { doctorId: doctor.id, startsAt: { gt: now, lt: new Date(now.getTime() + 14 * 86_400_000) }, status: 'OPEN' },
      orderBy: { startsAt: 'asc' }, take: 60,
      select: { id: true, branchServiceId: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true },
    });
    return { ...doctor, upcomingSlots: slots };
  }

  @Patch()
  async update(@Req() req: AuthenticatedRequest, @Body() body: UpdateDoctorBioDto) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId: req.authUser!.id }, select: { id: true } });
    if (!doctor) throw new NotFoundException('No doctor profile is linked to this account');
    const bio = body.professionalBio.trim();
    await this.prisma.$transaction([
      this.prisma.doctorProfile.update({ where: { id: doctor.id }, data: { professionalBio: bio || null } }),
      this.prisma.auditLog.create({ data: { actorUserId: req.authUser!.id, action: 'DOCTOR_BIO_UPDATED', entityType: 'DoctorProfile', entityId: doctor.id } }),
    ]);
    return { ok: true };
  }
}
