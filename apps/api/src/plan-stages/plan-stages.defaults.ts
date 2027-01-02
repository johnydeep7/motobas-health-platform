import { FEATURE_COPY, FEATURE_KEYS, type FeatureKey } from '../growth/features.service';

/**
 * «مراحل ميعاد»: the four packages a clinic climbs, and the one list of features each one opens.
 *
 * The stages are his: «بداية ميعاد» (free for the four-week trial), «مشترك ميعاد», «دعم ميعاد» and «ميعادك ميعاد». They
 * are data, not words in a screen: the panel renames them, re-prices them, re-orders them, hides one from the signup page
 * and moves any feature between them, and this file only says what a database that never saved anything reads. That is
 * what keeps a fresh database, a rollback and a row nobody saved drawing the same four cards.
 *
 * There is no percentage anywhere. A stage shows the features that are actually in it, counted and listed, and nothing
 * on the site, the card, the clinic's account or any message carries a share of a whole.
 */
export const STAGE_KEYS = ['START', 'SUBSCRIBER', 'SUPPORT', 'YOURS'] as const;
export type StageKey = (typeof STAGE_KEYS)[number];

export const STAGE_NAME_MAX = 80;
export const STAGE_PRICE_MAX_EGP = 1_000_000;
export const FEATURE_NAME_MAX = 120;
export const FEATURE_LINE_MAX = 300;
export const STAGE_REASON_MAX = 300;

/**
 * How many features a card lists before it stops. Six lines fit; a stage with more says «وغيرها» under the list and the
 * full list lives on the stage's own page — so a card never breaks or cuts a stage off silently however many features
 * he adds tomorrow.
 */
export const CARD_ITEMS_MAX = 6;

/** A minute, the same as every other public settings read: short enough that his save shows on the next visit. */
export const PLAN_STAGES_CACHE_SECONDS = 60;

/**
 * One stage as the code ships it. `plan` is the level an organisation on this stage carries, so a clinic that was given
 * a level before stages existed still reads a stage name on its own account instead of a blank line.
 */
export type StageDefault = {
  key: StageKey;
  nameAr: string;
  position: number;
  monthlyPriceEgp: number | null;
  /** The same package paid for a year. Null is «غير محدد»: the card then shows the monthly price alone. */
  yearlyPriceEgp: number | null;
  plan: 'FREE' | 'TIER_1' | 'TIER_2' | null;
  isTrial: boolean;
  isVisible: boolean;
};

export const STAGE_DEFAULTS: readonly StageDefault[] = [
  {
    key: 'START',
    nameAr: 'بداية ميعاد',
    position: 1,
    monthlyPriceEgp: 0,
    // A free stage has no yearly figure: a year of nothing is not a price, and a card that printed one would be noise.
    yearlyPriceEgp: null,
    plan: 'FREE',
    // المجاني دائم: مفيش تجربة بتنتهي. اللي بيحدّه سقف الحجوزات الشهري (٣٠٠ افتراضيًا) واللي المالك بيعدّله من اللوحة.
    // isTrial هنا معناها إن الكارت بيقول «مجاني لمدة …» بدل «مجاني»، فسايبينها false للمرحلة دي.
    isTrial: false,
    isVisible: true,
  },
  {
    key: 'SUBSCRIBER',
    nameAr: 'المستوى ١ — ملف المريض والتقارير',
    position: 2,
    // The decided list of 2026-12-27: 249 a month, or 2,490 a year — two months' worth less than twelve monthly payments.
    // Below the Egyptian market's 325 median and above the 200 stage that would put a Mutubas clinic out of reach.
    monthlyPriceEgp: 249,
    yearlyPriceEgp: 2490,
    plan: 'TIER_1',
    isTrial: false,
    isVisible: true,
  },
  {
    key: 'SUPPORT',
    nameAr: 'دعم ميعاد',
    position: 3,
    monthlyPriceEgp: 400,
    // No yearly figure yet: this stage carries no level and is hidden, and the owner has not priced its year.
    yearlyPriceEgp: null,
    plan: null,
    isTrial: false,
    // Hidden until the owner decides. The public signup page draws only the stages that are on, and a stage whose price
    // he has not set has no business asking a clinic to pick it.
    isVisible: false,
  },
  {
    key: 'YOURS',
    nameAr: 'المستوى ٢ — النمو',
    position: 4,
    // The top package on the decided list: 449 a month, or 4,490 a year. Set here rather than left unset because this is
    // the package the first clinics are given free, and a card with no figure cannot be compared with anything.
    monthlyPriceEgp: 449,
    yearlyPriceEgp: 4490,
    plan: 'TIER_2',
    isTrial: false,
    // Hidden until he decides, for the same reason as «دعم ميعاد» above: no price, so nothing to show a clinic yet.
    isVisible: false,
  },
];

