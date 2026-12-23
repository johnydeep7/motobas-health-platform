import {
  ArrayMaxSize,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** A calendar day the facility picked for an offer: YYYY-MM-DD, the same shape the booking screens use. */
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One line of the facility's own catalogue: a product, a department or an extra item.
 * The name is the only required field, so a facility can publish what it has without filling a form.
 */
export class FacilityItemCreateDto {
  @IsString() @Length(2, 180) nameAr!: string;
  @IsOptional() @IsString() @MaxLength(600) description?: string | null;
  @IsOptional() @IsString() @MaxLength(60) categoryAr?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

export class FacilityItemUpdateDto {
  @IsOptional() @IsString() @Length(2, 180) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(600) description?: string | null;
  @IsOptional() @IsString() @MaxLength(60) categoryAr?: string | null;
  /** null clears the price, so the page says «اسأل عن السعر» instead of showing a number nobody confirmed. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) price?: number | null;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @IsBoolean() isVisible?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10_000) position?: number;
}

export class FacilityOfferCreateDto {
  @IsString() @Length(2, 160) titleAr!: string;
  @IsOptional() @IsString() @MaxLength(400) details?: string | null;
  @IsOptional() @Matches(YMD, { message: 'startsOn must be YYYY-MM-DD' }) startsOn?: string | null;
  @IsOptional() @Matches(YMD, { message: 'endsOn must be YYYY-MM-DD' }) endsOn?: string | null;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

export class FacilityOfferUpdateDto {
  @IsOptional() @IsString() @Length(2, 160) titleAr?: string;
  @IsOptional() @IsString() @MaxLength(400) details?: string | null;
  @IsOptional() @Matches(YMD, { message: 'startsOn must be YYYY-MM-DD' }) startsOn?: string | null;
  @IsOptional() @Matches(YMD, { message: 'endsOn must be YYYY-MM-DD' }) endsOn?: string | null;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

/**
 * The small copy of a photo, made by the browser at upload time (a card never needs more than about 480 pixels).
 * Optional: a photo uploaded without one still works, and the card simply asks for the full picture.
 */
export class FacilityPhotoThumbDto {
  @IsString() @MinLength(100) @MaxLength(900_000) data!: string;
  @IsString() @Matches(/^image\/(jpeg|png|webp)$/, { message: 'mimeType must be image/jpeg, image/png or image/webp' }) mimeType!: string;
  @IsOptional() @IsInt() @Min(1) @Max(2000) width?: number;
  @IsOptional() @IsInt() @Min(1) @Max(2000) height?: number;
}

/**
 * A photo the facility uploads for its page. The browser shrinks it before sending, so one photo is a few hundred
 * kilobytes; the API still refuses anything over its own limit.
 */
export class FacilityPhotoUploadDto {
  /** Base64 of the image bytes, without the "data:image/jpeg;base64," prefix. */
  @IsString() @MinLength(100) @MaxLength(2_800_000) data!: string;
  @IsString() @Matches(/^image\/(jpeg|png|webp)$/, { message: 'mimeType must be image/jpeg, image/png or image/webp' }) mimeType!: string;
  @IsOptional() @IsInt() @Min(1) @Max(8000) width?: number;
  @IsOptional() @IsInt() @Min(1) @Max(8000) height?: number;
  /** Optional order; photos keep the order they were added in unless this is sent. */
  @IsOptional() @IsInt() @Min(0) @Max(10_000) position?: number;
  /** The same picture at card width, so a result card never downloads the full photo. */
  @IsOptional() @ValidateNested() @Type(() => FacilityPhotoThumbDto) thumb?: FacilityPhotoThumbDto;
}

/** The admin's delete: a reason is recorded, the same as every other destructive admin action. */
export class FacilityDeleteDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
