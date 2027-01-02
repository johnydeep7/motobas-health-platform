import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { SpecialtyFormsAdminController } from './specialty-forms.controller';
import { SpecialtyFormsService } from './specialty-forms.service';

/**
 * «نماذج التخصصات»: one form per specialty, written by the owner, read by the doctor on his own visit. It reads the
 * platform switch from GrowthModule, so a form the owner closes stops reaching a screen on the very next call.
 */
@Module({
  imports: [GrowthModule],
  controllers: [SpecialtyFormsAdminController],
  providers: [SpecialtyFormsService],
  exports: [SpecialtyFormsService],
})
export class SpecialtyFormsModule {}