/**
 * The one line each feature gets in the list and on a card. The long explanation stays where it belongs — the switches
 * tab — because a card carries four short lines, not four paragraphs.
 */
export const FEATURE_LINE_AR: Record<FeatureKey, string> = {
  // A protection for the booking itself, not a paid feature: it belongs to the first stage, so every clinic is covered
  // from its first day and no stage asks a clinic to pay to have its own bookings confirmed safely.
  BOOKING_WHATSAPP_CODE: 'كود واتساب لتأكيد الحجز',
  // The two clinic-type modules are the clinic's own tools, not something a package sells: they start closed and the
  // owner opens them per clinic, so their line belongs to the first stage and no stage promises them.
  MODULE_DENTAL: 'وحدة عيادة الأسنان (مخزون وحساب الحالات)',
  // A clinic's own way of running its day, not something sold in a package: it belongs to the first stage like the
  // booking code above, so no clinic is asked to pay for a queue it already keeps on paper.
  LIVE_QUEUE: 'الطابور الحي وحالة الدور',
  VISIT_FOLLOW_UP: 'تذكير المتابعة بعد الزيارة',
  // A clinic's own paperwork, opened per clinic by the owner for the trial clinics first: not a package's promise.
  VISIT_ATTACHMENTS: 'مرفقات الزيارة (روشتة، تحاليل، أشعة)',
  MODULE_PHYSIO: 'وحدة العلاج الطبيعي (خطط وجلسات وباكدجات)',
  // The visit screen itself, written per specialty by the owner: a platform switch, not something a package sells.
  SPECIALTY_VISIT_FORMS: 'شاشة زيارة بحقول لكل تخصص',
  FACILITY_CARD: 'بطاقة كاملة للمنشأة في البحث والدليل',
  FACILITY_CARD_PHOTO: 'صورة أو لوجو المنشأة على بطاقتها',
  ADS_SEARCH_TOP: 'مساحة إعلان فوق نتائج البحث',
  ADS_HOME_BANNER: 'بانر إعلان داخل أقسام الرئيسية',
  ADS_HOME_CHIPS_BANNER: 'بانر تحت الكلمات السريعة في الرئيسية',
  FEATURED_PLACEMENT: 'تثبيت المنشأة في أول النتائج',
  FACILITY_REVIEW: 'مراجعة تعديلات المنشأة قبل النشر',
  SPECIALTY_BROWSE: 'تصفح الدليل بالتخصصات',
  HOURLY_REPORTS: 'تقرير الحجوزات بالساعة',
  DIRECTORY_FILTER_DAY: 'فلتر يوم محدد في الدليل',
  DIRECTORY_BOOK_SHEET: 'الحجز من بطاقة المكان مباشرة',
  DIRECTORY_MAP: 'الخريطة في الدليل',
  VISIT_LOG: 'سجل الزيارات وملاحظة الدكتور',
  PATIENT_ACCOUNT: 'حساب المريض وملف زياراته',
  PATIENT_MEDICAL_RECORD: 'الملف الطبي للمريض (فصيلة الدم والحساسية والأمراض والأدوية)',
  VISIT_BIRTH_FACTS: 'تاريخ الميلاد والنوع على الزيارة',
  VISIT_DIAGNOSIS_TAG: 'وسم التشخيص على الزيارة',
  DOCTOR_VIDEOS: 'فيديو قصير على صفحة الطبيب',
  LAB_QUEUES: 'طوابير المعمل الثلاثة',
  DIRECT_WHATSAPP: 'واتساب مباشر من صفحة المكان',
  ANNOUNCEMENTS: 'الإعلانات على الموقع',
  PATIENT_RATINGS: 'تقييم المريض بعد الزيارة',
  PLACE_OFFERS: 'العروض والمنتجات على صفحة المكان',
  PRESCRIPTIONS: 'الروشتة الإلكترونية على الزيارة',
  PHARMACY_ORDERS: 'طلبات الصيدلية من الكتالوج',
};

