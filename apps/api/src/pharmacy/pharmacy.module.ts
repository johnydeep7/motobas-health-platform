import { Module } from '@nestjs/common';
import { FeaturesService } from '../growth/features.service';
import { PrismaService } from '../prisma/prisma.service';
import { PharmacyOrdersController, PharmacyPublicController } from './pharmacy.controller';
import { PharmacyService } from './pharmacy.service';

/** «طلب صيدلية»: an order from a pharmacy's own catalogue, and the queue the pharmacy works it in. */
@Module({
  controllers: [PharmacyPublicController, PharmacyOrdersController],
  providers: [PharmacyService, PrismaService, FeaturesService],
})
export class PharmacyModule {}
