import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, Length, Matches, ValidateIf, ValidateNested } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** An address a visitor can write to, or null to take the line off the page. */
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** What he types for a visitor: 01012345678, 0102 345 6789, +20 100 000 0000. Nothing else is accepted. */
export const DIALABLE = /^\+?[0-9][0-9\s-]{5,19}$/;
/** WhatsApp needs the international number, digits only, so the wa.me link is always valid. */
export const WA_DIGITS = /^[0-9]{8,15}$/;

/** One line he adds himself: a second address, a support link, a Telegram handle. */
export class ContactLineDto {
  @Transform(trimmed) @IsString() @Length(1, 40) label!: string;
  @Transform(trimmed) @IsString() @Length(1, 160) value!: string;
}

/**
 * One way to reach him, as the panel sends it. The format of the value depends on the type, so it is checked in the
 * service, where the message can name the field in his words; here only the shape is checked.
 */
export class ContactChannelDto {
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 40) id?: string;
  @Transform(trimmed) @IsString() @Length(1, 20) type!: string;
  @Transform(trimmed) @IsString() @Length(1, 40) label!: string;
  @Transform(trimmed) @IsString() @Length(1, 200) value!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

/**
 * Everything the owner can change about how visitors reach him, in one save.
 *
 * A field he sends as an empty string or null is cleared and stops rendering; a field he leaves out of the request is
 * left as it was. That way the panel can save one line without wiping the others.
 */
export class UpdateSiteContactDto {
  // An empty string is how the panel clears a field, so the format is only checked when there is something to check.
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 254)
  @ValidateIf((_, v) => v !== '' && v != null)
  @Matches(EMAIL, { message: 'البريد الإلكتروني مش صحيح.' })
  publicEmail?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 30)
  @ValidateIf((_, v) => v !== '' && v != null)
  @Matches(DIALABLE, { message: 'رقم التليفون مش صحيح. اكتبه زي 01012345678.' })
  publicPhone?: string | null;
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 30) publicWhatsapp?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => ContactLineDto) extraLines?: ContactLineDto[];
  /** The whole list, in order. A channel he switches off stays in the list so he can switch it back on. */
  @IsOptional() @IsArray() @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => ContactChannelDto) channels?: ContactChannelDto[];
}
