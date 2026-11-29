import { BookingMode } from '../../generated/prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class CreateBranchServiceDto {
  @IsUUID() medicalServiceId!: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsEnum(BookingMode) bookingMode!: BookingMode;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsBoolean() homeCollectionAvailable?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) preparationInstructions?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price?: number;
}
