import { Body, Controller, Get, Header, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateBookingCodeSettingsDto } from './booking-codes.dto';
import { BookingCodesService } from './booking-codes.service';

/**
 * «كود واتساب للحجز» in the owner's panel: the switch's state, the words the patient sends, how long the code lives,
 * how many tries the desk gets, and which number receives it.
 *
 * Nothing here sends a message and nothing here charges anyone: the panel decides the words and the limits, and the
 * patient's own WhatsApp does the sending.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/booking-codes')
export class BookingCodesAdminController {
  constructor(private readonly codes: BookingCodesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.codes.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateBookingCodeSettingsDto) {
    return this.codes.update(req.platformAdmin!.id, body);
  }

  /** The message exactly as the patient would send it, with example values, while he types. */
  @Post('preview')
  @Header('Cache-Control', 'no-store')
  preview(@Body() body: { messageTemplate?: string }) {
    return { message: this.codes.preview(typeof body?.messageTemplate === 'string' ? body.messageTemplate : undefined) };
  }
}
