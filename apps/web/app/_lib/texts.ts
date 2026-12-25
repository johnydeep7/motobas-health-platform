import { cache } from 'react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import { apiBase } from './api-base';
import { memoRead } from './ttl-cache';

/**
 * «النصوص»: the sentences the owner changed, read once a minute for the whole process.
 *
 * The shipped sentence lives in the code (`@motobas/contracts`), so a page never depends on this read to have something
 * to say: if the API is down, or answers with nothing for a key, the page draws the sentence it shipped with. That is the
 * difference between a panel that can change a line and a site that can lose one.
 */
export type SiteTexts = Record<string, string>;

/** The read itself. It throws rather than answering the defaults, so a failure is not what the minute-long memory keeps. */
async function readSiteTexts(): Promise<SiteTexts> {
  const response = await fetch(`${apiBase}/public/texts`, { next: { revalidate: 60 } });
  if (!response.ok) throw new Error(`site-texts ${response.status}`);
  const data = (await response.json()) as { texts?: Record<string, unknown> };
  const texts: SiteTexts = { ...SITE_TEXT_DEFAULTS };
  for (const [key, value] of Object.entries(data.texts ?? {})) {
    if (typeof value === 'string' && value.trim()) texts[key] = value;
  }
  return texts;
}

/** Every sentence a page may draw, with what he wrote winning over what the code ships. */
export const getSiteTexts = cache(async (): Promise<SiteTexts> => {
  try {
    return await memoRead('site-texts', readSiteTexts);
  } catch {
    return { ...SITE_TEXT_DEFAULTS };
  }
});

/**
 * One reader for a page: `t('about.title')` is the sentence in force, and never an empty string when the code has a
 * default for that key. A key nobody defined answers empty on purpose — a typo in a key should leave a gap that is
 * noticed, not print the key itself on the page.
 */
export const textReader = (texts: SiteTexts) => {
  return (key: string): string => texts[key] ?? SITE_TEXT_DEFAULTS[key] ?? '';
};
