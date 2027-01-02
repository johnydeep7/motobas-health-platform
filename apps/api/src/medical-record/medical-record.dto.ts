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
  MaxLength,
  MinLength,
} from 'class-validator';
import { MEDICAL_FIELD_TYPES, type MedicalFieldType } from './medical-record.service';

/**
 * What the owner sends about one question in the patient's medical file, and what the patient sends back.
 *
 * The bounds are here as well as in the service, because these rows decide what a person is asked about their own
 * health: a label nobody can read, a list of two hundred choices or a text box that takes a megabyte is a screen that
 * fails in the patient's hands, not in the panel.
 */
export class CreateMedicalFieldDto {
  @IsString() @MinLength(2) @MaxLength(120) labelAr!: string;
  @IsIn(MEDICAL_FIELD_TYPES) fieldType!: MedicalFieldType;
  /** The choices of a SELECT, and ignored on every other shape. */
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(60, { each: true }) options?: string[];
  @IsOptional() @IsString() @MaxLength(300) helpAr?: string | null;
}

export class UpdateMedicalFieldDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) labelAr?: string;
  @IsOptional() @IsIn(MEDICAL_FIELD_TYPES) fieldType?: MedicalFieldType;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(60, { each: true }) options?: string[];
  @IsOptional() @IsString() @MaxLength(300) helpAr?: string | null;
  /** Hiding keeps the answers already written; the question simply stops being asked. */
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** The whole list in the order he moved it into. Ids he left out keep their place at the end. */
export class ReorderMedicalFieldsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @IsUUID('4', { each: true }) ids!: string[];
}

/**
 * What the patient's own page sends: field key to answer. An empty string clears that one answer; a key the owner has
 * since hidden or deleted is ignored rather than refused, so a slow save never costs the other fields.
 */
export class SaveMedicalRecordDto {
  /** `{ "blood_type": "O+", "allergies": "بنسلين" }` */
  @IsObject() values!: Record<string, string>;
}
