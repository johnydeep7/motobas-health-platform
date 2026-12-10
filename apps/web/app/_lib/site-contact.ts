import { cache } from 'react';
import { apiBase } from './api-base';
import { SUPPORT_EMAIL } from './support';

/**
 * How a visitor reaches the owner, as he set it in the panel.
 *
 * Nothing here is written into the page: he edits the address, adds a phone, a WhatsApp number or a line of his own,
 * and the page and the footer show it on the next visit. A field he left empty is not rendered at all, so the site
 * never shows a phone number nobody answers.
 */
export type ContactLine = { label: string; value: string };
export type SiteContact = {
  publicEmail: string | null;
  publicPhone: string | null;
  publicWhatsapp: string | null;
  extraLines: ContactLine[];
};

export const EMPTY_SITE_CONTACT: SiteContact = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [] };

/**
 * If the API cannot answer, the page keeps the address it already showed instead of losing its only way to be
 * reached. This is a fallback for an outage, not a second copy of his settings.
 */
const FALLBACK: SiteContact = { ...EMPTY_SITE_CONTACT, publicEmail: SUPPORT_EMAIL };

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

export const getSiteContact = cache(async (): Promise<SiteContact> => {
  try {
    // A minute is short enough that a number he adds shows up while he is still looking at the page.
    const response = await fetch(`${apiBase}/public/site-contact`, { next: { revalidate: 60 } });
    if (!response.ok) return FALLBACK;
    const data = (await response.json()) as Partial<SiteContact>;
    const extraLines = Array.isArray(data.extraLines)
      ? data.extraLines
        .map((line) => ({ label: text(line?.label) ?? '', value: text(line?.value) ?? '' }))
        .filter((line) => line.label && line.value)
        .slice(0, 6)
      : [];
    return {
      publicEmail: text(data.publicEmail),
      publicPhone: text(data.publicPhone),
      publicWhatsapp: text(data.publicWhatsapp),
      extraLines,
    };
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
export const lineHref = (value: string) => (isLink(value) ? value : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? `mailto:${value}` : undefined);
