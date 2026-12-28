import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SPECIALTY_FIELD_TYPES, SpecialtyFieldType } from './specialty-form-templates';

/**
 * What the owner sends about a visit form. Every bound is here as well as in the service, because these rows decide what
 * a doctor sees at a patient's bedside: a label nobody can read or a list of four hundred choices is a screen that
 * fails in the room, not in the panel.
 */
export class CreateFormDto {
  @IsUUID() specialtyId!: string;
}

/** «ابدأ من قالب»: the template is named by its stable key, never by its Arabic name. */
export class ApplyTemplateDto {
  @IsUUID() specialtyId!: string;
  @IsString() @Length(2, 40) templateKey!: string;
}

export class FormSwitchDto {
  @IsBoolean() isEnabled!: boolean;
  /** Why he closed it, when he wants the reason in the log. Optional: a switch is his to flip. */
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class SectionDto {
  @IsString() @MinLength(2) @MaxLength(120) titleAr!: string;
}

export class SectionUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) titleAr?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** Whether the section holds a list of rows — pregnancy visits, one row per twin — instead of one set of answers. */
  @IsOptional() @IsBoolean() isRepeatable?: boolean;
}

export class FieldDto {
  @IsString() @MinLength(2) @MaxLength(120) labelAr!: string;
  @IsIn(SPECIALTY_FIELD_TYPES) type!: SpecialtyFieldType;
  @IsOptional() @IsString() @MaxLength(30) unitAr?: string | null;
  /** The choices of a SELECT, and the states of a TOOTH_MAP. Ignored on the other shapes. */
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(60, { each: true }) options?: string[];
  @IsOptional() @IsString() @MaxLength(300) helpAr?: string | null;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  /** DERIVED only: the rule and the field it reads. Ignored on every other shape. */
  @IsOptional() @IsString() @MaxLength(40) ruleKey?: string | null;
  @IsOptional() @IsString() @MaxLength(40) sourceFieldKey?: string | null;
}

export class FieldUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) labelAr?: string;
  @IsOptional() @IsString() @MaxLength(30) unitAr?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(60, { each: true }) options?: string[];
  @IsOptional() @IsString() @MaxLength(300) helpAr?: string | null;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(40) ruleKey?: string | null;
  @IsOptional() @IsString() @MaxLength(40) sourceFieldKey?: string | null;
}

/** The whole list in the order he dragged it into. Ids he left out keep their place at the end. */
export class ReorderDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids!: string[];
}

export class DeleteFormDto {
  @IsString() @Length(5, 500) reason!: string;
  @IsString() @Length(1, 120) confirmName!: string;
}

/**
 * What the doctor sends back from one visit: field key to answer. The values are checked against the field's own shape
 * in the service, because a number that arrives from a phone can be a negative weight or a sentence.
 */
export class SaveVisitFormDto {
  /** `{ "f1": 12.5, "f2": "تسوس", "f3": true, "f4": { "11": "تسوس" } }` */
  @IsObject() answers!: Record<string, unknown>;
}

/** A bound on the whole payload, so one call cannot write a megabyte into a booking. */
export const MAX_VISIT_FORM_ANSWERS = 120;
export const MAX_ANSWER_TEXT = 500;
export const MAX_ANSWER_NUMBER = 1_000_000_000;
export const MIN_ANSWER_NUMBER = -1_000_000_000;
export const MAX_SECTIONS = 40;
export const MAX_FIELDS_PER_SECTION = 60;
/** The most rows one repeating section may hold: a pregnancy has dozens of visits, never thousands. */
export const MAX_REPEAT_ROWS = 50;
