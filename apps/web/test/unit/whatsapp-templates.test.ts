import { afterEach, describe, expect, it, vi } from 'vitest';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import { getWhatsappTemplates, mergeWhatsappTemplates } from '../../app/_lib/whatsapp';
import { loadWhatsappTemplates } from '../../app/_lib/whatsapp-client';
import { clearMemo } from '../../app/_lib/ttl-cache';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

// «واتساب»: the page reads the panel's words once a minute, and answers the shipped ones when the API says nothing —
// the same rule «النصوص» follows, so a link can never open an empty chat.

afterEach(() => {
  clearMemo();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('merging the saved templates', () => {
  it('keeps the shipped sentence for a key the answer does not carry', () => {
    const merged = mergeWhatsappTemplates({ templates: { clinicIntro: 'أهلاً في {clinic}' } });
    expect(merged.clinicIntro).toBe('أهلاً في {clinic}');
    expect(merged.bookingConfirm).toBe(WHATSAPP_TEMPLATE_DEFAULTS.bookingConfirm);
  });

  it("takes the panel's share sentence, so the words of a share link are not buried in a component", () => {
    expect(mergeWhatsappTemplates({ templates: { bookingShare: 'حجز {reference}' } }).bookingShare).toBe('حجز {reference}');
    expect(WHATSAPP_TEMPLATE_DEFAULTS.bookingShare).toContain('{reference}');
  });

  it('ignores an empty or non-text answer instead of blanking a message', () => {
    expect(mergeWhatsappTemplates({ templates: { clinicIntro: '   ' } }).clinicIntro).toBe(WHATSAPP_TEMPLATE_DEFAULTS.clinicIntro);
    expect(mergeWhatsappTemplates({ templates: { clinicIntro: 42 } }).clinicIntro).toBe(WHATSAPP_TEMPLATE_DEFAULTS.clinicIntro);
    expect(mergeWhatsappTemplates(null)).toEqual({ ...WHATSAPP_TEMPLATE_DEFAULTS });
  });
});

describe('reading the templates from the API', () => {
  it('answers what the panel saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ templates: { deskConfirm: 'أهلاً {name}' } }), { status: 200 })),
    );
    const templates = await getWhatsappTemplates();
    expect(templates.deskConfirm).toBe('أهلاً {name}');
  });

  it('answers the shipped sentences when the API fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 503 })),
    );
    const templates = await getWhatsappTemplates();
    expect(templates).toEqual({ ...WHATSAPP_TEMPLATE_DEFAULTS });
  });
});

describe('the browser side read', () => {
  it('asks once and answers the shipped sentences on a failure', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ templates: { clinicIntro: 'من المتصفح {clinic}' } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const first = await loadWhatsappTemplates();
    const second = await loadWhatsappTemplates();
    expect(first.clinicIntro).toBe('من المتصفح {clinic}');
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
