import { Body, Controller, Get, Header, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateWhatsappTemplatesDto } from './whatsapp.dto';
import { WhatsappService } from './whatsapp.service';
import { FeaturesService } from '../growth/features.service';

/**
 * The words a WhatsApp link carries, for a visitor: the same answer for everyone, nothing personal, so it is cached
 * like the other public reads. A page that cannot reach this still draws the sentences the code ships.
 */
@Controller('public/whatsapp')
export class WhatsappPublicController {
  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly features: FeaturesService,
  ) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  async read() {
    // المفتاح مقفول = الزر مش بيظهر. الصفحة عندها جمل الكود اللي بترسمها لو الإجابة دي مجتش.
    if (!(await this.features.isOn('DIRECT_WHATSAPP'))) return { templates: null };
    return { templates: await this.whatsapp.templates() };
  }
}

/**
 * «واتساب» in the owner's panel: the five messages the site and the desk open WhatsApp with.
 *
 * Nothing here sends a message and nothing here charges anyone: the panel decides the words, and the patient's or the
 * clinic's own WhatsApp does the sending. The numbers themselves belong to the branch, in «المنشآت والفروع».
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/whatsapp')
export class WhatsappAdminController {
  constructor(private readonly whatsapp: WhatsappService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.whatsapp.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateWhatsappTemplatesDto) {
    return this.whatsapp.update(req.platformAdmin!.id, body);
  }

  @Post('preview')
  @Header('Cache-Control', 'no-store')
  preview(@Body() body: { key?: string; template?: string }) {
    return this.whatsapp.preview(
      typeof body?.key === 'string' ? body.key : 'clinicIntro',
      typeof body?.template === 'string' ? body.template : undefined,
    );
  }
}
