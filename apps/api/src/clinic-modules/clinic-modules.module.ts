import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { ClinicModulesController } from './clinic-modules.controller';
import { ClinicModulesService } from './clinic-modules.service';

/**
 * «وحدات العيادة»: the dental and physiotherapy screens. It reads the platform switches from GrowthModule, so a module
 * the owner closes is closed on the very next call, not on the next deploy.
 */
@Module({
  imports: [GrowthModule],
  controllers: [ClinicModulesController],
  providers: [ClinicModulesService],
  exports: [ClinicModulesService],
})
export class ClinicModulesModule {}
