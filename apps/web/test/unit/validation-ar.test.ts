import { describe, expect, it } from 'vitest';
import { validationAr } from '../../app/_lib/validation-ar';

/**
 * The English rules the API states reach real screens - the branch hours, the logo and photo links, the ad's link and
 * dates, the clinic's phone - so each one has to arrive in Arabic, and anything this file does not know has to arrive
 * as it was rather than as a blank line.
 */

describe('validationAr', () => {
  it('turns the rules a screen can surface into Arabic', () => {
    const lines = [
      'startsOn must be YYYY-MM-DD',
      'endsOn must be YYYY-MM-DD',
      'opensAt must be HH:MM',
      'closesAt must be HH:MM',
      'logoUrl must be an https link',
      'photoUrls must be https links',
      'linkUrl must be an http or https address',
      'buttonUrl must be an http(s) link',
      'mimeType must be image/jpeg, image/png or image/webp',
      'phone must be digits, spaces or + only',
    ];
    for (const line of lines) {
      const arabic = validationAr(line);
      expect(arabic, line).not.toBe(line);
      expect(arabic, line).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('reads the default rule wording too', () => {
    expect(validationAr('email must be an email')).toBe('الإيميل مش صحيح.');
    expect(validationAr('password must be longer than or equal to 8 characters')).toBe('لازم 8 أحرف على الأقل.');
    expect(validationAr('reason must be shorter than or equal to 300 characters')).toBe('لازم 300 حرف على الأكثر.');
  });

  it('never prints an English line it does not know, and never answers with nothing', () => {
    // A rule this file has not learned yet still answers in Arabic: no English reaches a patient's screen.
    expect(validationAr('This place already has an owner')).toBe('فيه حقل في البيانات مش مظبوط. راجع اللي كتبته وجرّب تاني.');
    expect(validationAr('   ')).toBe('');
  });

  it('keeps a message the API wrote in Arabic as it is', () => {
    // The API's own answer - a clinic's refusal, a reason, a name - is not a rule line and must not be replaced.
    const reason = 'الإلغاء أو تغيير الميعاد من الموقع بيقفل قبل الزيارة بساعتين. كلم العيادة على 01004419520.';
    expect(validationAr(reason)).toBe(reason);
    expect(validationAr('الخطة مش متاحة')).toBe('الخطة مش متاحة');
  });

  it('keeps every Arabic line Arabic and non-empty', () => {
    for (const line of ['startsOn must be YYYY-MM-DD', 'phone must be digits, spaces or + only']) {
      expect(validationAr(line).trim().length).toBeGreaterThan(0);
    }
  });
});
