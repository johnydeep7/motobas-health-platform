import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { StaffInboxService } from './staff-inbox.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: string | undefined, field: string) => {
  if (value === undefined || value === '') return undefined;
  if (!UUID.test(value))
    throw new BadRequestException({ code: 'INBOX_X_MUST_BE_A_UUID', message: `${field} must be a UUID`, field: field });
  return value;
};

/**
 * The clinic's in-app notification bell. Any signed-in staff member can call it; what they see is decided by their
 * memberships, so a receptionist tied to one branch never sees another branch's items.
 *
 * Documented for the mobile app in docs/NOTIFICATIONS.md.
 */
@Controller('staff/notifications')
@UseGuards(SessionAuthGuard)
export class StaffInboxController {
  constructor(private readonly inbox: StaffInboxService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Req() req: AuthenticatedRequest,
    @Query('organizationId') organizationId?: string,
    @Query('branchId') branchId?: string,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inbox.list(req.authUser!, {
      organizationId: uuid(organizationId, 'organizationId'),
      branchId: uuid(branchId, 'branchId'),
      unreadOnly: unreadOnly === 'true' || unreadOnly === '1',
      before: before || undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  /** Cheap enough to poll: the badge only needs the number. */
  @Get('count')
  @Header('Cache-Control', 'no-store')
  count(@Req() req: AuthenticatedRequest, @Query('organizationId') organizationId?: string) {
    return this.inbox.count(req.authUser!, uuid(organizationId, 'organizationId'));
  }

  @Post('read-all')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  readAll(@Req() req: AuthenticatedRequest, @Body() body: { organizationId?: string; branchId?: string }) {
    return this.inbox.markAllRead(req.authUser!, {
      organizationId: uuid(body?.organizationId, 'organizationId'),
      branchId: uuid(body?.branchId, 'branchId'),
    });
  }

  @Post(':id/read')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  read(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inbox.markRead(req.authUser!, uuid(id, 'id')!);
  }
}
