import { afterEach, describe, expect, it, vi } from 'vitest';
import { appearanceCss, DEFAULT_APPEARANCE, getSiteAppearance } from '../../app/_lib/site-appearance';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the site's colours from «تحكم الموقع»", () => {
  it('writes his colour into the variable every surface already reads', () => {
    const css = appearanceCss({ ...DEFAULT_APPEARANCE, brandColor: '#0A5C57', pageColor: '#FBF8F3' });
    expect(css).toContain('--c-brand-700:#0A5C57');
    expect(css).toContain('--c-page:#FBF8F3');
    // The shades in between are mixed from his colour, so a hover state does not stay at the old teal.
    expect(css).toContain('color-mix(in srgb, var(--c-brand-700) 85%, white)');
  });

  it('builds the gradient from the two ends he picked', () => {
    const css = appearanceCss({ ...DEFAULT_APPEARANCE, gradientStart: '#102A43', gradientEnd: '#1F6F8B' });
    expect(css).toContain('linear-gradient(135deg,#102A43 0%');
    expect(css).toContain('#1F6F8B 100%');
  });

  it('falls back to the shipped colours when the API cannot answer, or sends something that is not a colour', async () => {
    mockFetch(() => ({ status: 503, body: {} }));
    expect(await getSiteAppearance()).toEqual(DEFAULT_APPEARANCE);
  });

  it('ignores a value that is not a six-digit colour instead of writing it into the stylesheet', async () => {
    mockFetch((url) =>
      url.endsWith('/public/site-appearance')
        ? { body: { ...DEFAULT_APPEARANCE, brandColor: 'teal', logoUrl: 'javascript:alert(1)' } }
        : undefined,
    );
    const look = await getSiteAppearance();
    expect(look.brandColor).toBe(DEFAULT_APPEARANCE.brandColor);
    expect(look.logoUrl).toBeNull();
  });
});
