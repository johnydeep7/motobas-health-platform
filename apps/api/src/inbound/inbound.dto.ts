import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export const CONTACT_TOPICS = ['BOOKING', 'CLINIC_ACCOUNT', 'DIRECTORY_DATA', 'PAYMENT', 'OTHER'] as const;
export const PARTNER_TYPES = ['CLINIC', 'LAB', 'PHARMACY', 'RADIOLOGY', 'MARKETING', 'OTHER'] as const;
export const INBOUND_STATUSES = ['NEW', 'READ', 'ANSWERED', 'CLOSED', 'SPAM', 'ARCHIVED'] as const;

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * What the two public forms send. Both forms post the same shape, so one service stores them and one inbox reads
 * them; `kind` decides which fields matter.
 *
 * `honeypot` and `elapsedMs` are the spam checks the site can run for free, with nothing to buy and nothing for a
 * visitor to solve: a hidden field a person never sees, and how long the form was on screen before it was sent.
 */
export class InboundSubmissionDto {
  @Transform(trimmed) @IsString() @Length(2, 80) name!: string;
  @Transform(trimmed) @IsString() @Length(6, 24) phone!: string;
  @Transform(trimmed) @IsString() @Length(4, 2000) message!: string;

  /** The contact form's "what do you need?" choice. */
  @IsOptional() @IsIn(CONTACT_TOPICS as unknown as string[]) topic?: (typeof CONTACT_TOPICS)[number];

  /** The partner form's "what kind of partner are you?" choice. */
  @IsOptional() @IsIn(PARTNER_TYPES as unknown as string[]) partnerType?: (typeof PARTNER_TYPES)[number];

  /** Partner only: the city or village they work in. */
  @IsOptional() @Transform(trimmed) @IsString() @Length(2, 80) city?: string;

  /** Hidden from people and from screen readers; a bot fills it in and is stored as spam. */
  @IsOptional() @IsString() @MaxLength(200) honeypot?: string;

  /** Milliseconds between the form appearing and being sent. A person needs a few seconds; a script needs none. */
  @IsOptional() @IsInt() @Min(0) @Max(86_400_000) elapsedMs?: number;

  /** The visitor agreed their message may be stored and answered. Required, and the panel shows it as given. */
  @IsBoolean() consent!: boolean;
}

/** He moves a message through the inbox: read it, answer it, close it, or mark it as spam. */
export class InboundStatusDto {
  @IsIn(INBOUND_STATUSES as unknown as string[]) status!: (typeof INBOUND_STATUSES)[number];
  @IsOptional() @Transform(trimmed) @IsString() @Length(2, 1000) note?: string;
}

/**
 * Deleting a message for good, because the person asked for it. The tracking number has to be typed: a click is too
 * easy a way to destroy the only copy of somebody's request, and there is no undo.
 */
export class InboundDeleteDto {
  @Transform(trimmed) @IsString() @Length(4, 40) confirmReference!: string;
  @IsOptional() @Transform(trimmed) @IsString() @Length(2, 500) reason?: string;
}

/** A note he writes without changing the status, e.g. "اتصلت ومردش، هجرّب بكرة". */
export class InboundNoteDto {
  @Transform(trimmed) @IsString() @Length(1, 1000) note!: string;
}
