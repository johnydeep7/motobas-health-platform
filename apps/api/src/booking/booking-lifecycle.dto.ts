import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class ConfirmBookingDto {
  @IsUUID()
  slotId!: string;
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CancelBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RescheduleBookingDto {
  @IsUUID()
  slotId!: string;
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class PublicManageBookingDto {
  @IsString()
  @MinLength(10)
  @MaxLength(20)
  publicReference!: string;
  @IsString()
  @MinLength(32)
  @MaxLength(100)
  manageToken!: string;
}

export class PublicRescheduleBookingDto extends PublicManageBookingDto {
  @IsUUID()
  slotId!: string;
}

export class PublicCancelBookingDto extends PublicManageBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
