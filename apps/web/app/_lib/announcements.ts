'use client';

import { apiBase } from './api-base';

/**
 * The announcements the owner writes in the admin panel, as the site reads them.
 *
 * Nothing here runs before the page has painted: the components that use this ask for the list after mounting, and an
 * announcement is never allowed to delay or break a page. What the visitor dismissed, and whether they have actually
 * booked on this device, are kept in localStorage next to the booking reference the site already remembers.
 */
export type Announcement = {
  id: string;
  text: string;
  style: 'BAR' | 'MODAL';
  /** PAGE_LOAD: show it as the page opens. AFTER_BOOKING: only after a booking, on a phone, until dismissed. */
  trigger: 'PAGE_LOAD' | 'AFTER_BOOKING';
  dismissible: boolean;
  button: { label: string; url: string } | null;
};

const DISMISSED = 'motobas.dismissed-announcements.v1';
const BOOKED = 'motobas.booked.v1';
/** One bar and one modal are shown; more than a few live at once is a queue, not a page. */
const MAX_SHOWN = 5;

const readList = (key: string): string[] => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export const dismissedAnnouncementIds = (): string[] => readList(DISMISSED);

/** Remembered on this device only. A failure (private mode, full quota) only means it asks again next time. */
export function rememberAnnouncementDismissed(id: string) {
  try {
    const ids = dismissedAnnouncementIds().filter((x) => x !== id);
    localStorage.setItem(DISMISSED, JSON.stringify([id, ...ids].slice(0, 50)));
  } catch {
    /* ignore */
  }
}

/**
 * The site marks this once a booking really went through. It is what makes the install prompt wait for something real
 * instead of shouting at a first-time visitor, and it is a timestamp, not an identity.
 */
export function markBookedNow() {
  try {
    localStorage.setItem(BOOKED, new Date().toISOString());
  } catch {
    /* ignore */
  }
}

export function hasBookedOnThisDevice(): boolean {
  try {
    return Boolean(localStorage.getItem(BOOKED));
  } catch {
    return false;
  }
}

/** Only what the endpoint promises is accepted, so a changed or broken response cannot render an empty box. */
export function isAnnouncement(value: unknown): value is Announcement {
  const a = value as Partial<Announcement> | null;
  if (!a || typeof a.id !== 'string' || typeof a.text !== 'string' || !a.text.trim().length) return false;
  if (a.style !== 'BAR' && a.style !== 'MODAL') return false;
  if (a.trigger !== 'PAGE_LOAD' && a.trigger !== 'AFTER_BOOKING') return false;
  if (typeof a.dismissible !== 'boolean') return false;
  if (a.button === null) return true;
  const button = a.button as { label?: unknown; url?: unknown } | undefined;
  return Boolean(button && typeof button.label === 'string' && typeof button.url === 'string');
}

/** The live list for this audience. Never throws: an announcement is not worth an error on a working page. */
export async function fetchLiveAnnouncements(audience: 'web' | 'app'): Promise<Announcement[]> {
  try {
    const res = await fetch(`${apiBase}/announcements?audience=${audience}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return Array.isArray(data) ? data.filter(isAnnouncement).slice(0, MAX_SHOWN) : [];
  } catch {
    return [];
  }
}

/** A phone, as far as an announcement is concerned: a small screen and no mouse. A desktop browser is never offered it. */
export function isPhone(): boolean {
  try {
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const narrow = window.innerWidth <= 820;
    const ua = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(navigator.userAgent);
    return (coarse && narrow) || (ua && narrow);
  } catch {
    return false;
  }
}
