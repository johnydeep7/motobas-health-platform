import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { PlanSettingsModule } from '../plan-settings/plan-settings.module';
import { PlanStagesModule } from '../plan-stages/plan-stages.module';
import { ReportsService } from './reports.service';

/**
 * The hourly report, shared by the two screens that read it: a facility's own panel and the owner's admin panel. Both
 * ask the same service, so the same booking is counted the same way at both levels.
 *
 * It reads the plan settings too, because the refusal a clinic on the free level sees is written in the panel: the
 * level that opens the reports is named in his own words, not in a sentence left behind in the code.
 */
@Module({ imports: [GrowthModule, PlanSettingsModule, PlanStagesModule], providers: [ReportsService], exports: [ReportsService] })
export class ReportsModule {}
