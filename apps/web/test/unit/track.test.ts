import { afterEach, describe, expect, it, vi } from 'vitest';
import { track } from '../../app/_lib/track';

afterEach(() => { vi.unstubAllGlobals(); });

describe('track', () => {
  it('posts the event to the API with keepalive so it survives a navigation', () => {
    const fetchMock = vi.fn(async () => ({ ok: true }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    track({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: 'listing-1' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/analytics/track');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(String(init.body))).toEqual({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: 'listing-1' });
  });

  it('never sends patient data, only the counter fields it is given', () => {
    const fetchMock = vi.fn(async () => ({ ok: true }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    track({ type: 'PAGE_VIEW' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(['type']);
  });

  it('swallows a network failure: a counter must never break the page', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    expect(() => track({ type: 'PAGE_VIEW' })).not.toThrow();
    await Promise.resolve();
  });

  it('swallows fetch itself being unavailable', () => {
    vi.stubGlobal('fetch', undefined);
    expect(() => track({ type: 'PAGE_VIEW' })).not.toThrow();
  });
});
