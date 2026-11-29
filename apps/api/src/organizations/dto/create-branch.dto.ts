import { IsOptional, IsString, IsUUID, Length, MaxLength, Matches } from 'class-validator';

export class CreateBranchDto {
  @IsUUID() villageId!: string;
  @IsString() @Length(2, 160) name!: string;
  @IsString() @Length(3, 300) addressLine!: string;
  @IsOptional() @IsString() @MaxLength(500) directions?: string;
  @IsOptional() @IsString() @Matches(/^\\+?[0-9]{7,20}$/) phone?: string;
}
