import { createHash } from 'node:crypto';

/**
 * The booking notice: the short Arabic statement a patient reads and agrees to before a booking is confirmed, and the
 * record of that agreement.
 *
 * The API serves the words (GET /bookings/consent) and the booking page renders them from that response, so the text a
 * patient saw and the text stored on the booking are the same string. It is the same story as /privacy, shortened:
 * change one and check the other. Nothing here may promise more than the platform does.
 *
 * Changing the text means a new VERSION, never an edit under the old one. Every booking keeps the version, the exact
 * text and the instant of the agreement, so an agreement can be produced later without guessing what was on screen.
 */
export const BOOKING_CONSENT_VERSION = '2026-12-11';

const TITLE = 'قبل ما تأكد الحجز';
const INTRO = 'الحجز عندنا من غير حساب، ومحتاجين منك حاجتين بس: اسمك ورقم موبايلك، ومعاهم الخدمة اللي اخترتها والميعاد.';
const POINTS = [
  'بنبعت الاسم والرقم والخدمة والميعاد للعيادة اللي حجزت عندها، عشان تعرف مين جاي في الميعاد وتستقبلك، وتكلمك لو حصل تغيير.',
  'بنستخدم رقمك في تأكيد الحجز والتذكير بالميعاد، ولو الميعاد اتغيّر أو الحجز اتلغى.',
  'مفيش حساب للمريض ومفيش بريد إلكتروني، ومش بنطلب الرقم القومي ولا تاريخ مرضي ولا نتائج تحاليل، ومفيش خانة في الحجز بتكتب فيها تفاصيل صحية.',
  'تقدر تمسح اسمك ورقمك من الحجز في أي وقت من صفحة إدارة الحجز بنفس رمز الإدارة، والحجز بيفضل في يوم العيادة من غير بياناتك.',
  'التفاصيل الكاملة عن البيانات ومين بيشوفها وفين بتتخزن وحقوقك موجودة في سياسة الخصوصية.',
];
const AGREE_LABEL = 'قرأت الكلام ده، وموافق على حجز الميعاد بالبيانات دي.';
const PRIVACY_PATH = '/privacy';
const PRIVACY_LABEL = 'سياسة الخصوصية';

/** One canonical string: the title, the intro and every point, in the order the page shows them. */
export const BOOKING_CONSENT_TEXT = [TITLE, INTRO, ...POINTS].join('\n\n');
/** Lets a stored row be checked against the text it names, even after the wording changes. */
export const BOOKING_CONSENT_SHA256 = createHash('sha256').update(BOOKING_CONSENT_TEXT, 'utf8').digest('hex');

export interface BookingNotice {
  version: string;
  title: string;
  intro: string;
  points: string[];
  agreeLabel: string;
  privacyPath: string;
  privacyLabel: string;
  /** The exact string stored with an agreement, so a caller can show precisely what will be recorded. */
  text: string;
}

/** What the booking page renders, and what the patient's agreement is checked against. */
export function bookingNotice(): BookingNotice {
  return {
    version: BOOKING_CONSENT_VERSION,
    title: TITLE,
    intro: INTRO,
    points: [...POINTS],
    agreeLabel: AGREE_LABEL,
    privacyPath: PRIVACY_PATH,
    privacyLabel: PRIVACY_LABEL,
    text: BOOKING_CONSENT_TEXT,
  };
}
