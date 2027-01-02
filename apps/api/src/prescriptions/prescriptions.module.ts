import { Module } from '@nestjs/common';
import { FeaturesService } from '../growth/features.service';
import { PrismaService } from '../prisma/prisma.service';
import { BookingModule } from '../booking/booking.module';
import {
  DoctorPrescriptionsController,
  ManagedPrescriptionsController,
  PatientPrescriptionsController,
  PharmacyPrescriptionsController,
} from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';

/** «الروشتة الإلكترونية»: the doctor writes it, the patient keeps it, and a pharmacist will mark what he handed over. */
@Module({
  imports: [BookingModule],
  controllers: [
    DoctorPrescriptionsController,
    PatientPrescriptionsController,
    ManagedPrescriptionsController,
    PharmacyPrescriptionsController,
  ],
  providers: [PrescriptionsService, PrismaService, FeaturesService],
})
export class PrescriptionsModule {}
