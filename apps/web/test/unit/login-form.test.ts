import { describe, expect, it } from 'vitest';
import { cleanIdentifier, loginErrorText } from '../../app/_components/LoginForm';

describe('cleanIdentifier', () => {
  it('turns Arabic-Indic digits in a phone number into Latin ones', () => {
    expect(cleanIdentifier('٠١٠٠٤٤١٩٥٢٠')).toBe('01004419520');
  });

  it('strips the spaces, dashes and brackets people type around a phone number', () => {
    expect(cleanIdentifier(' 0100-441 9520 ')).toBe('01004419520');
  });

  it('keeps a leading plus on an international number', () => {
    expect(cleanIdentifier('+20 100 441 9520')).toBe('+201004419520');
  });

  it('only trims an email and never strips its characters', () => {
    expect(cleanIdentifier('  owner@clinic.example ')).toBe('owner@clinic.example');
    expect(cleanIdentifier('owner+lab@clinic.example')).toBe('owner+lab@clinic.example');
  });

  it('leaves something that is neither a phone nor an email as typed', () => {
    expect(cleanIdentifier('  جوهاني  ')).toBe('جوهاني');
  });
});

describe('loginErrorText', () => {
  it('tells the user when the server is unreachable', () => {
    expect(loginErrorText({ ok: false, status: 0, networkError: true })).toContain('مفيش اتصال');
  });

  it('asks a rate-limited user to wait instead of blaming the password', () => {
    expect(loginErrorText({ ok: false, status: 429 })).toContain('ربع ساعة');
  });

  it('treats 401 and 400 as wrong credentials', () => {
    expect(loginErrorText({ ok: false, status: 401 })).toContain('غلط');
    expect(loginErrorText({ ok: false, status: 400 })).toContain('غلط');
  });

  it('explains the free-tier cold start on 502, 503 and 504', () => {
    for (const status of [502, 503, 504]) expect(loginErrorText({ ok: false, status })).toContain('بيصحى');
  });

  it('falls back to a plain message for anything else', () => {
    expect(loginErrorText({ ok: false, status: 500 })).toContain('مشكلة غير متوقعة');
  });
});
