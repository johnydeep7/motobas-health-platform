import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PHONE_INPUT } from '../common/phone-input';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HTTPS = /^https:\/\/[^\s]+$/i;

/** The kinds of place the platform knows, the same list the admin panel offers. */
export const SUBMISSION_TYPES = [
  'CLINIC',
  'INDIVIDUAL_PRACTICE',
  'LABORATORY',
  'RADIOLOGY',
  'PHARMACY',
  'HOSPITAL',
  'MEDICAL_COMPLEX',
  'OPTICS',
  'MEDICAL_SUPPLIES',
] as const;

/** One opening-hours block, e.g. Sunday 10:00-14:00. A day may have more than one block. */
export class SubmissionHourDto {
  @IsInt() @Min(0) @Max(6) weekday!: number;
  @Matches(HHMM, { message: 'opensAt must be HH:MM' }) opensAt!: string;
  @Matches(HHMM, { message: 'closesAt must be HH:MM' }) closesAt!: string;
}

/** What a facility says about itself. Every field is optional: the facility proposes only what it wants to change. */
export class SubmissionOrganizationDto {
  @IsOptional() @IsString() @Length(2, 180) name?: string;
  @IsOptional() @IsIn(SUBMISSION_TYPES as unknown as string[]) type?: (typeof SUBMISSION_TYPES)[number];
  @IsOptional() @IsString() @MaxLength(1200) description?: string | null;
  @IsOptional() @IsString() @MaxLength(500) @Matches(HTTPS, { message: 'logoUrl must be an https link' }) logoUrl?: string | null;
}

export class SubmissionBranchDto {
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @IsOptional() @IsString() @Length(2, 300) addressLine?: string;
  @IsOptional() @IsString() @Matches(PHONE_INPUT, { message: 'phone must be digits, spaces or + only' }) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(500) directions?: string | null;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number | null;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(21) @ValidateNested({ each: true }) @Type(() => SubmissionHourDto) hours?: SubmissionHourDto[];
}

/** One service the facility proposes: an existing one by id, or a new one by name. */
export class SubmissionServiceDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsString() @Length(2, 180) nameAr?: string;
  @IsOptional() @IsIn(['CONSULTATION', 'LAB_TEST', 'RADIOLOGY_EXAM', 'OTHER']) category?:
    'CONSULTATION' | 'LAB_TEST' | 'RADIOLOGY_EXAM' | 'OTHER';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** The whole submission: the facility's own fields, and the services it wants published. */
export class FacilitySubmissionDto {
  @IsOptional() @ValidateNested() @Type(() => SubmissionOrganizationDto) organization?: SubmissionOrganizationDto;
  @IsOptional() @ValidateNested() @Type(() => SubmissionBranchDto) branch?: SubmissionBranchDto;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => SubmissionServiceDto)
  services?: SubmissionServiceDto[];
  /** A line from the facility to the owner, e.g. "المواعيد اتغيرت من أول الشهر". */
  @IsOptional() @IsString() @MaxLength(600) note?: string;
}

/** The owner correcting a submission before approving it: the same shape, plus why he changed it. */

export class SubmissionDecisionDto {
  @IsOptional() @IsString() @Length(3, 500) reason?: string;
}
