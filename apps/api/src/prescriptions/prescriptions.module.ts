import { Module } from '@nestjs/common';
import { FeaturesService } from '../growth/features.service';
import { PrismaService } from '../prisma/prisma.service';
import { DoctorPrescriptionsController, PatientPrescriptionsController } from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';

/** «الروشتة الإلكترونية»: the doctor writes it, the patient keeps it, and a pharmacist will mark what he handed over. */
@Module({
  controllers: [DoctorPrescriptionsController, PatientPrescriptionsController],
  providers: [PrescriptionsService, PrismaService, FeaturesService],
})
export class PrescriptionsModule {}
