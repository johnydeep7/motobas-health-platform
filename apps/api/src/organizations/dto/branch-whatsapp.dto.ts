import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PHONE_INPUT_OR_EMPTY } from '../../common/phone-input';

/**
 * «واتساب المكان»: the number this branch answers on, and whether its buttons show.
 *
 * It is its own small write rather than a field on the public-page form, because it is a contact channel and not a
 * sentence on the page: the page-review switch that holds a clinic's edits for the owner must not also hold back the
 * number the clinic's own patients are told to message.
 */
export class UpdateBranchWhatsappDto {
  /** Digits, spaces or a leading +. An empty string puts the branch back on its own mobile phone. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(PHONE_INPUT_OR_EMPTY, { message: 'whatsappNumber must be digits, spaces or + only, or empty' })
  whatsappNumber?: string | null;
  @IsOptional() @IsBoolean() whatsappEnabled?: boolean;
}
