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
  FEATURE_LINE_MAX,
  FEATURE_NAME_MAX,
  STAGE_KEYS,
  STAGE_NAME_MAX,
  STAGE_PRICE_MAX_EGP,
  STAGE_REASON_MAX,
} from './plan-stages.defaults';
import {
  FREE_PILOT_CLINICS_MAX,
  SETUP_FEE_MAX_EGP,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
} from '../plan-settings/plan-settings.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * One stage, as one save sends it. A field left out is left as it was; an empty name puts the shipped name back, and a
 * null price says «غير محدد» again. The key is what the row is, so it is required and it is one of the four.
 */
export class PlanStageUpdateDto {
  @IsIn(STAGE_KEYS as unknown as string[], { message: 'فيه مرحلة مش معروفة.' })
  key!: (typeof STAGE_KEYS)[number];

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'اسم المرحلة لازم يكون نص.' })
  @Length(0, STAGE_NAME_MAX, { message: `اسم المرحلة أطول من ${STAGE_NAME_MAX} حرف.` })
  nameAr?: string | null;

  /** Null clears the price back to «غير محدد»; a number is whole Egyptian pounds a month. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'السعر لازم يكون رقم صحيح بالجنيه.' })
  @Min(0, { message: 'السعر ما ينفعش يكون أقل من صفر.' })
  @Max(STAGE_PRICE_MAX_EGP, { message: 'السعر أكبر من أي سعر معقول. راجع الرقم.' })
  monthlyPriceEgp?: number | null;

  /** The same package paid for a year. Null clears it to «غير محدد», and the card then shows the monthly price alone. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'السعر السنوي لازم يكون رقم صحيح بالجنيه.' })
  @Min(0, { message: 'السعر السنوي ما ينفعش يكون أقل من صفر.' })
  @Max(STAGE_PRICE_MAX_EGP, { message: 'السعر السنوي أكبر من أي سعر معقول. راجع الرقم.' })
  yearlyPriceEgp?: number | null;

  /** Whether the clinic signup page shows this stage. A stage whose content is not real yet stays off. */
  @IsOptional()
  @IsBoolean({ message: 'مفتاح الظهور لازم يكون صح أو خطأ.' })
  isVisible?: boolean;

  /** Whether this is the free trial stage: its card reads «مجاني لمدة …» from the trial length in the plans row. */
  @IsOptional()
  @IsBoolean({ message: 'مفتاح التجربة لازم يكون صح أو خطأ.' })
  isTrial?: boolean;

  @IsOptional()
  @IsInt({ message: 'الترتيب لازم يكون رقم صحيح.' })
  @Min(1, { message: 'الترتيب يبدأ من ١.' })
  @Max(99, { message: 'الترتيب أكبر من أي ترتيب معقول.' })
  position?: number;
}

/** One feature, as one save sends it: where it opens, what it is called, its one line, and where it sits in the list. */
export class PlanFeatureUpdateDto {
  @IsString({ message: 'المفتاح لازم يكون نص.' })
  @Length(1, 40, { message: 'المفتاح أطول من ٤٠ حرف.' })
  key!: string;

  /** Null takes the feature out of every stage: it stays in the list, unplaced. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(STAGE_KEYS as unknown as string[], { message: 'فيه مرحلة مش معروفة.' })
  stageKey?: (typeof STAGE_KEYS)[number] | null;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'اسم الميزة لازم يكون نص.' })
  @Length(1, FEATURE_NAME_MAX, { message: `اسم الميزة أطول من ${FEATURE_NAME_MAX} حرف.` })
  nameAr?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: 'وصف الميزة لازم يكون نص.' })
  @Length(1, FEATURE_LINE_MAX, { message: `وصف الميزة أطول من ${FEATURE_LINE_MAX} حرف.` })
  lineAr?: string;

  @IsOptional()
  @IsInt({ message: 'الترتيب لازم يكون رقم صحيح.' })
  @Min(0, { message: 'الترتيب ما ينفعش يكون أقل من صفر.' })
  @Max(999, { message: 'الترتيب أكبر من أي ترتيب معقول.' })
  position?: number;
}

/** One feature switch, flipped from the same screen: the key and the state it should hold. */
export class PlanFeatureSwitchDto {
  @IsString({ message: 'المفتاح لازم يكون نص.' })
  @Length(1, 40, { message: 'المفتاح أطول من ٤٠ حرف.' })
  key!: string;

