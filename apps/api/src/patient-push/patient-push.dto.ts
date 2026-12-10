import { Transform, Type } from 'class-transformer';
import { IsString, Length, Matches, ValidateNested } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A push service address is always https; anything else is not a browser subscription. */
export const HTTPS_URL = /^https:\/\/[^\s]{8,480}$/;

export class PushKeysDto {
  /** The browser's public key for this subscription (base64url). */
  @Transform(trimmed) @IsString() @Length(20, 200) p256dh!: string;
  /** The shared auth secret for this subscription (base64url). */
  @Transform(trimmed) @IsString() @Length(8, 100) auth!: string;
}

export class PushSubscriptionDto {
  @Transform(trimmed) @IsString() @Length(12, 500) @Matches(HTTPS_URL, { message: 'عنوان الإشعارات مش صحيح.' }) endpoint!: string;
  @ValidateNested() @Type(() => PushKeysDto) keys!: PushKeysDto;
}

/**
 * The booking's own management token, the same secret the manage page uses, proves the caller is the patient who made
 * the booking. There is no patient account here and no phone check: the token is what the confirmation screen hands out.
 */
export class SubscribePatientPushDto {
  @Transform(trimmed) @IsString() @Length(10, 20) publicReference!: string;
  @Transform(trimmed) @IsString() @Length(32, 100) manageToken!: string;
  @ValidateNested() @Type(() => PushSubscriptionDto) subscription!: PushSubscriptionDto;
}

export class UnsubscribePatientPushDto {
  @Transform(trimmed) @IsString() @Length(10, 20) publicReference!: string;
  @Transform(trimmed) @IsString() @Length(32, 100) manageToken!: string;
  @Transform(trimmed) @IsString() @Length(12, 500) @Matches(HTTPS_URL, { message: 'عنوان الإشعارات مش صحيح.' }) endpoint!: string;
}
