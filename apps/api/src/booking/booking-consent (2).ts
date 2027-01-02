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
export const BOOKING_CONSENT_VERSION = '2027-01-02.1';

const TITLE = 'قبل ما تأكد الحجز';
const INTRO =
  'الحجز عندنا من غير حساب. بناخد اسمك ورقم موبايلك والخدمة والميعاد، عشان العيادة تعرف مين جاي في الميعاد ده وتستقبلك، وتكلمك لو حصل تغيير.';
const POINTS = [
  'الحجز مجاني للمريض، ومفيش أي رسوم على الحجز نفسه. وأي رسوم على الخدمة بتبقى من العيادة، وبتتقال لك قبل ما تأكد الحجز.',
  'تاريخ الميلاد والنوع اختياريين. لو كتبتهم بيساعدوا العيادة في تقاريرها، والحجز بيمشي من غيرهم.',
  'العيادة اللي حجزت عندها بتشوف اسمك ورقمك والخدمة والميعاد. وعيادة تانية ما بتشوفش حجزك.',
  'بعد الزيارة العيادة ممكن تكتب ملاحظة قصيرة عليها، وإنت أو العيادة ممكن ترفعوا مرفقات. الاتنين اختياريين، وبتشوفهم إنت والعيادة اللي كتبتهم بس، وعيادة تانية ما بتشوفهمش.',
  'ولو فتحت حساب مريض وكتبت ملفك الطبي، الملف ده بتاعك: بتشوفه وتعدّله وتمسحه في أي وقت. الدكتور بيشوفه من زيارة مؤكدة ليه هو، وبعد ما العيادة تتأكد من رقمك، وبيتقفل بعد ٣٠ يوم من الزيارة. والحجز شغال من غير حساب ومن غير ملف.',
  'تقدر تلغي من رابط متابعة الحجز من غير رسوم، والإلغاء بيقفل قبل الميعاد بالمدة اللي العيادة حددتها — والافتراضي ساعتين.',
  'بنحتفظ ببيانات الحجز وملاحظات الزيارة والمرفقات ٢٤ شهر من تاريخ الميعاد، وبعدها بتتمسح. الملف الطبي بيفضل لحد ما تمسحه إنت أو تقفل حسابك. ورسايل التواصل اللي بتبعتها لنا بتتمسح بعد ١٢ شهر.',
  'تقدر تمسح اسمك ورقمك من الحجز في أي وقت من صفحة «حذف بياناتك» برقم الحجز ورمز الإدارة، والحجز بيفضل في يوم العيادة من غير بياناتك.',
  'التفاصيل الكاملة عن البيانات وحقوقك في سياسة الخصوصية.',
];
const AGREE_LABEL = 'قرأت الكلام ده، وموافق على الحجز بالبيانات دي.';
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
