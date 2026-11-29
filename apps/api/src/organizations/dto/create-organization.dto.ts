import { IsEnum, IsString, Length } from 'class-validator';
import { OrganizationType } from '../../generated/prisma/client';

export class CreateOrganizationDto {
  @IsString() @Length(2, 180) name!: string;
  @IsEnum(OrganizationType) type!: OrganizationType;
}
