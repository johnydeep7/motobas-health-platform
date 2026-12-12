import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller';
import { PaymentsModule } from '../payments/payments.module';
import { FacilityModule } from '../facility/facility.module';
import { GrowthModule } from '../growth/growth.module';
import { DirectoryService } from './directory.service';
import { DirectoryClaimsService } from './directory-claims.service';

@Module({ imports: [PaymentsModule, FacilityModule, GrowthModule], controllers: [DirectoryController], providers: [DirectoryService, DirectoryClaimsService], exports: [DirectoryClaimsService] })
export class DirectoryModule {}
