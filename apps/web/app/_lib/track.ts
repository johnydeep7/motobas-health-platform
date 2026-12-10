'use client';

import { apiBase } from './api-base';

type TrackEvent =
  | { type: 'PAGE_VIEW' | 'PROVIDER_VIEW' }
  | { type: 'CONTACT_TAP'; contactKind: 'CALL' | 'WHATSAPP' | 'DIRECTIONS' }
  | { type: 'ANNOUNCEMENT_VIEW' | 'ANNOUNCEMENT_DISMISS' | 'ANNOUNCEMENT_CLICK' | 'INSTALL_TAP' | 'APP_INSTALLED' | 'SAVED_BOOKING_OPEN'; detail?: string };
export type Payload = TrackEvent & { organizationId?: string; directoryListingId?: string };

/** Privacy-safe usage counter. Fire-and-forget; it must never break the page. */
export function track(event: Payload) {
  try {
    void fetch(`${apiBase}/analytics/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event), keepalive: true, cache: 'no-store' }).catch(() => undefined);
  } catch { /* ignore */ }
}
