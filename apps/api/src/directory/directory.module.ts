import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller';
import { PaymentsModule } from '../payments/payments.module';
import { FacilityModule } from '../facility/facility.module';
import { GrowthModule } from '../growth/growth.module';
import { DirectoryServicesService } from './directory-services.service';
import { DirectoryListingsService } from './directory-listings.service';
import { DirectoryClaimsService } from './directory-claims.service';
import { PublicDoctorProfilesService } from '../doctor-profiles/public-doctor-profiles.service';
import { SpecialtyTaxonomyService } from './specialty-taxonomy.service';

@Module({ imports: [PaymentsModule, FacilityModule, GrowthModule], controllers: [DirectoryController], providers: [PublicDoctorProfilesService, DirectoryServicesService, DirectoryListingsService, DirectoryClaimsService, SpecialtyTaxonomyService], exports: [DirectoryClaimsService, SpecialtyTaxonomyService] })
export class DirectoryModule {}
