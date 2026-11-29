import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class CreateScheduleRuleDto {
  @IsInt() @Min(0) @Max(6) weekday!: number; // 0=Sunday ... 6=Saturday
  @IsString() @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) startTime!: string;
  @IsString() @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) endTime!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) effectiveFrom!: string;
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) effectiveTo?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
