import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { DoctorVideosService } from './doctor-videos.service';

/**
 * One service for the two surfaces that change a doctor's videos: his own screen and the admin panel. Both read the
 * same rows and write the same audit entries, so the two can never disagree about what a doctor's page shows.
 */
@Module({
  imports: [GrowthModule],
  providers: [DoctorVideosService],
  exports: [DoctorVideosService],
})
export class DoctorVideosModule {}
