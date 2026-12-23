'use client';

import { apiBase } from './api-base';

/**
 * Where a visitor arrived from: one short tag, remembered on this device.
 *
 * A link the owner shares in a WhatsApp group or on Facebook can carry `?src=whatsapp`, and a plain link from Google
 * is recognised by the referrer. First touch wins, so a visit that starts in a group and books an hour later is still
 * counted for that group; nothing about the person is stored, only the tag.
 */
export type Channel = 'WHATSAPP' | 'FACEBOOK' | 'INSTAGRAM' | 'TIKTOK' | 'GOOGLE' | 'DIRECT' | 'OTHER';

const CHANNEL_KEY = 'motobas.channel.v1';
const TAGGED: Record<string, Channel> = {
  whatsapp: 'WHATSAPP',
  wa: 'WHATSAPP',
  whats: 'WHATSAPP',
  facebook: 'FACEBOOK',
  fb: 'FACEBOOK',
  instagram: 'INSTAGRAM',
  ig: 'INSTAGRAM',
  tiktok: 'TIKTOK',
  google: 'GOOGLE',
  direct: 'DIRECT',
};

/** The tag in the link the visitor followed, if it names a channel we count. */
function fromTag(): Channel | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get('src') ?? params.get('utm_source') ?? '').trim().toLowerCase();
    return raw ? (TAGGED[raw] ?? null) : null;
  } catch {
    return null;
  }
}

/** The site that sent them: WhatsApp's own in-app browser, Facebook, Instagram, TikTok, or a search engine. */
function fromReferrer(): Channel {
  try {
    const referrer = document.referrer;
    if (!referrer) return 'DIRECT';
    const host = new URL(referrer).hostname.toLowerCase();
    if (host === window.location.hostname) return 'DIRECT';
    if (/whatsapp|wa\.me/.test(host)) return 'WHATSAPP';
    if (/facebook|fb\./.test(host)) return 'FACEBOOK';
    if (/instagram/.test(host)) return 'INSTAGRAM';
    if (/tiktok/.test(host)) return 'TIKTOK';
    if (/google\./.test(host)) return 'GOOGLE';
    return 'OTHER';
  } catch {
    return 'OTHER';
  }
}

export function arrivalChannel(): Channel {
  try {
    const stored = localStorage.getItem(CHANNEL_KEY) as Channel | null;
    if (stored) return stored;
  } catch {
    /* ignore */
  }
  const channel = fromTag() ?? fromReferrer();
  try {
    localStorage.setItem(CHANNEL_KEY, channel);
  } catch {
    /* ignore */
  }
  return channel;
}

type TrackEvent =
  | { type: 'PAGE_VIEW' | 'PROVIDER_VIEW' | 'PLACE_VIEW' | 'BOOKING_STARTED' | 'SEARCH' }
  | { type: 'CONTACT_TAP'; contactKind: 'CALL' | 'WHATSAPP' | 'DIRECTIONS' }
  | {
      type:
        | 'ANNOUNCEMENT_VIEW'
        | 'ANNOUNCEMENT_DISMISS'
        | 'ANNOUNCEMENT_CLICK'
        | 'INSTALL_TAP'
        | 'APP_INSTALLED'
        | 'SAVED_BOOKING_OPEN'
        | 'BOOKING_CONFIRMED';
      detail?: string;
    };
export type Payload = TrackEvent & { organizationId?: string; directoryListingId?: string; detail?: string };

/** Privacy-safe usage counter. Fire-and-forget; it must never break the page. */
export function track(event: Payload) {
  try {
    void fetch(`${apiBase}/analytics/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...event, channel: arrivalChannel() }),
      keepalive: true,
      cache: 'no-store',
    }).catch(() => undefined);
  } catch {
    /* ignore */
  }
}
