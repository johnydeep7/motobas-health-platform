import { BookingMode } from '../../generated/prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';

export class CreateBranchServiceDto {
  @IsOptional() @IsUUID() medicalServiceId?: string;
  @IsOptional() @IsString() @Length(2, 180) serviceName?: string;
  @IsOptional() @IsUUID() doctorId?: string;
  /** Omitted means the facility's policy: «تلقائي» books directly, everything else waits for the clinic. */
  @IsOptional() @IsEnum(BookingMode) bookingMode?: BookingMode;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsBoolean() homeCollectionAvailable?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) preparationInstructions?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price?: number;
}

export class UpdateBranchServiceDto {
  @IsOptional() @IsEnum(BookingMode) bookingMode?: BookingMode;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price?: number;
}
