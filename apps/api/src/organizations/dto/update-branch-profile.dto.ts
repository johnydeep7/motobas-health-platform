import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import { PHONE_INPUT, PHONE_INPUT_OR_EMPTY } from '../../common/phone-input';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Photos and the logo are links the clinic already hosts somewhere public; nothing is uploaded or copied here. */
const HTTPS = /^https:\/\/[^\s]+$/i;

/** One opening-hours block, e.g. Sunday 10:00-14:00. A day may have more than one block. */
export class BranchHourInput {
  /** 0 = Sunday .. 6 = Saturday. */
  @IsInt() @Min(0) @Max(6) weekday!: number;
  @Matches(HHMM, { message: 'opensAt must be HH:MM' }) opensAt!: string;
  @Matches(HHMM, { message: 'closesAt must be HH:MM' }) closesAt!: string;
}

/**
 * The clinic fills in what patients see on its page. Every field is optional; sending null (or an empty string) clears it.
 * Only https links are accepted so a page can never load a plain-http or inline-data image.
 */
export class UpdateBranchProfileDto {
  @IsOptional() @IsString() @MaxLength(1200) organizationDescription?: string | null;
  @IsOptional() @IsString() @MaxLength(500) @Matches(HTTPS, { message: 'logoUrl must be an https link' }) logoUrl?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  @Matches(HTTPS, { each: true, message: 'photoUrls must be https links' })
  photoUrls?: string[];
  @IsOptional() @IsString() @Length(2, 300) addressLine?: string | null;
  @IsOptional() @IsString() @Matches(PHONE_INPUT, { message: 'phone must be digits, spaces or + only' }) phone?: string | null;
  /**
   * «واتساب المكان»: the number this branch answers WhatsApp on. Empty means «use the branch's own phone when it is a
   * mobile», which is what every branch did before the field existed; a landline here is refused by the page, not saved
   * as a link that cannot open.
   */
  @IsOptional()
  @IsString()
  @Matches(PHONE_INPUT_OR_EMPTY, { message: 'whatsappNumber must be digits, spaces or + only, or empty' })
  whatsappNumber?: string | null;
  /** Whether the branch shows WhatsApp buttons at all. Off hides them everywhere the branch appears. */
  @IsOptional() @IsBoolean() whatsappEnabled?: boolean;
  @IsOptional() @IsString() @MaxLength(500) directions?: string | null;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number | null;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(21) @ValidateNested({ each: true }) @Type(() => BranchHourInput) hours?: BranchHourInput[];
}