/**
 * The stage each feature starts in. A feature the code gains later and nobody placed lands in the last stage, which is
 * the safe end: a new piece is never promised on the cheapest package before he has decided where it goes. The panel
 * shows it as «جديد» until he moves it.
 */
export const FEATURE_STAGE_DEFAULT: Partial<Record<FeatureKey, StageKey>> = {
  // Only what is sold as part of a package lives here. Everything else — the directory's map, the specialty browse, the
  // day filter, the booking from a place card, the facility card, the photo on it, the ad slots — is a platform switch:
  // it changes the site for everyone, it is not something a clinic buys, and promising it inside a package made the
  // cards say a clinic was paying for what every other clinic already had.
  BOOKING_WHATSAPP_CODE: 'START',
  // «ميعاد أساسي» (٢٤٩): التقارير وسجل الزيارات والملف الطبي وحساب المريض والروشتة وتذكير المتابعة.
  HOURLY_REPORTS: 'SUBSCRIBER',
  VISIT_LOG: 'SUBSCRIBER',
  PATIENT_ACCOUNT: 'SUBSCRIBER',
  PATIENT_MEDICAL_RECORD: 'SUBSCRIBER',
  VISIT_BIRTH_FACTS: 'SUBSCRIBER',
  VISIT_DIAGNOSIS_TAG: 'SUBSCRIBER',
  PRESCRIPTIONS: 'SUBSCRIBER',
  VISIT_FOLLOW_UP: 'SUBSCRIBER',
  // «ميعاد نمو» (٤٤٩): المرفقات ونماذج التخصصات وفيديو الطبيب.
  DOCTOR_VIDEOS: 'YOURS',
  VISIT_ATTACHMENTS: 'YOURS',
  SPECIALTY_VISIT_FORMS: 'YOURS',
  // «ميعاد كامل» (٦٩٩): مخفي، ومراجعة تعديلات المنشآت لسه عليها.
  FACILITY_REVIEW: 'SUBSCRIBER',
  // المكان بيديرهم بنفسه، فأول مرحلة: مفيش مكان شغال دلوقتي بيتقفل، والمفاتيح فوق بتقفلهم لو احتاج.
  LAB_QUEUES: 'START',
  DIRECT_WHATSAPP: 'START',
  PLACE_OFFERS: 'START',
};

/** The stage a feature the code just gained lands in: the last one, never the first. */
export const FALLBACK_STAGE: StageKey = STAGE_KEYS[STAGE_KEYS.length - 1];

export const isStageKey = (value: unknown): value is StageKey =>
  typeof value === 'string' && (STAGE_KEYS as readonly string[]).includes(value);

export const isFeatureKey = (value: unknown): value is FeatureKey =>
  typeof value === 'string' && (FEATURE_KEYS as readonly string[]).includes(value);

const text = (value: string | null | undefined): string => (typeof value === 'string' ? value.trim() : '');

/** One stage as every screen reads it: its own words, its own price, and whether the signup page may show it. */
export type PlanStage = {
  key: StageKey;
  nameAr: string;
  position: number;
  monthlyPriceEgp: number | null;
  yearlyPriceEgp: number | null;
  plan: 'FREE' | 'TIER_1' | 'TIER_2' | null;
  isTrial: boolean;
  isVisible: boolean;
};

export type PlanStageRow = {
  key: string;
  nameAr?: string | null;
  position?: number | null;
  monthlyPriceEgp?: number | null;
  yearlyPriceEgp?: number | null;
  plan?: 'FREE' | 'TIER_1' | 'TIER_2' | null;
  isTrial?: boolean | null;
  isVisible?: boolean | null;
};

