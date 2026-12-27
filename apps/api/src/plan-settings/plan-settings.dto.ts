import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import {
  CLINIC_PLANS,
  FREE_PILOT_CLINICS_MAX,
  PLAN_FEATURES_MAX,
  PLAN_NAME_MAX,
  PLAN_REASON_MAX,
  SETUP_FEE_MAX_EGP,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
  type ClinicPlanKey,
} from './plan-settings.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One level, as one save sends it. A field left out is left as it was, and an empty string puts the shipped text back.
 * The plan key is what the row is, so it is required and it is one of the three.
 *
 * There is no price here: a level is the internal split and the words on the clinic's card, and the monthly price of a
 * package is written in «المراحل والميزات» so that one number has one home.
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
}

/**
 * One save from «خطط العيادة». Every field is optional so the panel can send only what changed, and the levels are the
 * three rows the panel shows rather than a free-form list.
 */
export class UpdatePlanSettingsDto {
  /** Null puts the trial back on the shipped 14 days. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'مدة التجربة لازم تكون عدد أيام صحيح.' })
  @Min(TRIAL_DAYS_MIN, { message: `أقل مدة تجربة ${TRIAL_DAYS_MIN} يوم.` })
  @Max(TRIAL_DAYS_MAX, { message: `أطول مدة تجربة ${TRIAL_DAYS_MAX} يوم.` })
  trialDays?: number | null;

  /** What a clinic pays once when it joins. Zero is a decided «بدون رسوم تأسيس», and null is «غير محدد». */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'رسوم التأسيس لازم تكون رقم صحيح بالجنيه.' })
  @Min(0, { message: 'رسوم التأسيس ما ينفعش تكون أقل من صفر.' })
  @Max(SETUP_FEE_MAX_EGP, { message: 'رسوم التأسيس أكبر من أي رقم معقول. راجع الرقم.' })
  setupFeeEgp?: number | null;

  /** How many of the first clinics take the top package free. Null or zero means no pilot count is promised. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'عدد العيادات المجانية لازم يكون رقم صحيح.' })
  @Min(0, { message: 'عدد العيادات المجانية ما ينفعش يكون أقل من صفر.' })
  @Max(FREE_PILOT_CLINICS_MAX, { message: `عدد العيادات المجانية أكبر من ${FREE_PILOT_CLINICS_MAX}.` })
  freePilotClinics?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CLINIC_PLANS.length, { message: 'المستويات تلاتة بس.' })
  @ValidateNested({ each: true })
  @Type(() => PlanLevelUpdateDto)
  levels?: PlanLevelUpdateDto[];

  /** Why he changed it. Recorded in the change log with the value before and after. */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, PLAN_REASON_MAX, { message: `السبب أطول من ${PLAN_REASON_MAX} حرف.` })
  reason?: string;
}
