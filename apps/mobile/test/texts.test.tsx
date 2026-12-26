import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_TEXT_DEFAULTS } from '../../../packages/contracts/src/texts';
import { mergeTexts, TextsProvider, useTexts } from '../src/texts';

/**
 * The app reads its words from the same table the site's «النصوص» tab edits. These tests hold the four things that
 * can go wrong on a phone: the server answers, the server is down, the answer is missing keys, and the answer is not
 * JSON at all. In every one of them a screen must still show a complete Arabic sentence and never a raw key.
 */

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CACHE_KEY = 'motobas.texts.v1';
const PLACE = 'place.facts.place';
const EYEBROW = 'place.eyebrow.fallback';

/** What the API hands back for a body the app expects, and for one it cannot parse. */
const answered = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const down = () => ({ ok: false, status: 503, json: async () => ({ message: 'down' }) });
const notJson = () => ({
  ok: true,
  status: 200,
  json: async () => {
    throw new SyntaxError('Unexpected token < in JSON');
  },
});

type Seen = { t: (key: string) => string; source: string; refresh: () => Promise<void> };
let seen: Seen | null = null;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

function Probe() {
  const texts = useTexts();
  seen = texts;
  return <span>{texts.t(PLACE)}</span>;
}

/** One macrotask turn is enough to drain the provider's cache read and its request. */
const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)));

async function open() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <TextsProvider>
        <Probe />
      </TextsProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  seen = null;
  globalThis.localStorage?.clear();
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe('where the app gets its words', () => {
  it('shows the owner’s sentence when the API answers', async () => {
    vi.mocked(fetch).mockResolvedValue(answered({ texts: { [PLACE]: 'العنوان من الإدارة' } }) as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe('العنوان من الإدارة');
    expect(seen?.source).toBe('api');
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/public/texts'), expect.anything());
  });

  it('fills the keys the answer left out from the shipped sentence, not from a blank', async () => {
    vi.mocked(fetch).mockResolvedValue(answered({ texts: { [PLACE]: 'العنوان من الإدارة' } }) as unknown as Response);
    await open();

    expect(seen?.t(EYEBROW)).toBe(SITE_TEXT_DEFAULTS[EYEBROW]);
    expect(seen?.t(EYEBROW)).not.toBe('');
  });

  it('keeps the shipped sentence when the API is down', async () => {
    vi.mocked(fetch).mockResolvedValue(down() as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe(SITE_TEXT_DEFAULTS[PLACE]);
    expect(seen?.source).toBe('code');
  });

  it('keeps the shipped sentence when the connection itself fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network'));
    await open();

    expect(seen?.t(PLACE)).toBe(SITE_TEXT_DEFAULTS[PLACE]);
    expect(seen?.source).toBe('code');
  });

  it('keeps the shipped sentence when the answer is not JSON at all, and does not throw', async () => {
    vi.mocked(fetch).mockResolvedValue(notJson() as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe(SITE_TEXT_DEFAULTS[PLACE]);
    expect(seen?.source).toBe('code');
  });

  it('answers an unknown key with the key itself, never with an empty label', () => {
    expect(readOutsideProvider().t('some.key.nobody.shipped')).toBe('some.key.nobody.shipped');
  });
});

describe('the last answer kept on the device', () => {
  it('is on screen before the network replies, so a screen does not flash the old wording', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ [PLACE]: 'عنوان محفوظ من آخر مرة' }));
    vi.mocked(fetch).mockResolvedValue(down() as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe('عنوان محفوظ من آخر مرة');
    expect(seen?.source).toBe('cache');
  });

  it('loses to the fresh answer once the API replies', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ [PLACE]: 'عنوان محفوظ من آخر مرة' }));
    vi.mocked(fetch).mockResolvedValue(answered({ texts: { [PLACE]: 'عنوان جديد من الإدارة' } }) as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe('عنوان جديد من الإدارة');
    expect(seen?.source).toBe('api');
  });

  it('keeps the answer the API gave, so the next start has it without the network', async () => {
    vi.mocked(fetch).mockResolvedValue(answered({ texts: { [PLACE]: 'عنوان من الإدارة' } }) as unknown as Response);
    await open();

    expect(JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')).toMatchObject({ [PLACE]: 'عنوان من الإدارة' });
  });

  it('ignores a cache written before a key was renamed', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ 'old.key.gone': 'نص قديم' }));
    vi.mocked(fetch).mockResolvedValue(down() as unknown as Response);
    await open();

    expect(seen?.t(PLACE)).toBe(SITE_TEXT_DEFAULTS[PLACE]);
    expect(seen?.t('old.key.gone')).toBe('old.key.gone');
  });

  it('is read again by a refresh, after the first read failed', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(down() as unknown as Response);
    await open();
    expect(seen?.source).toBe('code');

    vi.mocked(fetch).mockResolvedValueOnce(answered({ texts: { [PLACE]: 'وصل بعد المحاولة' } }) as unknown as Response);
    await act(async () => {
      await seen?.refresh();
    });

    expect(seen?.t(PLACE)).toBe('وصل بعد المحاولة');
    expect(seen?.source).toBe('api');
  });
});

describe('mergeTexts', () => {
  const shipped = { [PLACE]: 'مكان', [EYEBROW]: 'مكان طبي' };

  it('takes only keys the app knows, and only when the value is a real sentence', () => {
    expect(mergeTexts(shipped, { [PLACE]: 'عنوان', 'x.y': 'نص', [EYEBROW]: '   ' })).toEqual({
      [PLACE]: 'عنوان',
      [EYEBROW]: 'مكان طبي',
    });
  });

  it('returns the shipped sentences when there is nothing to merge', () => {
    expect(mergeTexts(shipped, null)).toEqual(shipped);
    expect(mergeTexts(shipped, undefined)).toEqual(shipped);
  });
});

let outside: Seen | null = null;

/** A screen rendered outside the provider: the context's own default still answers with a sentence. */
function Outside() {
  outside = useTexts();
  return null;
}

function readOutsideProvider() {
  const scratch = document.createElement('div');
  const scratchRoot = createRoot(scratch);
  act(() => scratchRoot.render(<Outside />));
  act(() => scratchRoot.unmount());
  return outside as unknown as Seen;
}