  @IsBoolean({ message: 'حالة المفتاح لازم تكون صح أو خطأ.' })
  isEnabled!: boolean;
}

/** One clinic, moved onto a stage from the same screen. */
export class PlanStageAssignmentDto {
  @IsString({ message: 'العيادة لازم تكون معروفة.' })
  @Length(1, 60, { message: 'معرّف العيادة مش صحيح.' })
  organizationId!: string;

  @IsIn(STAGE_KEYS as unknown as string[], { message: 'فيه مرحلة مش معروفة.' })
  stageKey!: (typeof STAGE_KEYS)[number];
}

/**
 * One save from «المراحل والميزات». Every field is optional so the panel sends only what changed: the stages, the
 * features, the switches, the trial length, and the one switch that decides whether prices may show on the site — with
 * the reason the panel insists on whenever a price moves.
 */
export class UpdatePlanStagesDto {
  /** Null puts the trial back on the shipped 14 days. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'مدة التجربة لازم تكون عدد أيام صحيح.' })
  @Min(TRIAL_DAYS_MIN, { message: `أقل مدة تجربة ${TRIAL_DAYS_MIN} يوم.` })
  @Max(TRIAL_DAYS_MAX, { message: `أطول مدة تجربة ${TRIAL_DAYS_MAX} يوم.` })
  trialDays?: number | null;

  /**
   * The one-time fee a clinic pays when it joins, whichever package it takes. Zero is the decided «بدون رسوم تأسيس», and
   * null is «غير محدد». Written here because this is the tab that owns the price list.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'رسوم التأسيس لازم تكون رقم صحيح بالجنيه.' })
  @Min(0, { message: 'رسوم التأسيس ما ينفعش تكون أقل من صفر.' })
  @Max(SETUP_FEE_MAX_EGP, { message: 'رسوم التأسيس أكبر من أي رقم معقول. راجع الرقم.' })
  setupFeeEgp?: number | null;

  /** «أول … عيادة مجانًا»: how many of the first clinics take the top package at no charge. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'عدد العيادات المجانية لازم يكون رقم صحيح.' })
  @Min(0, { message: 'عدد العيادات المجانية ما ينفعش يكون أقل من صفر.' })
  @Max(FREE_PILOT_CLINICS_MAX, { message: `عدد العيادات المجانية أكبر من ${FREE_PILOT_CLINICS_MAX}.` })
  freePilotClinics?: number | null;

  /**
   * «إظهار الأسعار على الموقع» — the only switch that decides whether a price may appear on the site. It lives here
   * because this is the tab that writes the prices; the levels tab no longer carries a price or the switch.
   */
  @IsOptional()
  @IsBoolean({ message: 'مفتاح إظهار الأسعار لازم يكون صح أو خطأ.' })
  showPricesOnSite?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(STAGE_KEYS.length, { message: 'المراحل أربعة بس.' })
  @ValidateNested({ each: true })
  @Type(() => PlanStageUpdateDto)
  stages?: PlanStageUpdateDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200, { message: 'عدد الميزات في الحفظ الواحد أكبر من اللازم.' })
  @ValidateNested({ each: true })
  @Type(() => PlanFeatureUpdateDto)
  features?: PlanFeatureUpdateDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200, { message: 'عدد المفاتيح في الحفظ الواحد أكبر من اللازم.' })
  @ValidateNested({ each: true })
  @Type(() => PlanFeatureSwitchDto)
  switches?: PlanFeatureSwitchDto[];

  /** Clinics moved from one package to another. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200, { message: 'عدد العيادات في الحفظ الواحد أكبر من اللازم.' })
  @ValidateNested({ each: true })
  @Type(() => PlanStageAssignmentDto)
  assignments?: PlanStageAssignmentDto[];

  /** Why he changed it. The service insists on one whenever a price moves. */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, STAGE_REASON_MAX, { message: `السبب أطول من ${STAGE_REASON_MAX} حرف.` })
  reason?: string;
}
