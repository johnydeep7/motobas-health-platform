import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DoctorDashboardService } from './doctor-dashboard.service';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulingService } from '../scheduling/scheduling.service';
import { CreateScheduleRuleDto } from '../scheduling/dto/create-schedule-rule.dto';
import { DoctorVideosService } from '../doctor-profiles/doctor-videos.service';
import { AddDoctorVideoDto, ReorderDoctorVideosDto, UpdateDoctorVideoDto } from '../doctor-profiles/doctor-videos.dto';
import { GenerateSlotsDto } from '../scheduling/dto/generate-slots.dto';
import { SpecialtyFormsService } from '../specialty-forms/specialty-forms.service';
import { SaveVisitFormDto } from '../specialty-forms/specialty-forms.dto';
import { MedicalRecordService } from '../medical-record/medical-record.service';

class UpdateDoctorMeDto {
  @IsOptional() @IsString() @MaxLength(1500) professionalBio?: string;
  /** A link to a picture of the doctor. Empty clears it. */
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
  /** 5 to 240 minutes; a branch service can still override it. */
  @IsOptional() @IsInt() @Min(5) @Max(240) defaultAppointmentMinutes?: number;
}

/** A doctor's own profile and read-only schedule. Doctors never see other doctors' data or patient details here. */
@Controller('me/doctor')
@UseGuards(SessionAuthGuard)
export class DoctorMeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduling: SchedulingService,
    private readonly dashboard: DoctorDashboardService,
    private readonly videos: DoctorVideosService,
    private readonly forms: SpecialtyFormsService,
    private readonly medical: MedicalRecordService,
  ) {}

  /**
   * The doctor's own page: his day, his numbers, the patients who come back to him and what they said about him.
   * Every number comes from his own bookings only.
   */
  @Get('summary')
  summary(@Req() req: AuthenticatedRequest, @Query('date') date?: string) {
    return this.dashboard.summary(req.authUser!.id, this.cairoDate(date));
  }

  /** His own bookings: what is still ahead, or what already happened. */
  @Get('bookings')
  bookings(@Req() req: AuthenticatedRequest, @Query('filter') filter?: string, @Query('date') date?: string) {
    return this.dashboard.bookings(req.authUser!.id, filter === 'past' ? 'past' : 'upcoming', this.cairoDate(date));
  }

  /** His short note on one visit of his own: his words, the condition, the advice, in a few lines. */
  @Put('bookings/:bookingId/note')
  saveNote(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: { text?: string; diagnosisTagId?: string | null },
  ) {
    return this.dashboard.saveVisitNote(req.authUser!.id, bookingId, body?.text ?? '', body?.diagnosisTagId ?? null);
  }

  /**
   * «نموذج التخصص»: the fields his own specialty asks for on a visit — the weight and head circumference a paediatrician
   * writes, the tooth map a dentist fills. Closed means the owner has it off, and the screen draws nothing.
   */
  @Get('visit-form')
  visitForm(@Req() req: AuthenticatedRequest) {
    return this.forms.formForDoctor(req.authUser!.id);
  }

  /** What he already wrote on one of his own visits, so the screen opens filled instead of blank. */
  @Get('bookings/:bookingId/visit-form')
  bookingVisitForm(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string) {
    return this.forms.answersForBooking(req.authUser!.id, bookingId);
  }

  /** Saving the form on one of his visits. Only his own, only after the visit, and only while the switches are on. */
  @Put('bookings/:bookingId/visit-form')
  saveVisitForm(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: SaveVisitFormDto,
  ) {
    return this.forms.saveForBooking(req.authUser!.id, bookingId, body?.answers ?? {});
  }

  /**
   * «الملف الطبي»: the patient's own file, read on one of his own visits.
   *
   * The booking is the whole permission: it is his, it names the number, and it is the reason he is reading anything at
   * all. The file comes back only when a clinic has confirmed that number with the patient in front of it, and the read
   * is written to the audit log. Reception has no route here, and neither does another clinic.
   */
  @Get('bookings/:bookingId/medical-record')
  medicalRecord(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string) {
    return this.medical.doctorRecord(req.authUser!.id, bookingId);
  }

  /** «وسم التشخيص»: the short Arabic list he picks from beside his note, kept by the owner. */
  @Get('diagnosis-tags')
  diagnosisTags() {
    return this.dashboard.diagnosisTags();
  }

  /** Taking his own note back off a visit. */
  @Delete('bookings/:bookingId/note')
  clearNote(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string) {
    return this.dashboard.clearVisitNote(req.authUser!.id, bookingId);
  }

  /**
   * «فيديوهات صفحتك»: his own short videos, including the ones he hid. The answer carries the owner's switch too, so
   * the screen can say plainly that nothing is public yet instead of leaving him wondering why his page is empty.
   */
  @Get('videos')
  listVideos(@Req() req: AuthenticatedRequest) {
    return this.videos.list({ kind: 'DOCTOR', userId: req.authUser!.id });
  }

  @Post('videos')
  addVideo(@Req() req: AuthenticatedRequest, @Body() body: AddDoctorVideoDto) {
    return this.videos.add({ kind: 'DOCTOR', userId: req.authUser!.id }, body);
  }

  /** The whole order at once, so two moves in a row cannot leave two videos on the same position. */
  @Put('videos/order')
  reorderVideos(@Req() req: AuthenticatedRequest, @Body() body: ReorderDoctorVideosDto) {
    return this.videos.reorder({ kind: 'DOCTOR', userId: req.authUser!.id }, body.ids);
  }

  @Patch('videos/:videoId')
  updateVideo(
    @Req() req: AuthenticatedRequest,
    @Param('videoId', new ParseUUIDPipe()) videoId: string,
    @Body() body: UpdateDoctorVideoDto,
  ) {
    return this.videos.update({ kind: 'DOCTOR', userId: req.authUser!.id }, videoId, body);
  }

  @Delete('videos/:videoId')
  removeVideo(@Req() req: AuthenticatedRequest, @Param('videoId', new ParseUUIDPipe()) videoId: string) {
    return this.videos.remove({ kind: 'DOCTOR', userId: req.authUser!.id }, videoId);
  }

  /** The doctor answers a review about himself. */
  @Patch('reviews/:reviewId/reply')
  reply(@Req() req: AuthenticatedRequest, @Param('reviewId') reviewId: string, @Body() body: { text?: string }) {
    return this.dashboard.replyToReview(req.authUser!.id, reviewId, body?.text ?? '');
  }

  /** Today in Cairo, so a doctor opening the page just after midnight is not shown yesterday's day. */
  private cairoDate(value?: string) {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  }

  /** The doctor can only touch services that are actually attached to them. */
  private async ownService(userId: string, serviceId: string) {
    const svc = await this.prisma.branchService.findFirst({
      where: { id: serviceId, doctor: { userId } },
      select: { id: true, branchId: true, branch: { select: { organizationId: true } } },
    });
    if (!svc) throw new NotFoundException({ code: 'DOCTOR_SERVICE_NOT_YOURS', message: 'This service is not attached to your account' });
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
      select: {
        id: true,
        fullName: true,
        professionalBio: true,
        photoUrl: true,
        defaultAppointmentMinutes: true,
        verification: true,
        specialties: { select: { specialty: { select: { nameAr: true } } } },
        services: {
          orderBy: { id: 'asc' },
          select: {
            id: true,
            isActive: true,
            bookingMode: true,
            durationMinutes: true,
            capacity: true,
            medicalService: { select: { nameAr: true } },
            branch: { select: { id: true, name: true, isActive: true, organization: { select: { name: true } } } },
            schedules: {
              where: { isActive: true },
              orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
              select: { id: true, weekday: true, startTime: true, endTime: true, effectiveFrom: true, effectiveTo: true },
            },
          },
        },
      },
    });
    if (!doctor) throw new NotFoundException({ code: 'DOCTOR_PROFILE_MISSING', message: 'No doctor profile is linked to this account' });
    const now = new Date();
    const slots = await this.prisma.availabilitySlot.findMany({
      where: { doctorId: doctor.id, startsAt: { gt: now, lt: new Date(now.getTime() + 14 * 86_400_000) }, status: 'OPEN' },
      orderBy: { startsAt: 'asc' },
      take: 60,
      select: { id: true, branchServiceId: true, startsAt: true, endsAt: true, capacity: true, bookedCount: true },
    });
    return { ...doctor, upcomingSlots: slots };
  }

  @Patch()
  async update(@Req() req: AuthenticatedRequest, @Body() body: UpdateDoctorMeDto) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId: req.authUser!.id }, select: { id: true } });
    if (!doctor) throw new NotFoundException({ code: 'DOCTOR_PROFILE_MISSING', message: 'No doctor profile is linked to this account' });
    const data: { professionalBio?: string | null; photoUrl?: string | null; defaultAppointmentMinutes?: number } = {};
    if (body.professionalBio !== undefined) data.professionalBio = body.professionalBio.trim() || null;
    if (body.photoUrl !== undefined) data.photoUrl = body.photoUrl.trim() || null;
    if (body.defaultAppointmentMinutes !== undefined) data.defaultAppointmentMinutes = body.defaultAppointmentMinutes;
    if (!Object.keys(data).length) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    // One audit row per field that changed, named after the field, so the log says what actually happened.
    const actions = [
      ...(data.professionalBio !== undefined ? ['DOCTOR_BIO_UPDATED'] : []),
      ...(data.photoUrl !== undefined ? ['DOCTOR_PHOTO_UPDATED'] : []),
      ...(data.defaultAppointmentMinutes !== undefined ? ['DOCTOR_APPOINTMENT_MINUTES_UPDATED'] : []),
    ];
    await this.prisma.$transaction([
      this.prisma.doctorProfile.update({ where: { id: doctor.id }, data }),
      ...actions.map((action) =>
        this.prisma.auditLog.create({
          data: {
            actorUserId: req.authUser!.id,
            action,
            entityType: 'DoctorProfile',
            entityId: doctor.id,
            metadata: { fields: Object.keys(data) },
          },
        }),
      ),
    ]);
    return { ok: true };
  }
}
