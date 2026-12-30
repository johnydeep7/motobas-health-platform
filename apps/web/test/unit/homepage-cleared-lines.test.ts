import { afterEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_HOMEPAGE, getHomepage } from '../../app/_lib/homepage';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const LINES = ['headlineAr', 'sublineAr', 'kickerAr', 'searchPlaceholderAr', 'trustLineAr', 'rankingNoteAr'] as const;

describe('the lines he can clear above the search box', () => {
  it('keeps a cleared line empty instead of drawing the approved wording over it', async () => {
    // The API answers with an empty string for a line he emptied. Reading that as "no answer" put every deleted line
    // back on the page, which is the bug this pins down.
    const empty = Object.fromEntries(LINES.map((field) => [field, '']));
    mockFetch((url) => (url.endsWith('/public/homepage') ? { body: { settings: empty } } : undefined));
    const page = await getHomepage();
    for (const field of LINES) {
      expect(page.settings[field]).toBe('');
    }
  });

  it('falls back to the approved wording only when the API sends no line at all', async () => {
    mockFetch((url) => (url.endsWith('/public/homepage') ? { body: { settings: {} } } : undefined));
    const page = await getHomepage();
    for (const field of LINES) {
      expect(page.settings[field]).toBe(FALLBACK_HOMEPAGE.settings[field]);
    }
  });
});
