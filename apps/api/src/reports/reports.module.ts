import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { ReportsService } from './reports.service';

/**
 * The hourly report, shared by the two screens that read it: a facility's own panel and the owner's admin panel. Both
 * ask the same service, so the same booking is counted the same way at both levels.
 */
@Module({ imports: [GrowthModule], providers: [ReportsService], exports: [ReportsService] })
export class ReportsModule {}
