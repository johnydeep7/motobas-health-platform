import { IsArray, IsOptional, IsString, IsUUID, Length, MaxLength, ArrayMaxSize } from 'class-validator';

export class CreateDoctorDto {
  @IsString() @Length(2, 160) fullName!: string;
  @IsOptional() @IsString() @MaxLength(1500) professionalBio?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('4', { each: true }) specialtyIds?: string[];
}
