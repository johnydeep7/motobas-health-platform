import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class AdminLoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(12, 200) password!: string;
}

/** Step two of the sign-in: the challenge the password step returned, plus the code from the authenticator app. */
export class AdminTotpLoginDto {
  @IsString() @Length(32, 200) challenge!: string;
  /** Six digits, or one recovery code. The service decides which by shape. */
  @IsString() @Length(6, 32) code!: string;
}

/** A code the administrator types in the panel, to turn the factor on, off, or to reissue recovery codes. */
export class TotpCodeDto {
  @IsString() @Length(6, 32) code!: string;
}
