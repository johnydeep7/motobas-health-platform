import { Body, Controller, Get, Header, HttpException, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp } from '../common/client-ip';
import { getRateStore } from '../common/rate-limit';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PrescriptionsService } from './prescriptions.service';
import { DispensePrescriptionItemDto, SavePrescriptionDto } from './prescriptions.dto';
import { PublicManageBookingDto } from '../booking/booking-lifecycle.dto';

/**
 * The doctor's side: the prescription on one of his own visits.
 *
 * The route is the booking's, because a prescription without a visit is a medicine nobody examined anyone for. Nothing
 * here touches the visit note or the medical record: this screen writes the doctor's words about the medicines only.
 */
@UseGuards(SessionAuthGuard)
@Controller('doctor-me/bookings/:bookingId/prescription')
export class DoctorPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string) {
    return this.prescriptions.forDoctor(req.authUser!.id, bookingId);
  }

  /** One save, whole. The screen sends every line; the service decides what changed. */
  @Put()
  @Header('Cache-Control', 'no-store')
  save(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string, @Body() body: SavePrescriptionDto) {
    return this.prescriptions.saveForDoctor(req.authUser!.id, bookingId, body);
  }
}

/**
 * The patient's side: every prescription of his, newest first, including the old ones.
 *
 * The phone confirmed on his account is the permission, the same way his bookings are his: a prescription is read by the
 * number the clinic holds, not by a code he has to keep.
 */
@UseGuards(SessionAuthGuard)
@Controller('patient/prescriptions')
export class PatientPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AuthenticatedRequest) {
    return this.prescriptions.forPatient(req.authUser!.id);
  }

  @Get(':prescriptionId')
  @Header('Cache-Control', 'no-store')
  one(@Req() req: AuthenticatedRequest, @Param('prescriptionId', new ParseUUIDPipe()) prescriptionId: string) {
    return this.prescriptions.patientOne(req.authUser!.id, prescriptionId);
  }
}

/**
 * The patient's own prescription on one booking, from the app: opened with the pair the app already holds - the
 * booking's reference and its management code - the same pair «سجل الزيارات» takes, never a phone number on its own.
 */
@Controller('bookings/manage')
export class ManagedPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Post('prescription')
  @Header('Cache-Control', 'no-store')
  read(@Body() body: PublicManageBookingDto) {
    return this.prescriptions.forManaged(body.publicReference, body.manageToken);
  }
}

/**
 * «الصيدلي»: the pharmacist's side, opened with the code alone — no account, no login.
 *
 * The code is the whole permission, so every route here is throttled by address: a code is 32 random characters and
 * guessing one is hopeless, but a leaked code should not let a stranger mark a whole list in a second.
 */
@Controller()
export class PharmacyPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get('public/prescription/:token')
  @Header('Cache-Control', 'no-store')
  async read(@Param('token') token: string, @Req() req: Request) {
    await throttle(`rx-read:${clientIp(req)}`, 120);
    return this.prescriptions.forPharmacist(token);
  }

  @Post('pharmacy/prescriptions/:token/dispense')
  @Header('Cache-Control', 'no-store')
  async dispense(@Param('token') token: string, @Body() body: DispensePrescriptionItemDto, @Req() req: Request) {
    await throttle(`rx-dispense:${clientIp(req)}`, 240);
    return this.prescriptions.dispense(token, body.itemId);
  }
}

/** A per-address ceiling, the same shape the patient entry door uses. */
async function throttle(key: string, perHour: number) {
  const { count } = await getRateStore().hit(key, 60 * 60 * 1000);
  if (count > perHour) throw new HttpException('حاول بعد شوية.', HttpStatus.TOO_MANY_REQUESTS);
}
