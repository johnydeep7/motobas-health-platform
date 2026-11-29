import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class AdminLoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(12, 200) password!: string;
}
