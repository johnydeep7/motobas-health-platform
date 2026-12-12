import { IsOptional, IsString, IsUUID, Length, MaxLength, Matches } from 'class-validator';
import { PHONE_INPUT } from '../../common/phone-input';

export class CreateBranchDto {
  @IsUUID() villageId!: string;
  @IsString() @Length(2, 160) name!: string;
  @IsString() @Length(3, 300) addressLine!: string;
  @IsOptional() @IsString() @MaxLength(500) directions?: string;
  @IsOptional() @IsString() @Matches(PHONE_INPUT) phone?: string;
}
