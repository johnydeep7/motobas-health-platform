import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { SpecialtyFormsService } from './specialty-forms.service';
import {
  ApplyTemplateDto,
  CreateFormDto,
  DeleteFormDto,
  FieldDto,
  FieldUpdateDto,
  FormSwitchDto,
  ReorderDto,
  SectionDto,
  SectionUpdateDto,
} from './specialty-forms.dto';

/**
 * The owner's control of «نماذج التخصصات»: one form per specialty, its sections and its fields, and the switch that
 * decides whether that specialty's form reaches a doctor's screen.
 *
 * Every route is his. The doctor's own read and save live on his page (`me/doctor`), because a doctor never sees the
 * panel and the panel never sees a patient.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/specialty-forms')
export class SpecialtyFormsAdminController {
  constructor(private readonly forms: SpecialtyFormsService) {}

  /** Every doctor specialty, the form it has or none, and the templates that could start it. */
  @Get() list() {
    return this.forms.list();
  }

  @Post() create(@Req() req: PlatformAdminRequest, @Body() body: CreateFormDto) {
    return this.forms.create(req.platformAdmin!.id, body);
  }

  /** «ابدأ من قالب»: copies one of the ready templates into this specialty's own rows, switched off. */
  @Post('from-template') fromTemplate(@Req() req: PlatformAdminRequest, @Body() body: ApplyTemplateDto) {
    return this.forms.applyTemplate(req.platformAdmin!.id, body);
  }

  @Patch(':id') setEnabled(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: FormSwitchDto,
  ) {
    return this.forms.setEnabled(req.platformAdmin!.id, id, body);
  }

  @Delete(':id') remove(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DeleteFormDto,
  ) {
    return this.forms.remove(req.platformAdmin!.id, id, body);
  }

  @Post(':id/sections') addSection(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SectionDto,
  ) {
    return this.forms.addSection(req.platformAdmin!.id, id, body);
  }

  /** The whole order at once, so two moves in a row cannot leave two sections on the same position. */
  @Post(':id/sections/reorder') reorderSections(
    @Req() req: PlatformAdminRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ReorderDto,
  ) {
    return this.forms.reorderSections(req.platformAdmin!.id, id, body);
  }

  @Patch('sections/:sectionId') updateSection(
    @Req() req: PlatformAdminRequest,
    @Param('sectionId', new ParseUUIDPipe()) sectionId: string,
    @Body() body: SectionUpdateDto,
  ) {
    return this.forms.updateSection(req.platformAdmin!.id, sectionId, body);
  }

  @Delete('sections/:sectionId') removeSection(
    @Req() req: PlatformAdminRequest,
    @Param('sectionId', new ParseUUIDPipe()) sectionId: string,
    @Body() body: DeleteFormDto,
  ) {
    return this.forms.removeSection(req.platformAdmin!.id, sectionId, body);
  }

  @Post('sections/:sectionId/fields') addField(
    @Req() req: PlatformAdminRequest,
    @Param('sectionId', new ParseUUIDPipe()) sectionId: string,
    @Body() body: FieldDto,
  ) {
    return this.forms.addField(req.platformAdmin!.id, sectionId, body);
  }

  @Post('sections/:sectionId/fields/reorder') reorderFields(
    @Req() req: PlatformAdminRequest,
    @Param('sectionId', new ParseUUIDPipe()) sectionId: string,
    @Body() body: ReorderDto,
  ) {
    return this.forms.reorderFields(req.platformAdmin!.id, sectionId, body);
  }

  @Patch('fields/:fieldId') updateField(
    @Req() req: PlatformAdminRequest,
    @Param('fieldId', new ParseUUIDPipe()) fieldId: string,
    @Body() body: FieldUpdateDto,
  ) {
    return this.forms.updateField(req.platformAdmin!.id, fieldId, body);
  }

  @Delete('fields/:fieldId') removeField(
    @Req() req: PlatformAdminRequest,
    @Param('fieldId', new ParseUUIDPipe()) fieldId: string,
    @Body() body: DeleteFormDto,
  ) {
    return this.forms.removeField(req.platformAdmin!.id, fieldId, body);
  }
}
