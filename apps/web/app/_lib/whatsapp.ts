import { cache } from 'react';
import { WHATSAPP_TEMPLATE_DEFAULTS, whatsappTemplatesFrom, type WhatsappMessageKey } from '@motobas/contracts';
import { apiBase } from './api-base';
import { memoRead } from './ttl-cache';

/**
 * «واتساب مباشر»: the five messages a WhatsApp link carries, read once a minute for the whole process.
 *
 * The shipped sentence lives in the code (`@motobas/contracts`), so a page never depends on this read to have something
 * to write in the link: if the API is down, or answers with nothing for a key, the link carries the sentence the code
 * ships. That is the difference between a panel that can change a line and a page that opens an empty chat.
 */
export type WhatsappTemplates = Record<WhatsappMessageKey, string>;

/** The answer as a page reads it: the shipped sentences with whatever the owner wrote laid over them. */
export function mergeWhatsappTemplates(payload: unknown): WhatsappTemplates {
  const rows = (payload as { templates?: Partial<Record<WhatsappMessageKey, string>> } | null)?.templates;
  return whatsappTemplatesFrom(rows);
}

async function readWhatsappTemplates(): Promise<WhatsappTemplates> {
  const response = await fetch(`${apiBase}/public/whatsapp`, { next: { revalidate: 60 } });
  if (!response.ok) throw new Error(`whatsapp-templates ${response.status}`);
  return mergeWhatsappTemplates(await response.json());
}

/** Every message a link may carry, with what the owner wrote winning over what the code ships. */
export const getWhatsappTemplates = cache(async (): Promise<WhatsappTemplates> => {
  try {
    return await memoRead('whatsapp-templates', readWhatsappTemplates);
  } catch {
    return { ...WHATSAPP_TEMPLATE_DEFAULTS };
  }
});
