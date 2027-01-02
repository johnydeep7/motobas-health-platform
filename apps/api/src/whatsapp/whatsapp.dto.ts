import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * The five messages, one field each. A field that is not sent is left as it is; an empty string puts the sentence the
 * code ships back, which is how the panel offers «ارجع للافتراضي» without a second endpoint.
 */
export class UpdateWhatsappTemplatesDto {
  @IsOptional() @IsString() @MaxLength(900) clinicIntro?: string;
  @IsOptional() @IsString() @MaxLength(900) bookingConfirm?: string;
  @IsOptional() @IsString() @MaxLength(900) bookingShare?: string;
  @IsOptional() @IsString() @MaxLength(900) deskConfirm?: string;
  @IsOptional() @IsString() @MaxLength(900) deskReminder?: string;
}
