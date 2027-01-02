import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { DeleteDto } from '../platform-admin/dto/manage.dto';
import { MedicalRecordService } from './medical-record.service';
import { CreateMedicalFieldDto, ReorderMedicalFieldsDto, UpdateMedicalFieldDto } from './medical-record.dto';

/**
 * The owner's control of «الملف الطبي»: the questions, and nothing else.
 *
 * He adds a question, renames it, changes its shape, moves it, hides it and deletes it. No route here returns a
 * patient's answer, because the file is the patient's and the panel is not a place a medical history is read. The
 * counts it does return — how many patients answered each question — are numbers, not content.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/medical-record')
export class MedicalRecordAdminController {
  constructor(private readonly records: MedicalRecordService) {}

  @Get() list() {
    return this.records.listFields();
  }

  @Post('fields') create(@Req() req: PlatformAdminRequest, @Body() body: CreateMedicalFieldDto) {
    return this.records.createField(req.platformAdmin!.id, body);
  }

  /** The whole order at once, so two moves in a row cannot leave two questions on the same position. */
  @Post('fields/reorder') reorder(@Req() req: PlatformAdminRequest, @Body() body: ReorderMedicalFieldsDto) {
    return this.records.reorderFields(req.platformAdmin!.id, body.ids);
  }

  @Patch('fields/:id') update(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateMedicalFieldDto,
  ) {
    return this.records.updateField(req.platformAdmin!.id, id, body);
  }

  /** Deleting the question leaves the answers already written under it in the table, and the answer says how many. */
  @Delete('fields/:id') remove(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: DeleteDto) {
    return this.records.deleteField(req.platformAdmin!.id, id, body);
  }
}
