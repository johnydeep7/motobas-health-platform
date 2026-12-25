import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PlatformRulesAdminController } from './platform-rules.controller';
import { PlatformRulesPublicController } from './platform-rules-public.controller';
import { PlatformRulesService } from './platform-rules.service';

/**
 * «قواعد المنصة»: one row of numbers, written in the panel and read by bookings, reminders, announcements and sign-in.
 * It provides the administrator guard itself, like the other settings modules, so it needs only the global PrismaService.
 */
@Module({
  controllers: [PlatformRulesAdminController, PlatformRulesPublicController],
  providers: [PlatformRulesService, PlatformAdminGuard],
  exports: [PlatformRulesService],
})
export class PlatformRulesModule {}
