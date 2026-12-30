import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CHALLENGE_METRICS, MAX_CHIPS, PLACE_KINDS, SECTION_KEYS, STAT_TILE_KEYS } from './homepage.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One quick word under the search box: the words the owner writes, what kind of place they lead to, and the target.
 *
 * A section is one of the anchors the home page already carries, a search is the words to search for, and a link is an
 * address. `href` stays accepted so a panel that still sends a ready-made address keeps working, and the API reads it
 * back into a section or a search the same way it reads an older stored row.
 */
export class QuickChipDto {
  @Transform(trimmed) @IsString() @Length(1, 40) label!: string;
  @IsOptional() @IsIn(['section', 'search', 'link']) kind?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) target?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) href?: string;
}

/** One figure in the strip: whether it shows, and the words under it. The figure itself is never stored. */
export class StatTileDto {
  @IsIn(STAT_TILE_KEYS as unknown as string[]) key!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(60) labelAr?: string;
}

/** One question and its answer, as the owner wrote them. */
export class FaqDto {
  @Transform(trimmed) @IsString() @Length(1, 200) q!: string;
  @Transform(trimmed) @IsString() @Length(1, 600) a!: string;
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
  @IsOptional() @IsBoolean() showBookings?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(24) laterHours?: number;
  @IsOptional() @IsInt() @Min(1) @Max(336) horizonHours?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsIn(PLACE_KINDS as unknown as string[], { each: true }) kinds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => StatTileDto) tiles?: StatTileDto[];
  /** «تحدي الشهر»: which figure the bar counts, the goal it fills towards, and the floor below which it stays off. */
  @IsOptional() @IsIn(CHALLENGE_METRICS as unknown as string[]) metric?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100_000) target?: number;
  /** The floor is a figure, not a count of cards: a bar over the month's page views may sit above a thousand. */
  @IsOptional() @IsInt() @Min(0) @Max(100_000) minValue?: number;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(60) unitAr?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => FaqDto) faqs?: FaqDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) @MaxLength(300, { each: true }) steps?: string[];
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) titleAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) sublineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) hintAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(60) buttonAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) href?: string;
}

/**
 * One save of the home page from the panel.
 *
 * A field sent as an empty string is cleared: the page then shows nothing there, because only a field that was never
 * saved reads as the approved default. A field left out of the request is left as it was, so the panel can save the
 * headline without wiping the sections.
 */
export class UpdateHomepageDto {
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(160) greetingAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(200) headlineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) sublineAr?: string;
  /** The directory line «دليل مطوبس الطبي»: the fourth and smallest of the four lines above the field. */
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(160) kickerAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(160) searchPlaceholderAr?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_CHIPS) @ValidateNested({ each: true }) @Type(() => QuickChipDto) quickChips?: QuickChipDto[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SECTION_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => HomepageSectionDto)
  sections?: HomepageSectionDto[];
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(300) trustLineAr?: string;
  @IsOptional() @Transform(trimmed) @IsString() @MaxLength(400) rankingNoteAr?: string;

  /**
   * The prices he sets for paid placements, and the clinic count that ends the free period for direct booking.
   * Sending null clears a price: the panel then shows «غير محدد» and no figure is claimed anywhere. Omitting the
   * field leaves it as it was, like every other field on this form.
   */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) featuredSlotPriceEgp?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) bannerPriceEgp?: number | null;
  /** The same two placements paid for a year. Null clears one to «غير محدد» and the panel then prints no yearly figure. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) featuredSlotYearlyPriceEgp?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) bannerYearlyPriceEgp?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) bookingFeeEgp?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) bookingFeeCapEgp?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10_000) freeBookingUntilClinics?: number | null;
}
