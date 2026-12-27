import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { ATTACHMENT_KINDS, MAX_ATTACHMENT_BASE64, type AttachmentKindValue } from './attachments.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One file as the clinic's screen sends it: base64 of the bytes, the type the browser claimed, and the name it had. */
export class UploadVisitAttachmentDto {
  @Transform(trimmed) @IsString() @MinLength(100) @MaxLength(MAX_ATTACHMENT_BASE64) data!: string;
  @Transform(trimmed)
  @IsString()
  @Matches(/^(image\/jpeg|image\/png|image\/webp|application\/pdf)$/, { message: 'نوع الملف مش مسموح.' })
  mimeType!: string;
  @Transform(trimmed) @IsString() @Length(1, 180) fileName!: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(120) titleAr?: string | null;
  @IsOptional() @IsIn(ATTACHMENT_KINDS as unknown as string[]) kind?: AttachmentKindValue;
  /** The desk or the doctor heard the patient agree to the files being kept. Recorded as an attested consent. */
  @IsOptional() @IsBoolean() patientConsented?: boolean;
}

export class DeleteVisitAttachmentDto {
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) reason?: string | null;
}

/** The booking's own management code, the same secret the manage page uses. There is no patient account here. */
export class ManagedAttachmentDto {
  @Transform(trimmed) @IsString() @Length(10, 20) publicReference!: string;
  @Transform(trimmed) @IsString() @Length(32, 100) manageToken!: string;
}

export class ManagedAttachmentFileDto extends ManagedAttachmentDto {
  @IsUUID() attachmentId!: string;
}

export class ManagedAttachmentConsentDto extends ManagedAttachmentDto {
  @IsIn(['STORE', 'SHARE']) purpose!: 'STORE' | 'SHARE';
  /** SHARE only: the clinic the patient allows. */
  @IsOptional() @IsUUID() organizationId?: string;
  @IsBoolean() accept!: boolean;
}

export class ManagedClinicSearchDto extends ManagedAttachmentDto {
  @Transform(trimmed) @IsOptional() @IsString() @MaxLength(80) q?: string;
}