/** One feature in the list: the switch it is, its Arabic name, its one line, and the stage it opens at. */
export type PlanFeature = {
  key: string;
  nameAr: string;
  lineAr: string;
  stageKey: StageKey | null;
  position: number;
  /** True for a key the code no longer carries: the row is kept so his placement is not lost, and the panel says so. */
  knownToCode: boolean;
};

export type PlanFeatureRow = {
  key: string;
  nameAr?: string | null;
  lineAr?: string | null;
  stageKey?: string | null;
  position?: number | null;
};

/**
 * The four stages, always all four and always in climbing order, each field falling back to its shipped default on its
 * own — a row that saved only a price keeps the name, and a row nobody saved is the stage the code ships.
 */
export function buildStages(rows: readonly PlanStageRow[] = []): PlanStage[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const shipped = STAGE_DEFAULTS.map((fallback) => {
    const row = byKey.get(fallback.key);
    return {
      key: fallback.key,
      nameAr: text(row?.nameAr) || fallback.nameAr,
      position: typeof row?.position === 'number' ? row.position : fallback.position,
      monthlyPriceEgp:
        row && 'monthlyPriceEgp' in row && row.monthlyPriceEgp !== undefined
          ? typeof row.monthlyPriceEgp === 'number'
            ? row.monthlyPriceEgp
            : null
          : fallback.monthlyPriceEgp,
      // The yearly price falls back on its own, like every other field: a row that saved only a monthly price keeps the
      // shipped yearly one, and a row that cleared it reads «غير محدد» rather than the old figure.
      yearlyPriceEgp:
        row && 'yearlyPriceEgp' in row && row.yearlyPriceEgp !== undefined
          ? typeof row.yearlyPriceEgp === 'number'
            ? row.yearlyPriceEgp
            : null
          : fallback.yearlyPriceEgp,
      plan: row?.plan === undefined ? fallback.plan : row.plan,
      isTrial: typeof row?.isTrial === 'boolean' ? row.isTrial : fallback.isTrial,
      isVisible: typeof row?.isVisible === 'boolean' ? row.isVisible : fallback.isVisible,
    };
  });
  return shipped.sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
}

/**
 * The one list of features: every key the code carries, in the code's own order, with whatever the panel saved for it.
 * A key with no row reads as the shipped line and the shipped stage, which is what makes a feature added in code appear
 * in the panel and on the cards without a migration and without anyone remembering to add it.
 */
export function buildFeatures(rows: readonly PlanFeatureRow[] = []): PlanFeature[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  // Only the features sold as part of a package are listed here. A platform switch keeps its switch and stays out of the
  // cards: a clinic is not paying for the directory's map or the photo on its own card.
  const sold = FEATURE_KEYS.filter((key) => Object.hasOwn(FEATURE_STAGE_DEFAULT, key));
  const fromCode = sold.map((key, index) => {
    const row = byKey.get(key);
    return {
      key,
      nameAr: text(row?.nameAr) || FEATURE_COPY[key].labelAr,
      lineAr: text(row?.lineAr) || FEATURE_LINE_AR[key],
      stageKey: row?.stageKey === null ? null : isStageKey(row?.stageKey) ? row.stageKey : (FEATURE_STAGE_DEFAULT[key] ?? null),
      position: typeof row?.position === 'number' ? row.position : index,
      knownToCode: true,
    };
  });
  // A row whose key left the code stays in the list, after the real ones, so a placement he made is never silently
  // dropped: the panel shows it as «مش في الكود» and he can delete it.
  const orphaned = rows
    .filter((row) => !isFeatureKey(row.key))
    .map((row) => ({
      key: row.key,
      nameAr: text(row.nameAr) || row.key,
      lineAr: text(row.lineAr),
      stageKey: isStageKey(row.stageKey) ? row.stageKey : null,
      position: typeof row.position === 'number' ? row.position : 999,
      knownToCode: false,
    }));
  return [...fromCode, ...orphaned];
}

/** The features of one stage, in the order the panel put them. */
export function featuresOfStage(features: readonly PlanFeature[], stageKey: StageKey): PlanFeature[] {
  return features.filter((feature) => feature.stageKey === stageKey).sort((a, b) => a.position - b.position);
}

