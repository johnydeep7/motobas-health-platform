import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** A six-digit hex, with or without the #, in either case. The panel's colour picker always sends one. */
export const HEX = /^#?[0-9a-fA-F]{6}$/;

/**
 * One save from «تحكم الموقع». A field he leaves out is left as it was; an empty string clears it back to the value the
 * site ships with. The colours are checked for shape here and for readability in the service, where the message can
 * name the ratio he needs.
 */
export class UpdateSiteAppearanceDto {
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  brandColor?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  brandDarkColor?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  accentColor?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  pageColor?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  bandColor?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  gradientStart?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @ValidateIf((_, v) => v !== '' && v != null)
  @IsString()
  @Matches(HEX, { message: 'اللون لازم يكون بالشكل #0F6B66.' })
  gradientEnd?: string | null;
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 500)
  @ValidateIf((_, v) => v !== '' && v != null)
  @Matches(/^https:\/\/[^\s]+$/i, { message: 'رابط الشعار لازم يبدأ بـ https://' })
  logoUrl?: string | null;
}
