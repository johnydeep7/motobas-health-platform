import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';

/** A clinic owner or manager adds one person to the team. */
export class CreateMemberDto {
  @IsEmail() @MaxLength(254) email!: string;
  /** Needed only when this email has no account yet. */
  @IsOptional() @IsString() @Length(2, 120) displayName?: string;
  /** OWNER is deliberately absent: ownership is not handed out or taken away from this screen. */
  @IsIn(['MANAGER', 'DOCTOR', 'RECEPTION', 'STAFF']) role!: 'MANAGER' | 'DOCTOR' | 'RECEPTION' | 'STAFF';
  /** Leave empty for a person who works across all the clinic's branches. */
  @IsOptional() @IsUUID() branchId?: string;
  /** Only for a new account: the temporary password the owner hands over in person. */
  @IsOptional() @IsString() @Length(12, 72) temporaryPassword?: string;
}
