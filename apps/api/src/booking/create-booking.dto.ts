import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsString, Length, Matches, MaxLength, IsUUID } from 'class-validator';

export enum PublicBookingMode { DIRECT = 'DIRECT', REQUEST = 'REQUEST' }

export enum PublicPaymentMethod { CASH_AT_CLINIC = 'CASH_AT_CLINIC', ONLINE = 'ONLINE' }

export class CreateBookingDto {
  @IsOptional() @IsEnum(PublicPaymentMethod) paymentMethod?: PublicPaymentMethod;
  @IsUUID() branchServiceId!: string;
  @IsEnum(PublicBookingMode) mode!: PublicBookingMode;
  @IsString() @Length(2, 120) @Matches(/\S/) patientName!: string;
  @IsString() @Matches(/^\+?[0-9]{8,15}$/) patientPhone!: string;
  @IsOptional() @IsString() @Length(16, 128) idempotencyKey?: string;
  // Apps send an empty string when phone verification is switched off; treat it as "not provided".
  @Transform(({ value }) => (value === '' || value === null ? undefined : value))
  @IsOptional() @IsString() @Length(32, 100) verificationToken?: string;
  @IsOptional() @IsUUID() slotId?: string;
  @IsOptional() @IsDateString() preferredStartAt?: string;
  @IsOptional() @IsString() @MaxLength(300) operationalNote?: string;
}

export class StaffCreateBookingDto {
  @IsUUID() branchServiceId!: string;
  @IsUUID() slotId!: string;
  @IsString() @Length(2, 120) @Matches(/\S/) patientName!: string;
  @IsString() @Matches(/^\+?[0-9]{8,15}$/) patientPhone!: string;
  @IsOptional() @IsString() @Length(16, 128) idempotencyKey?: string;
}
