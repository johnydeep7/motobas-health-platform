import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';
import { IsIn } from 'class-validator';
import {
  FREE_BOOKINGS_OVERAGE_PERCENT_MAX,
  FREE_BOOKINGS_PER_MONTH_MAX,
  FREE_BOOKING_CAP_ACTIONS,
  type FreeBookingCapAction,
  FREE_BRANCH_CAP_MAX,
  FREE_PILOT_CLINICS_MAX,
  FREE_STAFF_CAP_MAX,
  SETUP_FEE_MAX_EGP,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
} from '../plan-settings/plan-settings.defaults';
import { EgpField, WholeCountField } from './price-field.decorators';

/**
 * The four numbers both saves carry: the trial length, the one-time fee, the pilot count, and the two caps of the free
 * stage. «خطط العيادة» and «المراحل والميزات» write the same numbers, so they are declared once here and both DTOs
 * extend it — a second copy in either file is exactly how the two tabs drift apart.
 *
 * Every field is optional so a save sends only what changed, and every one of them is validated here rather than twice.
 */
export class FreeStageLimitsDto {
  /** Null puts the trial back on the shipped 14 days. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'مدة التجربة لازم تكون عدد أيام صحيح.' })
  @Min(TRIAL_DAYS_MIN, { message: `أقل مدة تجربة ${TRIAL_DAYS_MIN} يوم.` })
  @Max(TRIAL_DAYS_MAX, { message: `أطول مدة تجربة ${TRIAL_DAYS_MAX} يوم.` })
  trialDays?: number | null;

  /** What a clinic pays once when it joins. Zero is a decided «بدون رسوم تأسيس», and null is «غير محدد». */
  @Type(() => Number)
  @EgpField('رسوم التأسيس', SETUP_FEE_MAX_EGP)
  setupFeeEgp?: number | null;

  /** How many of the first clinics take the top package free. Null or zero means no pilot count is promised. */
  @Type(() => Number)
  @WholeCountField('عدد العيادات المجانية', FREE_PILOT_CLINICS_MAX)
  freePilotClinics?: number | null;

  /** «حد الفروع في الباقة المجانية»: how many branches a clinic on the free stage may have. Null is the shipped 1. */
  @Type(() => Number)
  @WholeCountField('حد الفروع في الباقة المجانية', FREE_BRANCH_CAP_MAX)
  freeBranchCap?: number | null;

  /** «حد حسابات الفريق في الباقة المجانية»: how many memberships a free clinic may have, the owner included. */
  @Type(() => Number)
  @WholeCountField('حد حسابات الفريق في الباقة المجانية', FREE_STAFF_CAP_MAX)
  freeStaffCap?: number | null;

  /** «سقف الحجوزات في الباقة المجانية»: how many bookings a free clinic may take in one month. Null is the shipped 300. */
  @Type(() => Number)
  @WholeCountField('سقف الحجوزات في الباقة المجانية', FREE_BOOKINGS_PER_MONTH_MAX)
  freeBookingsPerMonth?: number | null;

  /** «الهامش فوق السقف»: how far past the cap a clinic may go before the cap acts, as a percentage. Null is 10. */
  @Type(() => Number)
  @WholeCountField('الهامش فوق السقف', FREE_BOOKINGS_OVERAGE_PERCENT_MAX)
  freeBookingsOveragePercent?: number | null;

  /** «السلوك عند تعدي السقف»: STOP refuses a new booking, WARN only warns. Null is the shipped STOP. */
  @IsOptional()
  @IsIn(FREE_BOOKING_CAP_ACTIONS as unknown as string[], { message: 'السلوك عند تعدي السقف لازم يكون STOP أو WARN.' })
  freeBookingCapAction?: FreeBookingCapAction | null;
}
