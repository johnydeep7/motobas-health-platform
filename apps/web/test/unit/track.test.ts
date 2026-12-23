import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arrivalChannel, track } from '../../app/_lib/track';

afterEach(() => {
  vi.unstubAllGlobals();
});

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
    // Every counter carries the arrival channel, so the owner can see which channel brings the bookings.
    expect(JSON.parse(String(init.body))).toEqual({
      type: 'CONTACT_TAP',
      contactKind: 'CALL',
      directoryListingId: 'listing-1',
      channel: 'DIRECT',
    });
  });

  it('never sends patient data, only the counter fields it is given', () => {
    const fetchMock = vi.fn(async () => ({ ok: true }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    track({ type: 'PAGE_VIEW' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(['type', 'channel']);
  });

  it('swallows a network failure: a counter must never break the page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    expect(() => track({ type: 'PAGE_VIEW' })).not.toThrow();
    await Promise.resolve();
  });

  it('swallows fetch itself being unavailable', () => {
    vi.stubGlobal('fetch', undefined);
    expect(() => track({ type: 'PAGE_VIEW' })).not.toThrow();
  });
});

describe('arrivalChannel', () => {
  // The device remembers the first touch, so each case starts with a clean one.
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('reads a tagged link the owner shared in a group', () => {
    window.history.replaceState(null, '', '/?src=whatsapp');
    expect(arrivalChannel()).toBe('WHATSAPP');
  });

  it('keeps the first touch, so a booking an hour later still counts for the group', () => {
    window.history.replaceState(null, '', '/?src=facebook');
    expect(arrivalChannel()).toBe('FACEBOOK');
    window.history.replaceState(null, '', '/book?service=x');
    expect(arrivalChannel()).toBe('FACEBOOK');
  });

  it('falls back to the referring site, and to direct when there is none', () => {
    Object.defineProperty(document, 'referrer', { value: 'https://www.google.com/search?q=x', configurable: true });
    expect(arrivalChannel()).toBe('GOOGLE');
    localStorage.clear();
    Object.defineProperty(document, 'referrer', { value: '', configurable: true });
    expect(arrivalChannel()).toBe('DIRECT');
  });
});
