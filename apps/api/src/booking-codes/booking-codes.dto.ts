import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import {
  BOOKING_CODE_MAX_ATTEMPTS_MAX,
  BOOKING_CODE_MAX_ATTEMPTS_MIN,
  BOOKING_CODE_MESSAGE_MAX,
  BOOKING_CODE_REASON_MAX,
  BOOKING_CODE_TTL_MINUTES_MAX,
  BOOKING_CODE_TTL_MINUTES_MIN,
} from './booking-codes.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One save from «كود واتساب للحجز». Every field is optional so the panel sends only what moved; an empty message puts
 * the shipped words back, and null puts a number back on its shipped default.
 */
export class UpdateBookingCodeSettingsDto {
  /** The WhatsApp message the patient sends. Must keep {code} and {reference}; the service refuses it otherwise. */
  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'نص الرسالة لازم يكون نص.' })
  @Length(0, BOOKING_CODE_MESSAGE_MAX, { message: `نص الرسالة أطول من ${BOOKING_CODE_MESSAGE_MAX} حرف.` })
  messageTemplate?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'مدة الصلاحية لازم تكون عدد دقايق صحيح.' })
  @Min(BOOKING_CODE_TTL_MINUTES_MIN, { message: `أقل مدة ${BOOKING_CODE_TTL_MINUTES_MIN} دقيقة.` })
  @Max(BOOKING_CODE_TTL_MINUTES_MAX, { message: `أطول مدة ${BOOKING_CODE_TTL_MINUTES_MAX} دقيقة.` })
  ttlMinutes?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'عدد المحاولات لازم يكون رقم صحيح.' })
  @Min(BOOKING_CODE_MAX_ATTEMPTS_MIN, { message: `أقل عدد محاولات ${BOOKING_CODE_MAX_ATTEMPTS_MIN}.` })
  @Max(BOOKING_CODE_MAX_ATTEMPTS_MAX, { message: `أكبر عدد محاولات ${BOOKING_CODE_MAX_ATTEMPTS_MAX}.` })
  maxAttempts?: number | null;

  /** Empty means every branch's own number receives its own bookings. A number here overrides all of them. */
  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'رقم الواتساب لازم يكون نص.' })
  @Length(0, 20, { message: 'رقم الواتساب أطول من اللازم.' })
  receivingPhone?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, BOOKING_CODE_REASON_MAX, { message: `السبب أطول من ${BOOKING_CODE_REASON_MAX} حرف.` })
  reason?: string;
}

/** The six digits the desk reads off the clinic's WhatsApp. Spaces and dashes are dropped before the comparison. */
export class VerifyBookingCodeDto {
  @IsString({ message: 'اكتب الكود اللي وصل على واتساب.' })
  @Matches(/^[\d\s-]{4,12}$/, { message: 'الكود أرقام بس.' })
  code!: string;
}

/** Why the desk refused it. Optional, because the answer is usually «مفيش رسالة». */
export class RejectBookingCodeDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, BOOKING_CODE_REASON_MAX, { message: `السبب أطول من ${BOOKING_CODE_REASON_MAX} حرف.` })
  reason?: string;
}
