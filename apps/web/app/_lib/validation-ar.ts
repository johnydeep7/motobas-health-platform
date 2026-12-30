// The API validates every field with a rule and names the rule in English when it refuses. Those lines reach a real
// screen: the branch hours, the logo and photo links, the ad's link and dates, the clinic's phone. The panel shows
// them through errOf, so this is where they become Arabic - the API keeps its own wording, and the integration tests
// that assert on it keep passing.

/** A rule the API states in English, with what the screen should say instead. */
const BY_MESSAGE: Record<string, string> = {
  'startsOn must be YYYY-MM-DD': 'تاريخ البداية لازم يكون بالشكل YYYY-MM-DD.',
  'endsOn must be YYYY-MM-DD': 'تاريخ النهاية لازم يكون بالشكل YYYY-MM-DD.',
  'opensAt must be HH:MM': 'وقت الفتح لازم يكون بالشكل HH:MM.',
  'closesAt must be HH:MM': 'وقت القفل لازم يكون بالشكل HH:MM.',
  'logoUrl must be an https link': 'رابط الشعار لازم يبدأ بـ https://',
  'photoUrls must be https links': 'روابط الصور لازم تبدأ بـ https://',
  'linkUrl must be an http or https address': 'اللينك لازم يبدأ بـ http:// أو https://',
  'buttonUrl must be an http(s) link': 'لينك الزرار لازم يبدأ بـ http:// أو https://',
  'mimeType must be image/jpeg, image/png or image/webp': 'الصورة لازم تكون JPG أو PNG أو WebP.',
  'phone must be digits, spaces or + only': 'رقم التليفون أرقام ومسافات و+ بس.',
};

/** The default wording class-validator uses when a field has no message of its own. */
const BY_RULE: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/\bmust be an email\b/i, () => 'الإيميل مش صحيح.'],
  [/must be longer than or equal to (\d+) characters/i, (m) => `لازم ${m[1]} أحرف على الأقل.`],
  [/must be shorter than or equal to (\d+) characters/i, (m) => `لازم ${m[1]} حرف على الأكثر.`],
  [/should not be empty/i, () => 'الحقل ده مطلوب.'],
  [/must be a string/i, () => 'القيمة لازم تكون نص.'],
  [/must be a number/i, () => 'القيمة لازم تكون رقم.'],
  [/must be an integer number/i, () => 'القيمة لازم تكون رقم صحيح.'],
  [/must be a boolean/i, () => 'القيمة لازم تكون صح أو خطأ.'],
  [/must be an array/i, () => 'القيمة لازم تكون قايمة.'],
  [/must be a UUID/i, () => 'المعرّف ده مش صحيح.'],
  [/must be a URL address/i, () => 'اللينك مش صحيح.'],
  [/must be a valid ISO 8601 date string/i, () => 'التاريخ مش صحيح.'],
  [/must be one of the following values: (.+)/i, (m) => `اختار واحدة من القيم المتاحة: ${m[1].replace(/,/g, '، ')}.`],
  [/must not be greater than (\d+)/i, (m) => `القيمة لازم تكون ${m[1]} أو أقل.`],
  [/must not be less than (\d+)/i, (m) => `القيمة لازم تكون ${m[1]} أو أكتر.`],
  [/must be a positive number/i, () => 'القيمة لازم تكون رقم موجب.'],
  [/must contain at least (\d+) elements/i, (m) => `لازم ${m[1]} عنصر على الأقل.`],
  [/must contain not more than (\d+) elements/i, (m) => `أقصى عدد ${m[1]} عنصر.`],
  [/must match (\/.*\/) regular expression/i, () => 'صيغة القيمة مش مظبوطة.'],
  [/property (\w+) should not exist/i, () => 'فيه حقل مش معروف في الطلب.'],
];

/** A line the API wrote in Arabic is its own answer: the clinic's own refusal, a reason, a name. It is not a rule
 * line to translate, and replacing it with a generic sentence would hide what the person needs to read. */
const HAS_ARABIC = /[\u0600-\u06FF]/;

/**
 * The Arabic line for a validation message the API sent, or the message itself when it is one this file does not
 * know: an untranslated sentence he can still read beats a blank refusal.
 */
export function validationAr(message: string): string {
  // A rule that fired on a nested field arrives with its path in front («branch.اختار القرية من القائمة»), and the
  // path is not part of the sentence: the screen showed that whole line as the error.
  const line = message.trim().replace(/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*\./, '');
  if (!line) return '';
  const known = BY_MESSAGE[line];
  if (known) return known;
  for (const [rule, arabic] of BY_RULE) {
    const match = line.match(rule);
    if (match) return arabic(match);
  }
  // A message the API already wrote in Arabic is its own answer, and it is shown as it is.
  if (HAS_ARABIC.test(line)) return line;
  // Nothing here may print English: a rule this file has not learned yet still answers in Arabic, and the English
  // line stays in the API's own response for the logs and the tests.
  return 'فيه حقل في البيانات مش مظبوط. راجع اللي كتبته وجرّب تاني.';
}
