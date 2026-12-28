/**
 * «المعمل»: a laboratory's own work — a request for a test comes in, the sample is taken, the result is produced and
 * handed over. That is not a clinic's day and not a pharmacy's shelf, so the words, the states and the one legal move
 * from each state live here, in one file the API, the lab screen and the patient's page all read.
 *
 * The reason it is one file: a status a screen calls «جاهز للتسليم» while the API calls it something else is how a
 * patient is told twice that his result is not ready yet.
 */

import { arabicDigits } from './facility';

export type LabOrderStatus = 'REQUESTED' | 'IN_PROGRESS' | 'READY' | 'DELIVERED' | 'CANCELLED';

/** The five states of a lab request, in the words the lab and the patient both read. */
export const LAB_ORDER_STATUS_AR: Record<string, string> = {
  REQUESTED: 'طلب جديد',
  IN_PROGRESS: 'شغال عليه',
  READY: 'جاهز للتسليم',
  DELIVERED: 'اتسلّم',
  CANCELLED: 'اتلغى',
};

export const labOrderStatusLabel = (status: string | null | undefined): string =>
  LAB_ORDER_STATUS_AR[status ?? ''] ?? 'طلب تحليل';

/**
 * The three queues the lab works through, in the order the work moves. «اتسلّم» and «اتلغى» are not queues: they are
 * what a request becomes after it leaves the third one, and the screen reaches them through the archive.
 */
export const LAB_QUEUES: { key: LabOrderStatus; label: string; hint: string }[] = [
  { key: 'REQUESTED', label: 'طلبات واردة', hint: 'طلبات جديدة محتاجة تتدخل الشغل.' },
  { key: 'IN_PROGRESS', label: 'شغال عليها', hint: 'العينة اتسحبت والنتيجة لسه.' },
  { key: 'READY', label: 'جاهزة للتسليم', hint: 'النتيجة خلصت ومستنية صاحبها.' },
];

/**
 * The one move a request can make from each state. The API refuses anything else, so a screen cannot walk a delivered
 * result back to «طلب جديد» and lose the fact that the patient already has it.
 */
export const LAB_ORDER_MOVES: Record<string, LabOrderStatus[]> = {
  REQUESTED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['READY', 'CANCELLED'],
  READY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function canMoveLabOrder(from: string | null | undefined, to: string | null | undefined): boolean {
  return (LAB_ORDER_MOVES[from ?? ''] ?? []).includes((to ?? '') as LabOrderStatus);
}

/** What the lab presses to make each move, in the lab's own words. */
export const LAB_MOVE_AR: Record<string, string> = {
  IN_PROGRESS: 'ابدأ الشغل',
  READY: 'النتيجة جاهزة',
  DELIVERED: 'اتسلّمت',
  CANCELLED: 'إلغاء',
};

/**
 * The sample a test needs. A fixed list rather than free text, so «دم» on the lab's screen is the same word on the
 * patient's page and in the order, and a filter or a count can be built on it later.
 */
export const LAB_SAMPLE_AR: Record<string, string> = {
  BLOOD: 'دم',
  URINE: 'بول',
  STOOL: 'براز',
  SWAB: 'مسحة',
  SERUM: 'سيرم',
  OTHER: 'عينة تانية',
};

export const LAB_SAMPLE_KEYS: string[] = Object.keys(LAB_SAMPLE_AR);

/** The sample in a patient's words; an unknown or empty value says the lab will say what it needs. */
export const sampleLabel = (key: string | null | undefined): string =>
  LAB_SAMPLE_AR[key ?? ''] ?? 'المعمل هيقولك نوع العينة';

const dayWord = (n: number): string => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${arabicDigits(n)} أيام` : `${arabicDigits(n)} يوم`);

/**
 * How long the result takes, said the way a person says it: «خلال ٣ ساعات», «خلال يومين». A test with no stated time
 * says so instead of promising «خلال ٠ ساعة».
 */
export function turnaroundLabel(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours) || hours <= 0) return 'مدة النتيجة مش مسجّلة';
  if (hours < 24) return hours === 1 ? 'خلال ساعة' : `خلال ${arabicDigits(hours)} ساعات`;
  return `خلال ${dayWord(Math.ceil(hours / 24))}`;
}

/**
 * The reference a patient quotes at the lab. It is derived from the row's own id, so it is stable, unique, and short
 * enough to read over the phone; it carries nothing about the patient.
 */
export function labOrderReference(id: string): string {
  return `LAB-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** A request that is still the lab's work: what the three queues hold, and what a count on a tab means. */
export function labOrderIsOpen(status: string | null | undefined): boolean {
  return status === 'REQUESTED' || status === 'IN_PROGRESS' || status === 'READY';
}
