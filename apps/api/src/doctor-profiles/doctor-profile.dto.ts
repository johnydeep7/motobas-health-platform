import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const MAX_DOCTOR_PHOTO_BYTES = 150_000;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class CredentialDto {
  @IsIn(['CERTIFICATE', 'LICENSE']) kind!: 'CERTIFICATE' | 'LICENSE';
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(160) title!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(160) issuer!: string;
  @IsInt() @Min(1900) @Max(new Date().getUTCFullYear()) year!: number;
  @IsBoolean() isVisible!: boolean;
}

class SectionDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) heading!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(1500) body!: string;
  @IsBoolean() isVisible!: boolean;
}

class PortraitDto {
  @IsString() @MaxLength(200_000) data!: string;
  @IsIn(['image/jpeg', 'image/png', 'image/webp']) mimeType!: string;
}

/** Save the editor as one unit. An omitted photo is unchanged; null removes the upload. */
export class DoctorPublicProfileDto {
  @IsBoolean() published!: boolean;
  @Transform(trim) @IsString() @MaxLength(1500) publicBio!: string;
  @ValidateIf((_, value) => value !== null) @IsInt() @Min(0) @Max(80) yearsExperience!: number | null;
  @IsArray() @ArrayMaxSize(10) @IsUUID(undefined, { each: true }) specialtyIds!: string[];
  @IsArray()
  @ArrayMaxSize(15)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CredentialDto)
  credentials!: CredentialDto[];
  @IsArray() @ArrayMaxSize(12) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => SectionDto) sections!: SectionDto[];
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => PortraitDto)
  photo?: PortraitDto | null;
}
