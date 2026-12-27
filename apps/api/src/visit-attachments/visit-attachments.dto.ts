import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, MinLength } from 'class-validator';
import { ATTACHMENT_KINDS, MAX_ATTACHMENT_BASE64, type AttachmentKindValue } from './attachments.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One file as the clinic's screen sends it: base64 of the bytes, the name it had, and what the clinic calls it. */
export class UploadVisitAttachmentDto {
  @Transform(trimmed) @IsString() @MinLength(100) @MaxLength(MAX_ATTACHMENT_BASE64) data!: string;
  @Transform(trimmed) @IsString() @Length(1, 180) fileName!: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(120) titleAr?: string | null;
  @IsOptional() @IsIn(ATTACHMENT_KINDS as unknown as string[]) kind?: AttachmentKindValue;
  /**
   * The desk or the doctor heard the patient agree to the files being kept. Recorded as an attested consent, with the
   * staff member's own id, when the visit has no consent yet. Without it and without an existing consent, nothing is
   * stored.
   */
  @IsOptional() @IsBoolean() patientConsented?: boolean;
}

export class DeleteVisitAttachmentDto {
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) reason?: string | null;
}

/** The booking's own management code, the same secret the manage page uses. There is no patient account here. */
export class ManagedAttachmentsDto {
  @Transform(trimmed) @IsString() @Length(6, 24) publicReference!: string;
  @Transform(trimmed) @IsString() @Length(20, 120) manageToken!: string;
}

export class ManagedAttachmentFileDto extends ManagedAttachmentsDto {
  @IsUUID() attachmentId!: string;
}
