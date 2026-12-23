import { cache } from 'react';
import { apiBase } from './api-base';
import { SITE_SETTINGS_TAG } from './site-settings-tag';
import { memoRead } from './ttl-cache';
import { SUPPORT_EMAIL } from './support';

/**
 * How a visitor reaches the owner, as he set it in the panel.
 *
 * Nothing here is written into the page: he edits the list of channels, and the page, the footer and the «تواصل» menu
 * in the header show it on the next visit. A channel he switches off is not rendered at all, so the site never shows a
 * number nobody answers.
 */
export type ContactLine = { label: string; value: string };

/** The kinds of channel the site knows how to open. Anything else is not rendered. */
export type ChannelType = 'whatsapp' | 'telegram' | 'phone' | 'email' | 'link';

export type ContactChannel = { id: string; type: ChannelType; label: string; value: string; enabled: boolean };

export type SiteContact = {
  publicEmail: string | null;
  publicPhone: string | null;
  publicWhatsapp: string | null;
  extraLines: ContactLine[];
  channels: ContactChannel[];
};

export const EMPTY_SITE_CONTACT: SiteContact = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [], channels: [] };

/**
 * If the API cannot answer, the page keeps the address it already showed instead of losing its only way to be
 * reached. This is a fallback for an outage, not a second copy of his settings.
 */
const FALLBACK: SiteContact = {
  ...EMPTY_SITE_CONTACT,
  publicEmail: SUPPORT_EMAIL,
  channels: [{ id: 'email', type: 'email', label: 'البريد الإلكتروني', value: SUPPORT_EMAIL, enabled: true }],
};

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const CHANNEL_TYPES: ChannelType[] = ['whatsapp', 'telegram', 'phone', 'email', 'link'];
const isChannelType = (value: unknown): value is ChannelType => typeof value === 'string' && (CHANNEL_TYPES as string[]).includes(value);

function readChannels(value: unknown): ContactChannel[] {
  if (!Array.isArray(value)) return [];
  const rows: ContactChannel[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const channel = row as Partial<ContactChannel>;
    if (!isChannelType(channel.type)) continue;
    const label = text(channel.label);
    const raw = text(channel.value);
    if (!label || !raw) continue;
    rows.push({
      id: text(channel.id) ?? `${channel.type}-${rows.length}`,
      type: channel.type,
      label,
      value: raw,
      enabled: channel.enabled !== false,
    });
    if (rows.length === 8) break;
  }
  return rows;
}

/** A row that predates the editor: the three columns he saved before, in the order the menu shows them. */
function deriveChannels(data: Partial<SiteContact>): ContactChannel[] {
  const rows: ContactChannel[] = [];
  if (data.publicWhatsapp) rows.push({ id: 'whatsapp', type: 'whatsapp', label: 'واتساب', value: data.publicWhatsapp, enabled: true });
  if (data.publicPhone) rows.push({ id: 'phone', type: 'phone', label: 'اتصال', value: data.publicPhone, enabled: true });
  if (data.publicEmail) rows.push({ id: 'email', type: 'email', label: 'البريد الإلكتروني', value: data.publicEmail, enabled: true });
  (data.extraLines ?? []).forEach((line, index) =>
    rows.push({ id: `line-${index}`, type: 'link', label: line.label, value: line.value, enabled: true }),
  );
  return rows;
}

/** The read itself. It throws rather than answering the fallback, so a failure is not what the memo keeps. */
async function readSiteContact(): Promise<SiteContact> {
  const response = await fetch(`${apiBase}/public/site-contact`, { next: { revalidate: 60, tags: [SITE_SETTINGS_TAG] } });
  if (!response.ok) throw new Error(`site-contact ${response.status}`);
  const data = (await response.json()) as Partial<SiteContact>;
  const extraLines = Array.isArray(data.extraLines)
    ? data.extraLines
        .map((line) => ({ label: text(line?.label) ?? '', value: text(line?.value) ?? '' }))
        .filter((line) => line.label && line.value)
        .slice(0, 6)
    : [];
  const channels = readChannels(data.channels);
  return {
    publicEmail: text(data.publicEmail),
    publicPhone: text(data.publicPhone),
    publicWhatsapp: text(data.publicWhatsapp),
    extraLines,
    channels: channels.length
      ? channels.filter((channel) => channel.enabled)
      : deriveChannels({
          publicEmail: text(data.publicEmail),
          publicPhone: text(data.publicPhone),
          publicWhatsapp: text(data.publicWhatsapp),
          extraLines,
        }),
  };
}

/**
 * How a visitor reaches the owner, read at most once a minute for the whole process. Every page draws the footer, so
 * this used to be one more round trip on every page view of the site; a minute is short enough that a number he adds
 * shows up while he is still looking at the page.
 */
export const getSiteContact = cache(async (): Promise<SiteContact> => {
  try {
    return await memoRead('site-contact', readSiteContact);
  } catch {
    return FALLBACK;
  }
});

/** A number as it can be dialled: spaces and dashes are for reading, not for the dialler. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
/** wa.me needs the international number in digits only. */
export const whatsappHref = (number: string) => `https://wa.me/${number.replace(/\D/g, '')}`;
export const isLink = (value: string) => /^https?:\/\//i.test(value);
/** An extra line is a link when he wrote a URL, an address when it looks like one, and plain text otherwise. */
export const lineHref = (value: string) =>
  isLink(value) ? value : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? `mailto:${value}` : undefined;

/** The Telegram link for a handle he wrote as @name, as t.me/name, or as a full URL. */
export const telegramHref = (value: string) => {
  if (isLink(value)) return value;
  const handle = value.replace(/^@/, '').replace(/^t\.me\//i, '');
  return handle ? `https://t.me/${handle}` : undefined;
};

/**
 * Where one channel opens, and how it should be drawn: a phone number or an address is read left to right even on an
 * Arabic page, and anything that leaves the site opens in its own tab so the page the visitor was reading stays.
 */
export function channelHref(channel: ContactChannel): { href?: string; ltr: boolean; external: boolean } {
  switch (channel.type) {
    case 'whatsapp':
      return { href: isLink(channel.value) ? channel.value : whatsappHref(channel.value), ltr: false, external: true };
    case 'telegram':
      return { href: telegramHref(channel.value), ltr: false, external: true };
    case 'phone':
      return { href: telHref(channel.value), ltr: true, external: false };
    case 'email':
      return { href: `mailto:${channel.value}`, ltr: true, external: false };
    default:
      return { href: isLink(channel.value) ? channel.value : lineHref(channel.value), ltr: true, external: true };
  }
}
