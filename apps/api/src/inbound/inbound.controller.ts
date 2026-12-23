import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp } from '../common/client-ip';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { InboundDeleteDto, InboundNoteDto, InboundStatusDto, InboundSubmissionDto } from './inbound.dto';
import { InboundService } from './inbound.service';

/**
 * The two public forms: /contact and /partner.
 *
 * Both are open to a visitor with no account, so neither carries a session or a CSRF token: they are written to be
 * called by the page itself and by nothing else, and the protection that matters for them is the rate limit in
 * main.ts plus the checks the service runs on what arrives.
 *
 * The answer is deliberately small: a reference the person can quote and the time it arrived. Nothing about the
 * platform's internals, nothing that would tell a script whether a phone number is known to us.
 */
@Controller('public')
export class InboundPublicController {
  constructor(private readonly inbound: InboundService) {}

  @Post('contact')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  contact(@Body() body: InboundSubmissionDto, @Req() req: Request) {
    return this.inbound.submit('CONTACT', body, { ip: clientIp(req), userAgent: req.get('user-agent') ?? null });
  }

  @Post('partner')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  partner(@Body() body: InboundSubmissionDto, @Req() req: Request) {
    return this.inbound.submit('PARTNER', body, { ip: clientIp(req), userAgent: req.get('user-agent') ?? null });
  }
}

/**
 * The owner's inbox: the same messages, read and answered from the panel. Guarded by the administrator session like
 * every other panel action, and every status change is written to the audit log.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/inbox')
export class InboundAdminController {
  constructor(private readonly inbound: InboundService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query('kind') kind?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inbound.list({ kind, status, q, before, limit: limit ? Number(limit) : undefined });
  }

  /** What the panel shows on open: the number waiting and the newest one. */
  @Get('unread')
  @Header('Cache-Control', 'no-store')
  unread() {
    return this.inbound.unread();
  }

  @Post(':id/status')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  setStatus(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: InboundStatusDto) {
    return this.inbound.setStatus(req.platformAdmin!.id, id, body);
  }

  /** Delete a message for good, because the person asked. Irreversible; the tracking number has to be typed. */
  @Delete(':id')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  remove(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: InboundDeleteDto) {
    return this.inbound.remove(req.platformAdmin!.id, id, body);
  }

  @Post(':id/note')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  setNote(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: InboundNoteDto) {
    return this.inbound.setNote(req.platformAdmin!.id, id, body);
  }
}
