import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { WhatsappAdminController, WhatsappPublicController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

/** «واتساب مباشر»: the five messages and the public read of them. It provides the administrator guard itself. */
@Module({
  controllers: [WhatsappPublicController, WhatsappAdminController],
  providers: [WhatsappService, PlatformAdminGuard],
  exports: [WhatsappService],
})
export class WhatsappModule {}
