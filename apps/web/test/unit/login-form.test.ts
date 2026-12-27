import { describe, expect, it } from 'vitest';
import { cleanIdentifier, loginErrorText, refusedCredentials } from '../../app/_components/LoginForm';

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

  it('treats 400, 401 and 403 as wrong credentials, and says so without blaming the server', () => {
    for (const status of [400, 401, 403]) {
      expect(loginErrorText({ ok: false, status })).toContain('غلط');
      expect(loginErrorText({ ok: false, status })).not.toContain('بيصحى');
    }
  });

  it('never calls a server failure a wrong password, and never calls it a sleeping site', () => {
    for (const status of [500, 502, 503, 504]) {
      expect(loginErrorText({ ok: false, status })).toContain('خطأ في السيرفر');
      expect(loginErrorText({ ok: false, status })).not.toContain('غلط');
    }
  });

  it('keeps the four cases apart: network, throttle, credentials, server', () => {
    const texts = [
      loginErrorText({ ok: false, status: 0, networkError: true }),
      loginErrorText({ ok: false, status: 429 }),
      loginErrorText({ ok: false, status: 401 }),
      loginErrorText({ ok: false, status: 500 }),
    ];
    expect(new Set(texts).size).toBe(4);
  });

  it('knows which answers are about the person’s typing, so the field can keep what they wrote', () => {
    for (const status of [400, 401, 403]) expect(refusedCredentials({ ok: false, status })).toBe(true);
    expect(refusedCredentials({ ok: false, status: 500 })).toBe(false);
    expect(refusedCredentials({ ok: false, status: 0, networkError: true })).toBe(false);
  });
});
