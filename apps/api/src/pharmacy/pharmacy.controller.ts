import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PharmacyOrderDto, PharmacyOrderMoveDto } from './pharmacy.dto';
import { PharmacyService } from './pharmacy.service';

/** A patient's door to a pharmacy: one order from its catalogue, with no account and no code. */
@Controller('public/pharmacy-orders')
export class PharmacyPublicController {
  constructor(private readonly pharmacy: PharmacyService) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  create(@Body() body: PharmacyOrderDto) {
    return this.pharmacy.createFromPatient(body);
  }
}

/**
 * The pharmacy's own screen: its orders, and the one move on each. The membership decides which pharmacy — the address
 * carries no organization id, so one pharmacy cannot read another's queue by changing a number.
 */
@UseGuards(SessionAuthGuard)
@Controller('pharmacy')
export class PharmacyOrdersController {
  constructor(private readonly pharmacy: PharmacyService) {}

  @Get('orders')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AuthenticatedRequest, @Query('status') status?: string) {
    return this.pharmacy.list(req.authUser!.id, status);
  }

  @Patch('orders/:orderId')
  @Header('Cache-Control', 'no-store')
  move(@Req() req: AuthenticatedRequest, @Param('orderId', new ParseUUIDPipe()) orderId: string, @Body() body: PharmacyOrderMoveDto) {
    return this.pharmacy.move(req.authUser!.id, orderId, body.status, body.reason);
  }
}
