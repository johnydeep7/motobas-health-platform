import { IsString, Length, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString() @Length(3, 254) identifier!: string;
  @IsString() @Length(10, 200) password!: string;
}

export class RefreshDto {
  @IsString() @Length(40, 200) refreshToken!: string;
}

export class ChangePasswordDto {
  @IsString() @Length(1, 200) currentPassword!: string;
  /** Length is judged by the shared password policy in the service, so the refusal carries the rule in Arabic. */
  @IsString() @MaxLength(200) newPassword!: string;
}
