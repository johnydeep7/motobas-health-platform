import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { clientIp } from '../common/client-ip';
import { getRateStore } from '../common/rate-limit';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { PatientEntryService } from './patient-entry.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';

const COOKIE_NAME = 'motobas_session';
const DEVICE_COOKIE = 'motobas_patient_device';
const DEVICE_MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000;

/** What the service answers: a session and a device when the door opened, the neutral answer when it did not. */
type EntryAnswer = {
  opened?: boolean;
  via?: string;
  phone?: string;
  methods?: string[];
  messageAr?: string;
  token?: string;
  expiresAt?: Date | string;
  deviceToken?: string;
};

/**
 * «ملفك عند ميعاد»: one phone number, then the one screen with three ways in.
 *
 * The controller holds the cookies and the throttling; the service holds the rules. Every answer that does not open a
 * file is the same answer, so nothing here can be used to find out which numbers have one.
 */
@Controller('patient')
export class PatientEntryController {
  constructor(
    private readonly entry: PatientEntryService,
    private readonly rules: PlatformRulesService,
  ) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status() {
    return this.entry.status();
  }

  /** «كمّل»: the number, and the device cookie that decides whether there is a second step at all. */
  @Post('entry')
  @Header('Cache-Control', 'no-store')
  async start(@Body() body: { phone?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.throttle(`patient-entry:${clientIp(req)}`, (await this.rules.get()).patientEntryPerHour);
    const deviceToken = readCookie(req, DEVICE_COOKIE);
    const result = await this.entry.entry(body.phone ?? '', deviceToken);
    return this.answer(result, res);
  }

  @Post('verify/google')
  @Header('Cache-Control', 'no-store')
  async google(@Body() body: { phone?: string; credential?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.throttle(`patient-google:${clientIp(req)}`, (await this.rules.get()).patientGooglePerHour);
    const result = await this.entry.entryWithGoogle(body.phone ?? '', body.credential ?? '', userAgent(req));
    return this.answer(result, res);
  }

  @Post('verify/email/start')
  @Header('Cache-Control', 'no-store')
  async startEmailCode(@Body() body: { phone?: string }, @Req() req: Request) {
    const limits = await this.rules.get();
    await this.throttle(`patient-email-start:${clientIp(req)}`, limits.patientEmailStartPerHour);
    await this.throttle(`patient-email-start-phone:${(body.phone ?? '').trim()}`, limits.patientEmailStartPerPhonePerHour);
    return this.entry.emailCodeStart(body.phone ?? '');
  }

  @Post('verify/email/confirm')
  @Header('Cache-Control', 'no-store')
  async emailCode(@Body() body: { phone?: string; code?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.throttle(`patient-email-confirm:${clientIp(req)}`, (await this.rules.get()).patientEmailConfirmPerHour);
    const result = await this.entry.emailCodeConfirm(body.phone ?? '', body.code ?? '', userAgent(req));
    return this.answer(result, res);
  }

  @Post('verify/clinic/confirm')
  @Header('Cache-Control', 'no-store')
  async clinicCode(@Body() body: { phone?: string; code?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.throttle(`patient-clinic-confirm:${clientIp(req)}`, (await this.rules.get()).patientClinicConfirmPerHour);
    const result = await this.entry.clinicCodeConfirm(body.phone ?? '', body.code ?? '', userAgent(req));
    return this.answer(result, res);
  }

  // ---------- inside the file ----------

  @UseGuards(SessionAuthGuard)
  @Get('devices')
  @Header('Cache-Control', 'no-store')
  devices(@Req() req: AuthenticatedRequest & Request) {
    return this.entry.devices(req.authUser!.id, readCookie(req, DEVICE_COOKIE));
  }

  @UseGuards(SessionAuthGuard)
  @Delete('devices/:deviceId')
  @Header('Cache-Control', 'no-store')
  revokeDevice(@Req() req: AuthenticatedRequest, @Param('deviceId', new ParseUUIDPipe()) deviceId: string) {
    return this.entry.revokeDevice(req.authUser!.id, deviceId);
  }

  @UseGuards(SessionAuthGuard)
  @Get('identities')
  @Header('Cache-Control', 'no-store')
  identities(@Req() req: AuthenticatedRequest) {
    return this.entry.identities(req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard)
  @Post('identities/google')
  @Header('Cache-Control', 'no-store')
  linkGoogle(@Req() req: AuthenticatedRequest, @Body() body: { credential?: string }) {
    return this.entry.linkGoogle(req.authUser!.id, body.credential ?? '');
  }

  @UseGuards(SessionAuthGuard)
  @Post('identities/email/start')
  @Header('Cache-Control', 'no-store')
  linkEmailStart(@Req() req: AuthenticatedRequest, @Body() body: { email?: string }) {
    return this.entry.linkEmailStart(req.authUser!.id, body.email ?? '');
  }

  @UseGuards(SessionAuthGuard)
  @Post('identities/email/confirm')
  @Header('Cache-Control', 'no-store')
  linkEmailConfirm(@Req() req: AuthenticatedRequest, @Body() body: { email?: string; code?: string }) {
    return this.entry.linkEmailConfirm(req.authUser!.id, body.email ?? '', body.code ?? '');
  }

  @UseGuards(SessionAuthGuard)
  @Delete('identities/:identityId')
  @Header('Cache-Control', 'no-store')
  unlink(@Req() req: AuthenticatedRequest, @Param('identityId', new ParseUUIDPipe()) identityId: string) {
    return this.entry.unlinkIdentity(req.authUser!.id, identityId);
  }

  /**
   * The one shape every entry answer takes. A session becomes cookies; a device becomes its own cookie; and a refusal
   * carries nothing but the neutral answer the service built.
   */
  private answer(result: EntryAnswer, res: Response) {
    if (result.deviceToken) {
      res.cookie(DEVICE_COOKIE, result.deviceToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/v1',
        maxAge: DEVICE_MAX_AGE_MS,
      });
    }
    if (!result.opened || !result.token || !result.expiresAt) {
      return { ...result, token: undefined, deviceToken: undefined };
    }
    const csrfToken = randomBytes(32).toString('base64url');
    const expires = result.expiresAt instanceof Date ? result.expiresAt : new Date(result.expiresAt);
    res.cookie('motobas_csrf', csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires,
    });
    res.cookie(COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires,
    });
    return { ...result, token: undefined, deviceToken: undefined, csrfToken, expiresAt: expires.toISOString() };
  }

  /** A per-address ceiling, so six digits cannot be guessed by asking for a new one all night. */
  private async throttle(key: string, perHour: number) {
    const { count } = await getRateStore().hit(key, 60 * 60 * 1000);
    if (count > perHour) throw new HttpException('حاول بعد شوية.', HttpStatus.TOO_MANY_REQUESTS);
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function userAgent(req: Request): string | null {
  const value = req.headers['user-agent'];
  return typeof value === 'string' ? value : null;
}
