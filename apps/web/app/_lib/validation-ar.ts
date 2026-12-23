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
  [/must be longer than or equal to (\d+) characters/i, (m) => `لازم ${m[1]} حرف على الأقل.`],
  [/must be shorter than or equal to (\d+) characters/i, (m) => `لازم ${m[1]} حرف على الأكثر.`],
];

/**
 * The Arabic line for a validation message the API sent, or the message itself when it is one this file does not
 * know: an untranslated sentence he can still read beats a blank refusal.
 */
export function validationAr(message: string): string {
  const line = message.trim();
  if (!line) return '';
  const known = BY_MESSAGE[line];
  if (known) return known;
  for (const [rule, arabic] of BY_RULE) {
    const match = line.match(rule);
    if (match) return arabic(match);
  }
  return line;
}
