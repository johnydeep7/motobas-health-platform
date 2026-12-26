import { Platform } from 'react-native';
import * as NativeStore from 'expo-secure-store';
import type { Membership } from './api';

export type SavedBooking = { ref: string; token: string; savedAt: string };
export type StaffSession = { token: string; refreshToken?: string; name: string; memberships: Membership[]; notice?: string };

// SecureStore is native only; the web build (used for previews) falls back to localStorage.
const SecureStore = {
  getItemAsync: async (k: string) => (Platform.OS === 'web' ? (globalThis.localStorage?.getItem(k) ?? null) : NativeStore.getItemAsync(k)),
  setItemAsync: async (k: string, v: string) => {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(k, v);
    else await NativeStore.setItemAsync(k, v);
  },
  deleteItemAsync: async (k: string) => {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(k);
    else await NativeStore.deleteItemAsync(k);
  },
};
const BOOKINGS = 'motobas.bookings.v1';
const STAFF = 'motobas.staff.v1';
const read = async <T>(key: string, fallback: T): Promise<T> => {
  try {
    const v = await SecureStore.getItemAsync(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

export const loadBookings = () => read<SavedBooking[]>(BOOKINGS, []);
export async function saveBooking(b: SavedBooking) {
  const all = (await loadBookings()).filter((x) => x.ref !== b.ref);
  await SecureStore.setItemAsync(BOOKINGS, JSON.stringify([b, ...all].slice(0, 50)));
}
export async function removeBooking(ref: string) {
  await SecureStore.setItemAsync(BOOKINGS, JSON.stringify((await loadBookings()).filter((x) => x.ref !== ref)));
}
const DISMISSED = 'motobas.dismissed-announcements.v1';
/** The announcements this device closed for good. Kept next to the booking data, in the same secure store. */
export const loadDismissedAnnouncements = () => read<string[]>(DISMISSED, []);
export async function dismissAnnouncement(id: string) {
  const ids = (await loadDismissedAnnouncements()).filter((x) => x !== id);
  await SecureStore.setItemAsync(DISMISSED, JSON.stringify([id, ...ids].slice(0, 50)));
}
const BOOKED = 'motobas.booked.v1';
/** A booking really went through on this device. A timestamp, not an identity. */
export const markBooked = () => SecureStore.setItemAsync(BOOKED, new Date().toISOString());

const PATIENT = 'motobas.patient.v1';
export type SavedPatient = { name: string; phone: string };
export const loadPatient = () => read<SavedPatient | null>(PATIENT, null);

/** The last texts the API answered with, so a screen shows the owner's words before the network is even asked. */
const TEXTS = 'motobas.texts.v1';
export const loadTextsCache = () => read<Record<string, string> | null>(TEXTS, null);
export const saveTextsCache = (texts: Record<string, string>) =>
  SecureStore.setItemAsync(TEXTS, JSON.stringify(texts)).catch(() => undefined);
export const savePatient = (p: SavedPatient) => SecureStore.setItemAsync(PATIENT, JSON.stringify(p));
/** Forget the name and number this device remembered for the booking form. */
export const clearPatient = () => SecureStore.deleteItemAsync(PATIENT);
/** Forget every booking saved on this device, after their details have been erased on the server. */
export const clearBookings = () => SecureStore.deleteItemAsync(BOOKINGS);
export const loadStaff = () => read<StaffSession | null>(STAFF, null);
export const saveStaff = (s: StaffSession) => SecureStore.setItemAsync(STAFF, JSON.stringify(s));
export const clearStaff = () => SecureStore.deleteItemAsync(STAFF);
