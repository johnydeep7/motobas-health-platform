import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { GrowthModule } from '../growth/growth.module';
import { BookingCodesAdminController } from './booking-codes.controller';
import { BookingCodesService } from './booking-codes.service';

/**
 * «كود واتساب للحجز»: the code, its settings and the desk's answers on it. It provides the administrator guard itself,
 * like the other settings modules, and reads the feature switches through GrowthModule.
 */
@Module({
  controllers: [BookingCodesAdminController],
  imports: [GrowthModule],
  providers: [BookingCodesService, PlatformAdminGuard],
  exports: [BookingCodesService],
})
export class BookingCodesModule {}
