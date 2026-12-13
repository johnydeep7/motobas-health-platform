import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { PLACE_KINDS, SECTION_KEYS } from './homepage.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One quick word under the search box: the words the owner writes and where they lead. */
export class QuickChipDto {
  @Transform(trimmed) @IsString() @Length(1, 40) label!: string;
  @Transform(trimmed) @IsString() @Length(1, 200) href!: string;
}

/**
 * One section: whether it shows, how many cards it may carry, and the few things that belong to it alone. A field
 * left out keeps its current value, which is what lets the panel save one section without touching the others.
 */
export class HomepageSectionDto {
  @IsIn(SECTION_KEYS as unknown as string[]) key!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(50) limit?: number;
  @IsOptional() @IsInt() @Min(0) @Max(20) minCards?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) minBookings?: number;
  @IsOptional() @IsInt() @Min(0) @Max(24) laterHours?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsIn(PLACE_KINDS as unknown as string[], { each: true }) kinds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) @MaxLength(300, { each: true }) steps?: string[];
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) titleAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) sublineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(60) buttonAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) href?: string;
}

/**
 * One save of the home page from the panel.
 *
 * A field sent as an empty string is cleared and the page falls back to the approved default for it; a field left out
 * of the request is left as it was. That way the panel can save the headline without wiping the sections.
 */
export class UpdateHomepageDto {
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) headlineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) sublineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(160) searchPlaceholderAr?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => QuickChipDto) quickChips?: QuickChipDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(SECTION_KEYS.length) @ValidateNested({ each: true }) @Type(() => HomepageSectionDto) sections?: HomepageSectionDto[];
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) trustLineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) rankingNoteAr?: string;
}
