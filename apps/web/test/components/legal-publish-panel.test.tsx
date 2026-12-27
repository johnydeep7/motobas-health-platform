import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LegalPublishPanel from '../../app/_components/LegalPublishPanel';
import LegalHiddenNotice from '../../app/_components/LegalHiddenNotice';
import { mergeLegalSettings } from '../../app/_lib/legal-settings';
import { mergeSiteTexts } from '../../app/_lib/texts';

// «صفحات القانون»: the three switches that decide whether the site shows privacy, terms and account deletion, and what a
// visitor reads instead when one is off. The panel talks to the platform through the `call` it is given, so a test
// answers it and reads exactly what it sent.
type Reply = { ok: boolean; status: number; data: unknown };
const page = (doc: 'privacy' | 'terms' | 'deletion', published = true, isDefault = true) => ({ doc, published, isDefault });

const panelCall = (over: { save?: Reply } = {}) =>
  vi.fn(async (path: string, method?: string, _body?: unknown): Promise<Reply> => {
    if (path === '/manage/legal-settings' && (!method || method === 'GET'))
      return { ok: true, status: 200, data: { pages: [page('privacy'), page('terms'), page('deletion')], updatedAt: null } };
    return over.save ?? { ok: true, status: 200, data: { changed: 1, pages: [page('privacy'), page('terms'), page('deletion')] } };
  });

describe('LegalPublishPanel', () => {
  it('opens with the three pages, all published, and saves the one that was switched off with its reason', async () => {
    const call = panelCall();
    render(<LegalPublishPanel call={call} />);
    const terms = await screen.findByLabelText('شروط الاستخدام منشورة');
    expect(terms).toBeChecked();

    fireEvent.click(terms);
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'مراجعة قانونية داخلية' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/legal-settings', 'PATCH', expect.objectContaining({ terms: false })));
    const sent = call.mock.calls.at(-1)![2] as Record<string, unknown>;
    expect(sent).toMatchObject({ privacy: true, terms: false, deletion: true, reason: 'مراجعة قانونية داخلية' });
    expect(await screen.findByText(/اتحفظ/)).toBeTruthy();
  });

  it('says what is off now, and a save that moved nothing says so instead of claiming a change', async () => {
    const call = vi.fn(async (path: string, method?: string, body?: unknown): Promise<Reply> => {
      if (!method || method === 'GET')
        return { ok: true, status: 200, data: { pages: [page('privacy'), page('terms', false), page('deletion')] } };
      expect(body).toMatchObject({ terms: false });
      return { ok: true, status: 200, data: { changed: 0, pages: [page('privacy'), page('terms', false), page('deletion')] } };
    });
    render(<LegalPublishPanel call={call} />);
    expect(await screen.findByText(/متوقف دلوقتي: شروط الاستخدام/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    expect(await screen.findByText(/مفيش حاجة اتغيرت/)).toBeTruthy();
  });

  it('a failed read asks for a refresh instead of pretending the pages are up', async () => {
    const call = vi.fn(async (): Promise<Reply> => ({ ok: false, status: 500, data: null }));
    render(<LegalPublishPanel call={call} />);
    expect(await screen.findByText(/مقدرتش أجيب صفحات القانون/)).toBeTruthy();
  });

  it('a failed save says so and keeps the switch where he put it', async () => {
    const call = panelCall({ save: { ok: false, status: 500, data: null } });
    render(<LegalPublishPanel call={call} />);
    const terms = await screen.findByLabelText('شروط الاستخدام منشورة');
    fireEvent.click(terms);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    expect(await screen.findByText(/الحفظ فشل/)).toBeTruthy();
    expect(screen.getByLabelText('شروط الاستخدام منشورة')).not.toBeChecked();
  });
});

describe('what a visitor reads when a page is off', () => {
  const texts = mergeSiteTexts({ texts: { 'privacy.hidden': 'الصفحة متوقفة لحد المراجعة.' } });

  it('the page says it is being revised and offers the way to ask, instead of a 404', () => {
    render(<LegalHiddenNotice texts={texts} textKey="privacy.hidden" />);
    expect(screen.getByRole('heading', { name: 'الصفحة متوقفة مؤقتًا' })).toBeTruthy();
    expect(screen.getByText('الصفحة متوقفة لحد المراجعة.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'كلّمنا' }).getAttribute('href')).toBe('/contact');
  });

  it('a missing answer keeps the page published, so a broken read never hides a legal page', () => {
    expect(mergeLegalSettings(null)).toEqual({ privacy: true, terms: true, deletion: true });
    expect(mergeLegalSettings({ terms: false })).toEqual({ privacy: true, terms: false, deletion: true });
  });
});
