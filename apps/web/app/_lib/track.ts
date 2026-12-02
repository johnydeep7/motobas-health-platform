'use client';

import { apiBase } from './api-base';

type TrackEvent = { type: 'PAGE_VIEW' | 'PROVIDER_VIEW' | 'CONTACT_TAP'; organizationId?: string; directoryListingId?: string; contactKind?: 'CALL' | 'WHATSAPP' | 'DIRECTIONS' };

/** Privacy-safe usage counter. Fire-and-forget; it must never break the page. */
export function track(event: TrackEvent) {
  try {
    void fetch(`${apiBase}/analytics/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event), keepalive: true, cache: 'no-store' }).catch(() => undefined);
  } catch { /* ignore */ }
}
