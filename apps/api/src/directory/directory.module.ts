import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller';
import { PaymentsModule } from '../payments/payments.module';
import { FacilityModule } from '../facility/facility.module';
import { GrowthModule } from '../growth/growth.module';
import { DirectoryService } from './directory.service';

@Module({ imports: [PaymentsModule, FacilityModule, GrowthModule], controllers: [DirectoryController], providers: [DirectoryService] })
export class DirectoryModule {}
