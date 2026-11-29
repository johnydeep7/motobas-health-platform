import { IsBoolean, IsString, Length } from 'class-validator';

export class ActivationDto {
  @IsBoolean() active!: boolean;
  @IsString() @Length(5, 500) reason!: string;
}