/**
 * A price as the card writes it: «مجاني لمدة ٤ أسابيع» on the trial stage, «٢٠٠ جنيه في الشهر» on a priced one, and
 * «غير محدد» when nobody has set it. Nothing here rounds, guesses or fills a number in.
 */
export function stagePriceText(stage: PlanStage, trialDays: number): string {
  if (stage.isTrial) return `مجاني لمدة ${trialLengthText(trialDays)}`;
  if (typeof stage.monthlyPriceEgp !== 'number') return 'غير محدد';
  if (stage.monthlyPriceEgp === 0) return 'مجاني';
  return `${stage.monthlyPriceEgp} جنيه في الشهر`;
}

/**
 * The yearly price in words, or null when nobody set one: «٢٤٩٠ جنيه في السنة», «مجاني» on a stage that costs nothing, and
 * nothing at all when the field is empty — a card then shows the monthly price alone instead of a figure nobody typed.
 */
export function stageYearlyPriceText(stage: PlanStage): string | null {
  if (typeof stage.yearlyPriceEgp !== 'number') return null;
  if (stage.yearlyPriceEgp === 0) return 'مجاني';
  return `${stage.yearlyPriceEgp} جنيه في السنة`;
}

/** «٤ أسابيع» for a trial that is whole weeks, «٢٨ يوم» otherwise: the length he set, in the words a clinic reads. */
export function trialLengthText(days: number): string {
  if (days > 0 && days % 7 === 0) return `${days / 7} أسابيع`;
  return `${days} يوم`;
}

/** The stage an organisation carries, from its level: the first stage whose level matches, in climbing order. */
export function stageForPlan(stages: readonly PlanStage[], plan: 'FREE' | 'TIER_1' | 'TIER_2'): PlanStage | null {
  return stages.find((stage) => stage.plan === plan) ?? null;
}

/** One clinic and the stage it actually sits on, as the panel reads it: the stage it was put on, or the one its level
 * maps to, or nothing. */
export type StageClinic = { stageKey: string | null };

/**
 * «الإيراد المتوقع»: the clinics on each stage times that stage's monthly price.
 *
 * The price a clinic is offered lives on its stage, so the total is built from the stage — not from a second price on
 * the level. A stage that holds clinics and has no price is named in `missingPrice` instead of being counted as zero, and
 * a clinic sitting on no stage, or on a stage the code no longer carries, is counted in `unassignedClinics` rather than
 * quietly disappearing from the sum.
 */
export function stageRevenue(stages: readonly PlanStage[], clinics: readonly StageClinic[]) {
  const perStage = stages.map((stage) => ({
    key: stage.key,
    nameAr: stage.nameAr,
    clinics: clinics.filter((clinic) => clinic.stageKey === stage.key).length,
    monthlyPriceEgp: stage.monthlyPriceEgp,
    yearlyPriceEgp: stage.yearlyPriceEgp,
    isVisible: stage.isVisible,
  }));
  const priced = perStage.filter((row) => typeof row.monthlyPriceEgp === 'number');
  const yearlyPriced = perStage.filter((row) => typeof row.yearlyPriceEgp === 'number');
  const known = new Set(stages.map((stage) => stage.key));
  return {
    perStage,
    expectedMonthlyEgp: priced.reduce((sum, row) => sum + (row.monthlyPriceEgp ?? 0) * row.clinics, 0),
    /**
     * The same clinics counted on the yearly price: what the month would bring if every one of them paid for a year
     * instead of a month, divided back to a month so the two totals sit beside each other and can be compared. It is a
     * second reading of the same list, never a second price.
     */
    expectedMonthlyFromYearlyEgp: yearlyPriced.reduce((sum, row) => sum + Math.round(((row.yearlyPriceEgp ?? 0) * row.clinics) / 12), 0),
    expectedYearlyEgp: yearlyPriced.reduce((sum, row) => sum + (row.yearlyPriceEgp ?? 0) * row.clinics, 0),
    missingPrice: perStage.filter((row) => row.clinics > 0 && row.monthlyPriceEgp === null).map((row) => row.key),
    unassignedClinics: clinics.filter((clinic) => !clinic.stageKey || !known.has(clinic.stageKey as StageKey)).length,
  };
}
