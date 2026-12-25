import { describe, expect, it } from 'vitest';
import { API_ERRORS, errorText, errorTextIsComplete } from '../../../../packages/contracts/src/errors';
import { serverErrorText } from '../../app/_lib/server-error';

/**
 * The refusal list the site and the app read. Each rule here is one a screen relies on: a code always has words in both
 * languages, the Arabic never carries an English sentence, and a value the sentence needs is either filled or the line
 * is not shown at all.
 */

const codes = Object.keys(API_ERRORS);

describe('the shared refusal list', () => {
  it('has words in both languages for every code', () => {
    for (const code of codes) {
      expect(API_ERRORS[code].ar.trim().length, code).toBeGreaterThan(3);
      expect(API_ERRORS[code].en.trim().length, code).toBeGreaterThan(3);
    }
  });

  it('writes the Arabic in Arabic, with no English sentence in it', () => {
    for (const code of codes) {
      // Two Latin words in a row inside an Arabic line is an English sentence that was not translated.
      expect(API_ERRORS[code].ar, code).not.toMatch(/[A-Za-z]{3,}\s+[A-Za-z]{3,}/);
    }
  });

  it('fills the values a sentence asks for', () => {
    expect(errorText('BOOKING_PREFERRED_TIME_TOO_FAR', { days: 30 })).toContain('30');
    expect(errorTextIsComplete(errorText('BOOKING_PREFERRED_TIME_TOO_FAR', { days: 30 }))).toBe(true);
    expect(errorTextIsComplete(errorText('BOOKING_PREFERRED_TIME_TOO_FAR', {}))).toBe(false);
    expect(errorText('TOO_LATE_TO_CHANGE', { hours: 2 }, 'en')).toContain('2');
  });

  it('says nothing for a code it does not know', () => {
    expect(errorText('NOT_A_CODE_YET')).toBeNull();
    expect(errorText(null)).toBeNull();
    expect(errorText('')).toBeNull();
  });
});

describe('what a screen shows for a refusal', () => {
  it('writes Arabic for a coded refusal, whatever English the API sent', () => {
    expect(serverErrorText({ code: 'BOOKING_SLOT_TAKEN', message: 'Selected time is no longer available' })).toBe(
      API_ERRORS.BOOKING_SLOT_TAKEN.ar,
    );
  });

  it('keeps the API’s own Arabic when it sent one', () => {
    expect(serverErrorText({ message: 'English line', messageAr: 'جملة عربية' })).toBe('جملة عربية');
  });

  it('falls back to the old field-rule map, then to the caller’s line', () => {
    expect(serverErrorText({ message: 'opensAt must be HH:MM' })).toContain('وقت الفتح');
    expect(serverErrorText({ message: '' }, 'مقدرناش نحفظ.')).toBe('مقدرناش نحفظ.');
  });
});
