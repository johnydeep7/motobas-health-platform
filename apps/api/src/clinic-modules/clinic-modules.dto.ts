import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

/**
 * What the clinic sends about its own modules. Every field is bounded here and checked again in the service, because a
 * number that arrives from a phone can be a negative stock count or a price nobody meant.
 */
export class MaterialDto {
  @IsString() @MinLength(2) @MaxLength(160) nameAr!: string;
  @IsOptional() @IsString() @MaxLength(40) unitAr?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) quantity?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) minQuantity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) unitCost?: number | null;
}

export class MaterialUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(40) unitAr?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) quantity?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) minQuantity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) unitCost?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UseMaterialDto {
  @IsInt() @Min(1) @Max(100_000) quantity!: number;
}

export class TemplateDto {
  @IsString() @MinLength(2) @MaxLength(160) nameAr!: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) defaultPrice?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) materialCost?: number | null;
  @IsOptional() @IsString() @MaxLength(500) notesAr?: string | null;
}

export class TemplateUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) nameAr?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) defaultPrice?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) materialCost?: number | null;
  @IsOptional() @IsString() @MaxLength(500) notesAr?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class DentalCaseDto {
  @IsString() @MinLength(2) @MaxLength(160) procedureAr!: string;
  @IsOptional() @IsUUID() templateId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) patientLabel?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) materialCost?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) labCost?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) otherCost?: number;
  @IsOptional() @IsString() @MaxLength(500) notesAr?: string | null;
  @IsOptional() @IsUUID() bookingId?: string | null;
}

export class DentalCaseUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) procedureAr?: string;
  @IsOptional() @IsString() @MaxLength(120) patientLabel?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) materialCost?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) labCost?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) otherCost?: number;
  @IsOptional() @IsIn(['OPEN', 'CLOSED']) status?: 'OPEN' | 'CLOSED';
  @IsOptional() @IsString() @MaxLength(500) notesAr?: string | null;
}

export class PackageDto {
  @IsString() @MinLength(2) @MaxLength(160) nameAr!: string;
  @IsInt() @Min(1) @Max(400) sessionsCount!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number | null;
}

export class PackageUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) nameAr?: string;
  @IsOptional() @IsInt() @Min(1) @Max(400) sessionsCount?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class PlanDto {
  @IsString() @MinLength(2) @MaxLength(120) patientLabel!: string;
  @IsInt() @Min(1) @Max(400) totalSessions!: number;
  @IsOptional() @IsUUID() packageId?: string | null;
  @IsOptional() @IsString() @MaxLength(200) diagnosisAr?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsString() @MaxLength(800) notesAr?: string | null;
  @IsOptional() @IsUUID() bookingId?: string | null;
}

export class PlanUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) patientLabel?: string;
  @IsOptional() @IsString() @MaxLength(200) diagnosisAr?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(400) totalSessions?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsIn(['ACTIVE', 'DONE', 'STOPPED']) status?: 'ACTIVE' | 'DONE' | 'STOPPED';
  @IsOptional() @IsString() @MaxLength(800) notesAr?: string | null;
}

export class SessionDto {
  @IsOptional() @IsString() @MaxLength(40) scheduledAt?: string | null;
  @IsOptional() @IsString() @MaxLength(500) noteAr?: string | null;
}

export class SessionMarkDto {
  @IsBoolean() attended!: boolean;
  @IsOptional() @IsString() @MaxLength(500) noteAr?: string | null;
}
