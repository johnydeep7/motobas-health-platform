import { describe, expect, it } from 'vitest';
import { arabicFigure, normalizeDigits, normalizePhone } from '../../app/_lib/digits';

describe('normalizeDigits', () => {
  it('turns Arabic-Indic digits into the ASCII ones the API stores', () => {
    expect(normalizeDigits('٠١٠١٢٣٤٥٦٧٨٩')).toBe('010123456789');
  });

  it('turns Extended Arabic-Indic digits into ASCII as well', () => {
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });

  it('leaves Latin digits and other characters alone', () => {
    expect(normalizeDigits('MTB-10BA8FDBBF')).toBe('MTB-10BA8FDBBF');
  });

  it('normalizes a mixed string without touching the letters around the digits', () => {
    expect(normalizeDigits('كود ٤٢ ثم 42')).toBe('كود 42 ثم 42');
  });
});

describe('normalizePhone', () => {
  it('drops the spaces, brackets and dashes people type', () => {
    expect(normalizePhone('010 0441 9520')).toBe('01004419520');
    expect(normalizePhone('(010) 0441-9520')).toBe('01004419520');
  });

  it('normalizes Arabic digits and separators in one pass', () => {
    expect(normalizePhone('٠١٠ ٠٤٤١٩٥٢٠')).toBe('01004419520');
  });

  it('keeps a leading plus so an international number stays dialable', () => {
    expect(normalizePhone('+20 100 441 9520')).toBe('+201004419520');
  });

  it('returns an empty string for an empty input', () => {
    expect(normalizePhone('')).toBe('');
  });
});

describe('arabicFigure', () => {
  it('spells a zero instead of drawing a dot', () => {
    expect(arabicFigure(0)).toBe('مفيش');
    expect(arabicFigure('0')).toBe('مفيش');
    expect(arabicFigure(0, 'صفر')).toBe('صفر');
  });

  it('keeps every other figure in Arabic-Indic digits', () => {
    expect(arabicFigure(1)).toBe('١');
    expect(arabicFigure(5)).toBe('٥');
    expect(arabicFigure(128)).toBe('١٢٨');
    expect(arabicFigure(12.5)).toBe('١٢.٥');
  });
});
