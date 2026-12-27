import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** What the doctor's screen sends: the interval in days, or null to take the reminder off the visit. */
export class SetFollowUpDto {
  @IsOptional()
  @ValidateIf((o: SetFollowUpDto) => o.intervalDays !== null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  intervalDays?: number | null;

  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) noteAr?: string | null;
}

/** What the owner writes in the panel: the default, the range and the sentence the patient reads. */
export class FollowUpSettingsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) defaultIntervalDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) minIntervalDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) maxIntervalDays?: number;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(120) titleAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) bodyAr?: string;
}

export class AdminFollowUpUpdateDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) intervalDays?: number;
  @IsOptional() @IsBoolean() cancel?: boolean;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) reason?: string | null;
}

export class FollowUpQueryDto {
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(20) status?: string;
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

/** The booking's own management code: the patient reads and cancels their reminder with the pair they already hold. */
export class ManagedFollowUpDto {
  @Transform(trimmed) @IsString() @MaxLength(24) publicReference!: string;
  @Transform(trimmed) @IsString() @MaxLength(120) manageToken!: string;
}
