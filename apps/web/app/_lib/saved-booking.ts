'use client';

/**
 * The booking this browser made, so "حجوزاتي" opens it instead of asking for the reference and the code again.
 *
 * Same pair the app keeps in the keychain: the public reference and the one-time management token the API returned when
 * the booking was created. It stays on this device only, it is what lets the patient cancel or move their own booking,
 * and there is a visible way to forget it.
 */
export type SavedBooking = { reference: string; token: string; savedAt: string };

const KEY = 'motobas.my-booking.v1';

export function loadSavedBooking(): SavedBooking | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const b = raw as Partial<SavedBooking> | null;
    if (!b || typeof b.reference !== 'string' || typeof b.token !== 'string') return null;
    if (!b.reference.trim() || !b.token.trim()) return null;
    return { reference: b.reference, token: b.token, savedAt: typeof b.savedAt === 'string' ? b.savedAt : '' };
  } catch {
    return null;
  }
}

export function saveBookingHere(reference: string, token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ reference, token, savedAt: new Date().toISOString() }));
  } catch {
    /* private mode or full quota: the booking still works, the patient just types the code next time */
  }
}

export function forgetSavedBooking() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
