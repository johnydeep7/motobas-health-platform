import { IsString, Matches } from 'class-validator';

export class GenerateSlotsDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) fromDate!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) toDate!: string;
}
