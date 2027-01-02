import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { FacilityPageService } from './facility.service';

/** The facility's own page content, shared by the staff screens, the admin panel and the public page. */
@Module({ imports: [GrowthModule], providers: [FacilityPageService], exports: [FacilityPageService] })
export class FacilityModule {}
