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
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  CLINIC_PLANS,
  PLAN_FEATURES_MAX,
  PLAN_NAME_MAX,
  PLAN_PRICE_MAX_EGP,
  PLAN_REASON_MAX,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
  type ClinicPlanKey,
} from './plan-settings.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One level, as one save sends it. A field left out is left as it was; an empty string puts the shipped text back, and
 * a null price says «غير محدد» again. The plan key is what the row is, so it is required and it is one of the three.
 */
export class PlanLevelUpdateDto {
  @IsIn(CLINIC_PLANS as unknown as string[], { message: 'فيه مستوى مش معروف.' })
  plan!: ClinicPlanKey;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'اسم المستوى لازم يكون نص.' })
  @Length(0, PLAN_NAME_MAX, { message: `اسم المستوى أطول من ${PLAN_NAME_MAX} حرف.` })
  nameAr?: string | null;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'مزايا المستوى لازم تكون نص.' })
  @Length(0, PLAN_FEATURES_MAX, { message: `مزايا المستوى أطول من ${PLAN_FEATURES_MAX} حرف.` })
  featuresAr?: string | null;

  /** Null clears the price back to «غير محدد»; a number is whole Egyptian pounds a month. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'السعر لازم يكون رقم صحيح بالجنيه.' })
  @Min(0, { message: 'السعر ما ينفعش يكون أقل من صفر.' })
  @Max(PLAN_PRICE_MAX_EGP, { message: 'السعر أكبر من أي سعر معقول. راجع الرقم.' })
  monthlyPriceEgp?: number | null;
}

/**
 * One save from «خطط العيادة». Every field is optional so the panel can send only what changed, and the levels are the
 * three rows the panel shows rather than a free-form list.
 */
export class UpdatePlanSettingsDto {
  /** Null puts the trial back on the shipped 28 days. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'مدة التجربة لازم تكون عدد أيام صحيح.' })
  @Min(TRIAL_DAYS_MIN, { message: `أقل مدة تجربة ${TRIAL_DAYS_MIN} يوم.` })
  @Max(TRIAL_DAYS_MAX, { message: `أطول مدة تجربة ${TRIAL_DAYS_MAX} يوم.` })
  trialDays?: number | null;

  /** Whether the monthly prices may appear on the site. Off until he turns it on. */
  @IsOptional()
  @IsBoolean({ message: 'مفتاح إظهار الأسعار لازم يكون صح أو خطأ.' })
  showPricesOnSite?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CLINIC_PLANS.length, { message: 'المستويات تلاتة بس.' })
  @ValidateNested({ each: true })
  @Type(() => PlanLevelUpdateDto)
  levels?: PlanLevelUpdateDto[];

  /** Why he changed it. The service insists on one whenever a price moves. */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, PLAN_REASON_MAX, { message: `السبب أطول من ${PLAN_REASON_MAX} حرف.` })
  reason?: string;
}
