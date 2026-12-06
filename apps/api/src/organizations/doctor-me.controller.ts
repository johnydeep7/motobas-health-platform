import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Patch } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulingService } from '../scheduling/scheduling.service';
import { CreateScheduleRuleDto } from '../scheduling/dto/create-schedule-rule.dto';
import { GenerateSlotsDto } from '../scheduling/dto/generate-slots.dto';

class UpdateDoctorMeDto {
  @IsOptional() @IsString() @MaxLength(1500) professionalBio?: string;
  /** 5 to 240 minutes; a branch service can still override it. */
  @IsOptional() @IsInt() @Min(5) @Max(240) defaultAppointmentMinutes?: number;
}

/** A doctor's own profile and read-only schedule. Doctors never see other doctors' data or patient details here. */
@Controller('me/doctor')
@UseGuards(SessionAuthGuard)
export class DoctorMeController {
  constructor(private readonly prisma: PrismaService, private readonly scheduling: SchedulingService) {}

  /** The doctor can only touch services that are actually attached to them. */
  private async ownService(userId: string, serviceId: string) {
    const svc = await this.prisma.branchService.findFirst({
      where: { id: serviceId, doctor: { userId } },
      select: { id: true, branchId: true, branch: { select: { organizationId: true } } },
    });
    if (!svc) throw new NotFoundException('This service is not attached to your account');
    return { organizationId: svc.branch.organizationId, branchId: svc.branchId };
  }

  @Post('services/:serviceId/hours')
  async addHours(@Req() req: AuthenticatedRequest, @Param('serviceId') serviceId: string, @Body() body: CreateScheduleRuleDto) {
    const scope = await this.ownService(req.authUser!.id, serviceId);
    return this.scheduling.createRule(req.authUser!.id, scope.organizationId, scope.branchId, serviceId, body);
  }

  @Delete('services/:serviceId/hours/:ruleId')
  async removeHours(@Req() req: AuthenticatedRequest, @Param('serviceId') serviceId: string, @Param('ruleId') ruleId: string) {
    const scope = await this.ownService(req.authUser!.id, serviceId);
    return this.scheduling.deactivateRule(req.authUser!.id, scope.organizationId, scope.branchId, serviceId, ruleId);
  }

  /** Turns the doctor's saved hours into bookable slots for the coming days. */
  @Post('services/:serviceId/slots/generate')
  async generate(@Req() req: AuthenticatedRequest, @Param('serviceId') serviceId: string, @Body() body: GenerateSlotsDto) {
    const scope = await this.ownService(req.authUser!.id, serviceId);
    return this.scheduling.generateSlots(req.authUser!.id, scope.organizationId, scope.branchId, serviceId, body);
  }

  @Get()
  async get(@Req() req: AuthenticatedRequest) {
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { userId: req.authUser!.id },
      select: { id: true, fullName: true, professionalBio: true, defaultAppointmentMinutes: true, verification: true,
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
  async update(@Req() req: AuthenticatedRequest, @Body() body: UpdateDoctorMeDto) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId: req.authUser!.id }, select: { id: true } });
    if (!doctor) throw new NotFoundException('No doctor profile is linked to this account');
    const data: { professionalBio?: string | null; defaultAppointmentMinutes?: number } = {};
    if (body.professionalBio !== undefined) data.professionalBio = body.professionalBio.trim() || null;
    if (body.defaultAppointmentMinutes !== undefined) data.defaultAppointmentMinutes = body.defaultAppointmentMinutes;
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update');
    // One audit row per field that changed, named after the field, so the log says what actually happened.
    const actions = [
      ...(data.professionalBio !== undefined ? ['DOCTOR_BIO_UPDATED'] : []),
      ...(data.defaultAppointmentMinutes !== undefined ? ['DOCTOR_APPOINTMENT_MINUTES_UPDATED'] : []),
    ];
    await this.prisma.$transaction([
      this.prisma.doctorProfile.update({ where: { id: doctor.id }, data }),
      ...actions.map((action) => this.prisma.auditLog.create({ data: { actorUserId: req.authUser!.id, action, entityType: 'DoctorProfile', entityId: doctor.id, metadata: { fields: Object.keys(data) } } })),
    ]);
    return { ok: true };
  }
}
