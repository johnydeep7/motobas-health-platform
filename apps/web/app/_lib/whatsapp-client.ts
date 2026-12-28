'use client';

import { useEffect, useState } from 'react';
import { WHATSAPP_TEMPLATE_DEFAULTS, whatsappTemplatesFrom, type WhatsappMessageKey } from '@motobas/contracts';
import { apiBase } from './api-base';

/**
 * The four WhatsApp messages, for a screen that runs in the browser and cannot read the server's copy.
 *
 * One request per page load, shared by every screen that asks in the same tab, and the shipped sentence is what shows
 * until it answers: a patient who presses «واتساب» before the read lands still gets a written message, never an empty
 * chat. A failed read leaves the shipped sentences in place, which is the same thing the server does.
 */
export type WhatsappTemplates = Record<WhatsappMessageKey, string>;

let pending: Promise<WhatsappTemplates> | null = null;

export function loadWhatsappTemplates(): Promise<WhatsappTemplates> {
  if (!pending) {
    pending = fetch(`${apiBase}/public/whatsapp`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => whatsappTemplatesFrom((body as { templates?: Partial<Record<WhatsappMessageKey, string>> } | null)?.templates))
      .catch(() => ({ ...WHATSAPP_TEMPLATE_DEFAULTS }));
  }
  return pending;
}

/** The messages in force, and the shipped ones while the read is still on its way. */
export function useWhatsappTemplates(): WhatsappTemplates {
  const [templates, setTemplates] = useState<WhatsappTemplates>({ ...WHATSAPP_TEMPLATE_DEFAULTS });
  useEffect(() => {
    let live = true;
    void loadWhatsappTemplates().then((loaded) => {
      if (live) setTemplates(loaded);
    });
    return () => {
      live = false;
    };
  }, []);
  return templates;
}
