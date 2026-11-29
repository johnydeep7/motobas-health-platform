import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateScheduleExceptionDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsBoolean() isClosed!: boolean;
  @IsOptional() @IsString() @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) startTime?: string;
  @IsOptional() @IsString() @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) endTime?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
