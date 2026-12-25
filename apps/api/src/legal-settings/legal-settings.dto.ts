import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { LEGAL_REASON_MAX } from './legal-settings.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One save from «صفحات القانون». A page left out of the body keeps whatever it had, so the panel can send the one
 * switch he moved; `reason` is the sentence that goes in the log beside the change.
 */
export class UpdateLegalSettingsDto {
  @IsOptional()
  @IsBoolean({ message: 'مفتاح صفحة الخصوصية لازم يكون صح أو غلط.' })
  privacy?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'مفتاح صفحة الشروط لازم يكون صح أو غلط.' })
  terms?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'مفتاح صفحة حذف الحساب لازم يكون صح أو غلط.' })
  deletion?: boolean;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'سبب التغيير لازم يكون نص.' })
  @Length(0, LEGAL_REASON_MAX, { message: `سبب التغيير أطول من ${LEGAL_REASON_MAX} حرف.` })
  reason?: string | null;
}
