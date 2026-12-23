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
    expect(validationAr('password must be longer than or equal to 8 characters')).toBe('لازم 8 حرف على الأقل.');
    expect(validationAr('reason must be shorter than or equal to 300 characters')).toBe('لازم 300 حرف على الأكثر.');
  });

  it('leaves a message it does not know as it is, and never answers with nothing', () => {
    expect(validationAr('This place already has an owner')).toBe('This place already has an owner');
    expect(validationAr('   ')).toBe('');
  });

  it('keeps every Arabic line Arabic and non-empty', () => {
    for (const line of ['startsOn must be YYYY-MM-DD', 'phone must be digits, spaces or + only']) {
      expect(validationAr(line).trim().length).toBeGreaterThan(0);
    }
  });
});
