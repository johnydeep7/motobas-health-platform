import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetSavedBooking, loadSavedBooking, saveBookingHere } from '../../app/_lib/saved-booking';

const KEY = 'motobas.my-booking.v1';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('the booking this browser remembers', () => {
  it('keeps the reference and its token together', () => {
    saveBookingHere('MB-7788', 'tok-abc');
    const saved = loadSavedBooking();
    expect(saved?.reference).toBe('MB-7788');
    expect(saved?.token).toBe('tok-abc');
    expect(saved?.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('overwrites the previous booking, because only the latest is the one "حجوزاتي" should open', () => {
    saveBookingHere('MB-1', 'tok-1');
    saveBookingHere('MB-2', 'tok-2');
    expect(loadSavedBooking()?.reference).toBe('MB-2');
  });

  it('forgets it when the patient asks', () => {
    saveBookingHere('MB-1', 'tok-1');
    forgetSavedBooking();
    expect(loadSavedBooking()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('treats junk, half-written and blank entries as no booking', () => {
    localStorage.setItem(KEY, '{not json');
    expect(loadSavedBooking()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ reference: 'MB-1' }));
    expect(loadSavedBooking()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ reference: '  ', token: 'tok' }));
    expect(loadSavedBooking()).toBeNull();
  });
});
