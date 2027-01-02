/**
 * «خطط العيادة»: the three levels, what each one is called, and what each one opens — plus how long a clinic's trial
 * runs.
 *
 * Everything here is a default, not a decision: the panel writes the real values into `plan_settings` and
 * `clinic_plan_settings`, and a database that never saved one reads these. That is what keeps a fresh database, a
 * rollback and a row nobody saved behaving exactly like the live site did before this file existed.
 *
 * A level carries no price. The price of a package belongs to «المراحل والميزات» (see `plan-stages.defaults.ts`), which
 * is the one place a monthly number is written; a level is the internal split a clinic is counted under, the words on
 * its card and the level its reports open at. The old `clinic_plan_settings.monthlyPriceEgp` column is still in the
 * database so nothing that was ever saved is lost, but nothing here reads or writes it any more.
 */
export const PLAN_SETTINGS_ID = 'plans';

/** The levels in the order a clinic climbs them. The keys are the database enum, the names are his to change. */
export const CLINIC_PLANS = ['FREE', 'TIER_1', 'TIER_2'] as const;
export type ClinicPlanKey = (typeof CLINIC_PLANS)[number];

/**
 * Two weeks: the trial the price list was decided with on 2026-12-27, and the number the panel shows when he has not set
 * one. A trial long enough to run a real week of bookings twice, short enough that a clinic decides.
 */
export const TRIAL_DAYS_DEFAULT = 14;
export const TRIAL_DAYS_MIN = 1;
export const TRIAL_DAYS_MAX = 365;

/** The most a one-time setup fee may be, and the most clinics a «أول … مجانًا» rule may count. */
export const SETUP_FEE_MAX_EGP = 1_000_000;
export const FREE_PILOT_CLINICS_MAX = 500;

/**
 * «حدود الباقة المجانية»: what a clinic on the free stage may have - one branch, and the owner plus two staff - and the
 * most the panel may set either of them to. A clinic above the cap keeps what it has; the cap only refuses a new branch
 * or a new membership, which is what makes it a limit rather than a regression.
 */
export const FREE_BRANCH_CAP_DEFAULT = 1;
export const FREE_STAFF_CAP_DEFAULT = 3;
export const FREE_BRANCH_CAP_MAX = 50;
export const FREE_STAFF_CAP_MAX = 200;

/**
 * «سقف الحجوزات في الباقة المجانية»: the most bookings a free clinic takes in a month, the margin it may cross before
 * anything happens, and what happens then. All three are the panel's: a number in the code would be a number nobody
 * could change on the day he decides to.
 */
export const FREE_BOOKINGS_PER_MONTH_DEFAULT = 300;
export const FREE_BOOKINGS_PER_MONTH_MAX = 100_000;
export const FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT = 10;
export const FREE_BOOKINGS_OVERAGE_PERCENT_MAX = 100;
export const FREE_BOOKING_CAP_ACTIONS = ['STOP', 'WARN'] as const;
export type FreeBookingCapAction = (typeof FREE_BOOKING_CAP_ACTIONS)[number];
export const FREE_BOOKING_CAP_ACTION_DEFAULT: FreeBookingCapAction = 'STOP';

export const isFreeBookingCapAction = (value: unknown): value is FreeBookingCapAction =>
  typeof value === 'string' && (FREE_BOOKING_CAP_ACTIONS as readonly string[]).includes(value);

export const PLAN_NAME_MAX = 80;
export const PLAN_FEATURES_MAX = 600;
export const PLAN_REASON_MAX = 300;

/** A minute, the same as the other public settings reads: short enough that his save shows up on the next visit. */
export const PLAN_SETTINGS_CACHE_SECONDS = 60;

export const PLAN_NAME_AR: Record<ClinicPlanKey, string> = {
  FREE: 'مجاني',
  TIER_1: 'المستوى الأول',
  TIER_2: 'المستوى الثاني',
};

/**
 * The one-time setup fee in words: «بدون رسوم تأسيس» when it is a decided zero, «غير محدد» when nobody has set it, and the
 * figure with «مرة واحدة» when it is charged. Nothing here rounds or fills a number in.
 */
export function setupFeeText(egp: number | null | undefined): string {
  if (typeof egp !== 'number') return 'غير محدد';
  if (egp === 0) return 'بدون رسوم تأسيس';
  return `${egp} جنيه رسوم تأسيس، مرة واحدة`;
}

/** «أول ٣ عيادات مجانًا» — the pilot rule in words, or nothing at all when he has not set a count. */
export function freePilotText(clinics: number | null | undefined): string | null {
  if (typeof clinics !== 'number' || clinics <= 0) return null;
  return `أول ${clinics} عيادات على أعلى باقة مجانًا`;
}

export const PLAN_FEATURES_AR: Record<ClinicPlanKey, string> = {
  FREE: 'مدرج في الدليل وبيستقبل حجز، من غير تقارير ولا بيانات.',
  TIER_1: 'تقارير العيادة وبياناتها، وسجل الزيارات.',
  TIER_2: 'كل اللي في المستوى الأول، وكمان اللي بييجي بعد ما المكان يكبر.',
};

export const isClinicPlanKey = (value: unknown): value is ClinicPlanKey =>
  typeof value === 'string' && (CLINIC_PLANS as readonly string[]).includes(value);

/** One level as every screen reads it: the name it shows under and its Arabic lines. No price: that lives on a stage. */
export type PlanLevel = {
  plan: ClinicPlanKey;
  nameAr: string;
  featuresAr: string;
};

/**
 * What one saved row says, as the database holds it. A missing row arrives as `undefined`.
 *
 * `monthlyPriceEgp` is read off the row only so the shape matches the table: the column stays where it is (dropping it
 * would throw away a number somebody once typed) and the price a clinic is offered now comes from its stage.
 */
export type PlanLevelRow = {
  plan: ClinicPlanKey;
  nameAr?: string | null;
  featuresAr?: string | null;
  monthlyPriceEgp?: number | null;
};

const text = (value: string | null | undefined): string => (typeof value === 'string' ? value.trim() : '');

/**
 * The three levels, always all three and always in climbing order, each one falling back to its default per field.
 * A row that saved only a price keeps the shipped name, so a half-filled row can never blank the card.
 */
export function buildPlanLevels(rows: readonly PlanLevelRow[] = []): PlanLevel[] {
  return CLINIC_PLANS.map((plan) => {
    const row = rows.find((candidate) => candidate.plan === plan);
    return {
      plan,
      nameAr: text(row?.nameAr) || PLAN_NAME_AR[plan],
      featuresAr: text(row?.featuresAr) || PLAN_FEATURES_AR[plan],
    };
  });
}

/** One level by its key, out of the list every screen already holds. */
export function planLevelOf(levels: readonly PlanLevel[], plan: ClinicPlanKey): PlanLevel {
  return levels.find((level) => level.plan === plan) ?? buildPlanLevels().find((level) => level.plan === plan)!;
}

/**
 * What a clinic on the free level reads when it opens its reports.
 *
 * The words come from the level the reports open at, so renaming «المستوى الأول» or rewriting what it includes changes
 * the refusal too, instead of leaving a sentence in the code that no longer matches the card.
 */
export function reportsUpgradeMessage(levels: readonly PlanLevel[]): string {
  const first = planLevelOf(levels, 'TIER_1');
  const features = first.featuresAr ? ` ${first.featuresAr}` : '';
  return `التقارير والبيانات متاحة من ${first.nameAr}:${features} اطلب من إدارة ميعاد ترقية خطة العيادة.`;
}
