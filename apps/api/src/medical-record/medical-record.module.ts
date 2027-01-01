import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { MedicalRecordAdminController } from './medical-record.controller';
import { MedicalRecordService } from './medical-record.service';

/**
 * «الملف الطبي»: the patient's own file and the questions the owner writes for it.
 *
 * The module holds the rules in one place — who may read, who may write, what a value may be — and is imported by the
 * patient module (the patient's own page) and the organisations module (a doctor, through a visit of his). The panel's
 * own routes are here, because the questions belong to nobody but the owner.
 */
@Module({
  imports: [GrowthModule],
  controllers: [MedicalRecordAdminController],
  providers: [MedicalRecordService],
  exports: [MedicalRecordService],
})
export class MedicalRecordModule {}
