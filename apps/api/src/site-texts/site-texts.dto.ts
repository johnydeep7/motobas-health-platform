import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, Length, ValidateNested } from 'class-validator';

/** One line as one save sends it: the key it belongs to, and the words he wants instead of the shipped ones. */
export class SiteTextUpdateDto {
  @IsString({ message: 'مفتاح النص لازم يكون نص.' })
  @Length(1, 120, { message: 'مفتاح النص أطول من ١٢٠ حرف.' })
  key!: string;

  /** An empty string puts the shipped sentence back: the row is deleted, nothing is lost from the code. */
  @IsOptional()
  @IsString({ message: 'النص لازم يكون نص.' })
  textAr?: string | null;
}

/**
 * One save from «النصوص». Only what he touched is sent, and the reason is optional: a sentence is not money, and asking
 * for a reason on every comma is how a panel stops being used.
 */
export class UpdateSiteTextsDto {
  @IsArray()
  @ArrayMaxSize(200, { message: 'عدد النصوص في الحفظ الواحد أكبر من اللازم.' })
  @ValidateNested({ each: true })
  @Type(() => SiteTextUpdateDto)
  texts!: SiteTextUpdateDto[];

  @IsOptional()
  @IsString()
  @Length(0, 300, { message: 'السبب أطول من ٣٠٠ حرف.' })
  reason?: string;
}
