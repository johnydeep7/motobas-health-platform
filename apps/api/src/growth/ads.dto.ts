import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** A calendar day an ad runs from or to: YYYY-MM-DD, the same shape the offers use. */
const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** An ad can only point somewhere a browser can follow, and never at a script. */
const LINK = /^https?:\/\/[^\s]+$/i;

/**
 * One image, already shrunk by the browser that uploaded it. The wide one is what a desktop shows; the small one is
 * the same picture at phone width, so a phone on a slow connection never downloads the wide file.
 */
export class AdImageDto {
  @IsString() @MinLength(100) @MaxLength(2_800_000) data!: string;
  @IsString() @Matches(/^image\/(jpeg|png|webp)$/, { message: 'mimeType must be image/jpeg, image/png or image/webp' }) mimeType!: string;
  @IsInt() @Min(1) @Max(8000) width!: number;
  @IsInt() @Min(1) @Max(8000) height!: number;
}

export class AdCreateDto {
  @IsIn(['SEARCH_TOP', 'HOME_BANNER']) placement!: 'SEARCH_TOP' | 'HOME_BANNER';
  @IsString() @Length(2, 120) titleAr!: string;
  @Matches(LINK, { message: 'linkUrl must be an http or https address' }) @MaxLength(600) linkUrl!: string;
  @IsOptional() @Matches(YMD, { message: 'startsOn must be YYYY-MM-DD' }) startsOn?: string | null;
  @IsOptional() @Matches(YMD, { message: 'endsOn must be YYYY-MM-DD' }) endsOn?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10_000) position?: number;
  @ValidateNested() @Type(() => AdImageDto) image!: AdImageDto;
  @IsOptional() @ValidateNested() @Type(() => AdImageDto) small?: AdImageDto;
}

/** An edit. Omitted fields keep their value; a new `image` replaces the picture and its cache address with it. */
export class AdUpdateDto {
  @IsOptional() @IsString() @Length(2, 120) titleAr?: string;
  @IsOptional() @Matches(LINK, { message: 'linkUrl must be an http or https address' }) @MaxLength(600) linkUrl?: string;
  @IsOptional() @Matches(YMD, { message: 'startsOn must be YYYY-MM-DD' }) startsOn?: string | null;
  @IsOptional() @Matches(YMD, { message: 'endsOn must be YYYY-MM-DD' }) endsOn?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10_000) position?: number;
  @IsOptional() @ValidateNested() @Type(() => AdImageDto) image?: AdImageDto;
  @IsOptional() @ValidateNested() @Type(() => AdImageDto) small?: AdImageDto;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/** Deleting an ad asks for the reason the admin panel already asks for everywhere else. */
export class AdDeleteDto {
  @IsString() @Length(5, 500) reason!: string;
}

/** The admin panel's list is short, but it still refuses a runaway body. */
export class AdListQueryDto {
  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsIn(['SEARCH_TOP', 'HOME_BANNER'], { each: true }) placements?: string[];
}
