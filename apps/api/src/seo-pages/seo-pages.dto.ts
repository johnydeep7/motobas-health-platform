import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * The shape of a page key: the kind of page, then what it is about.
 *
 * `specialty:dental` is «أطباء الأسنان» across the whole area; `specialty-village:dental:مطوبس` is the same specialty
 * inside one village. The key is built by the site from the directory's own taxonomy and sent back untouched, so this
 * pattern is the guard against a key that would never match a real page — a typo stored forever, editing nothing.
 */
export const PAGE_KEY = /^(specialty:[a-z0-9][a-z0-9-]{0,59}|specialty-village:[a-z0-9][a-z0-9-]{0,59}:[^\s:][^\n]{0,59})$/;

/**
 * One page's words, as the panel sends them.
 *
 * Every field is optional and an empty string means «use the words the code writes», not «show nothing»: a title nobody
 * typed must not become a page with no title in Google. The lengths are the ones Google reads without cutting: about 60
 * characters of title and 160 of description, with room for the ones that run longer.
 */
export class UpdateSeoPageDto {
  @Transform(trimmed) @IsString() @Matches(PAGE_KEY, { message: 'مفتاح الصفحة مش معروف.' }) pageKey!: string;

  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 120) titleAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 320) descriptionAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 300) keywordsAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 120) headingAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @Length(0, 900) introAr?: string;
  @IsOptional() @IsBoolean() isIndexable?: boolean;
}
