import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

const AUDIENCES = ['WEB', 'APP', 'BOTH'] as const;
const STYLES = ['BAR', 'MODAL'] as const;
const TRIGGERS = ['PAGE_LOAD', 'AFTER_BOOKING'] as const;

/** An empty string means "no value", so the admin panel can clear a field it sent before. */
const blankToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? undefined : value);
/**
 * On an edit, an empty field is a decision, not a missing value: the panel sends '' when he deletes the button or
 * clears a date, and that has to clear it on the row. Creating keeps `blankToUndefined`, where '' simply means none.
 */
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);

/**
 * A button link is only ever rendered as an href, so only the two schemes a real download link uses are accepted.
 * `javascript:` and `data:` are refused here rather than being filtered at render time, so nothing unsafe is stored.
 */
export const BUTTON_URL_PATTERN = /^https?:\/\/[^\s<>"']{4,}$/i;

export class AnnouncementCreateDto {
  @IsString() @Length(2, 500) bodyAr!: string;
  @IsOptional() @IsIn(AUDIENCES as unknown as string[]) audience?: (typeof AUDIENCES)[number];
  @IsOptional() @IsIn(STYLES as unknown as string[]) style?: (typeof STYLES)[number];
  /** PAGE_LOAD shows it as the page opens; AFTER_BOOKING waits until the visitor has booked, on a phone only. */
  @IsOptional() @IsIn(TRIGGERS as unknown as string[]) trigger?: (typeof TRIGGERS)[number];
  @IsOptional() @Transform(blankToUndefined) @IsString() @MaxLength(60) buttonLabel?: string;
  @IsOptional()
  @Transform(blankToUndefined)
  @IsString()
  @MaxLength(500)
  @Matches(BUTTON_URL_PATTERN, { message: 'buttonUrl must be an http(s) link' })
  buttonUrl?: string;
  @IsOptional() @Transform(blankToUndefined) @IsDateString() startsAt?: string;
  @IsOptional() @Transform(blankToUndefined) @IsDateString() endsAt?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() dismissible?: boolean;
}

export class AnnouncementUpdateDto {
  @IsOptional() @IsString() @Length(2, 500) bodyAr?: string;
  @IsOptional() @IsIn(AUDIENCES as unknown as string[]) audience?: (typeof AUDIENCES)[number];
  @IsOptional() @IsIn(STYLES as unknown as string[]) style?: (typeof STYLES)[number];
  @IsOptional() @IsIn(TRIGGERS as unknown as string[]) trigger?: (typeof TRIGGERS)[number];
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(60) buttonLabel?: string | null;
  @IsOptional()
  @Transform(blankToNull)
  @IsString()
  @MaxLength(500)
  @Matches(BUTTON_URL_PATTERN, { message: 'buttonUrl must be an http(s) link' })
  buttonUrl?: string | null;
  @IsOptional() @Transform(blankToNull) @IsDateString() startsAt?: string | null;
  @IsOptional() @Transform(blankToNull) @IsDateString() endsAt?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() dismissible?: boolean;
}

/** The one switch in the list: on or off, with the reason kept in the audit log like every other admin action. */
export class AnnouncementActiveDto {
  @IsBoolean() active!: boolean;
  @IsOptional() @IsString() @Length(3, 500) reason?: string;
}

export class AnnouncementDeleteDto {
  @IsString() @Length(5, 500) reason!: string;
  @IsString() @Length(1, 500) confirmName!: string;
}
