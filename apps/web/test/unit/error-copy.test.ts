import { describe, expect, it } from 'vitest';
import { API_ERRORS, errorText, errorTextIsComplete } from '../../../../packages/contracts/src/errors';

/**
 * كل كود خطأ في الـAPI: جملة عربية كاملة، من غير كلمة إنجليزي، ومتغيّراتها بتتحط في مكانها.
 *
 * The list in `packages/contracts/src/errors.ts` is what a screen shows when the API refuses a request. A code with no
 * Arabic line falls back to the API's English, a line with a Latin word in it reads as a half-translated screen, and a
 * placeholder that never gets a value prints `{phone}` to a patient. None of those show up in a type check, so they are
 * checked here, over every code in the list.
 */
const CODES = Object.keys(API_ERRORS);

/** A value for every placeholder the line carries, so the sentence can be completed and compared. */
function paramsOf(line: string): Record<string, string> {
  const names = [...line.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  return Object.fromEntries(names.map((name) => [name, name === 'minutes' || name === 'hours' ? '٤' : 'قيمة']));
}

describe('رسائل الأخطاء المشتركة', () => {
  it('has a line for every code, in both languages', () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const entry = API_ERRORS[code];
      expect(entry.ar.trim(), `${code} has no Arabic line`).not.toBe('');
      expect(entry.en.trim(), `${code} has no English line`).not.toBe('');
    }
  });

  it('never leaves a Latin word in the Arabic line', () => {
    // The file formats are the exception, and they are written the way the patient sees them on their own computer:
    // «JPG أو PNG» is not a half-translated sentence, it is the names of the formats. Everything else has to be Arabic.
    const FORMATS = /\b(JPG|JPEG|PNG|WebP|PDF|HEIC)\b/g;
    for (const code of CODES) {
      // The placeholders are stripped first: `{days}` is a value waiting to be filled, not a word on a screen. What is
      // left is what a patient reads, and two Latin letters in a row there is a word, not a unit.
      const readable = API_ERRORS[code].ar.replace(/\{\w+\}/g, '').replace(FORMATS, '');
      expect(readable, `${code}: ${API_ERRORS[code].ar}`).not.toMatch(/[A-Za-z]{2,}/);
    }
  });

  it('fills every value it names, and leaves nothing half-filled', () => {
    for (const code of CODES) {
      const raw = API_ERRORS[code].ar;
      const filled = errorText(code, paramsOf(raw), 'ar');
      expect(filled, `${code} has no sentence`).toBeTruthy();
      expect(errorTextIsComplete(filled), `${code} still shows a placeholder: ${filled}`).toBe(true);
      expect(filled, `${code} kept its braces`).not.toMatch(/[{}]/);
    }
  });

  it('answers null for a code it does not know, so the caller can fall back', () => {
    expect(errorText('SOMETHING_NEW')).toBeNull();
    expect(errorText(null)).toBeNull();
    expect(errorTextIsComplete(null)).toBe(false);
  });
});
