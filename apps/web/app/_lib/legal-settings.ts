import { cache } from 'react';
import { apiBase } from './api-base';
import { memoRead } from './ttl-cache';

/**
 * «صفحات القانون»: which of the three legal pages the site shows.
 *
 * The words of each page come from the texts table, so this read answers one question only: is the page published. The
 * shipped answer is yes for all three, so a page never disappears because this read failed: if the API is down, or
 * answers with nothing, the site keeps showing exactly what it shows today.
 */
export type LegalDocKey = 'privacy' | 'terms' | 'deletion';
export type LegalPublication = Record<LegalDocKey, boolean>;

const PUBLISHED: LegalPublication = { privacy: true, terms: true, deletion: true };

/** The answer as a page reads it: anything that is not an explicit `false` keeps the page up. */
export function mergeLegalSettings(payload: unknown): LegalPublication {
  const body = payload as Partial<Record<LegalDocKey, unknown>> | null;
  if (!body || typeof body !== 'object') return { ...PUBLISHED };
  return {
    privacy: body.privacy !== false,
    terms: body.terms !== false,
    deletion: body.deletion !== false,
  };
}

async function readLegalSettings(): Promise<LegalPublication> {
  const response = await fetch(`${apiBase}/public/legal-settings`, { next: { revalidate: 60 } });
  if (!response.ok) throw new Error(`legal-settings ${response.status}`);
  return mergeLegalSettings(await response.json());
}

export const getLegalSettings = cache(async (): Promise<LegalPublication> => {
  try {
    return await memoRead('legal-settings', readLegalSettings);
  } catch {
    return { ...PUBLISHED };
  }
});

/** Whether one page may be shown. A page that is off says so; it does not vanish. */
export async function isLegalDocPublished(doc: LegalDocKey): Promise<boolean> {
  const settings = await getLegalSettings();
  return settings[doc];
}
