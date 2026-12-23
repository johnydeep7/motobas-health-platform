import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dismissedAnnouncementIds,
  fetchLiveAnnouncements,
  hasBookedOnThisDevice,
  isAnnouncement,
  markBookedNow,
  rememberAnnouncementDismissed,
} from '../../app/_lib/announcements';
import { mockFetch } from '../helpers/fetch';

const valid = {
  id: 'a1',
  text: 'العيادة مفتوحة الجمعة',
  style: 'BAR' as const,
  trigger: 'PAGE_LOAD' as const,
  dismissible: true,
  button: null,
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('isAnnouncement', () => {
  it('accepts what the endpoint promises', () => {
    expect(isAnnouncement(valid)).toBe(true);
    expect(isAnnouncement({ ...valid, button: { label: 'اعرف أكتر', url: 'https://example.com/x' } })).toBe(true);
  });

  it('rejects a row it could not render', () => {
    expect(isAnnouncement(null)).toBe(false);
    expect(isAnnouncement({ ...valid, id: 5 })).toBe(false);
    expect(isAnnouncement({ ...valid, text: '   ' })).toBe(false);
    expect(isAnnouncement({ ...valid, style: 'BANNER' })).toBe(false);
    expect(isAnnouncement({ ...valid, trigger: 'SOMETIMES' })).toBe(false);
    expect(isAnnouncement({ ...valid, dismissible: 'yes' })).toBe(false);
    expect(isAnnouncement({ ...valid, button: { label: 'x' } })).toBe(false);
  });
});

describe('what this device remembers', () => {
  it('starts empty and survives junk in storage', () => {
    expect(dismissedAnnouncementIds()).toEqual([]);
    localStorage.setItem('motobas.dismissed-announcements.v1', '{not json');
    expect(dismissedAnnouncementIds()).toEqual([]);
    localStorage.setItem('motobas.dismissed-announcements.v1', JSON.stringify(['a', 3, null]));
    expect(dismissedAnnouncementIds()).toEqual(['a']);
  });

  it('keeps a dismissal once, newest first, and caps the list', () => {
    rememberAnnouncementDismissed('a');
    rememberAnnouncementDismissed('b');
    rememberAnnouncementDismissed('a');
    expect(dismissedAnnouncementIds()).toEqual(['a', 'b']);
    for (let i = 0; i < 60; i += 1) rememberAnnouncementDismissed(`x${i}`);
    expect(dismissedAnnouncementIds()).toHaveLength(50);
    expect(dismissedAnnouncementIds()[0]).toBe('x59');
  });

  it('marks a real booking, and only that', () => {
    expect(hasBookedOnThisDevice()).toBe(false);
    markBookedNow();
    expect(hasBookedOnThisDevice()).toBe(true);
    expect(localStorage.getItem('motobas.booked.v1')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('does not throw when storage refuses to write (private mode)', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => rememberAnnouncementDismissed('a')).not.toThrow();
    expect(() => markBookedNow()).not.toThrow();
    setItem.mockRestore();
  });
});

describe('fetchLiveAnnouncements', () => {
  it('asks for one audience and returns only rows it can render', async () => {
    const { calls } = mockFetch((url) =>
      url.includes('/announcements')
        ? { body: [valid, { ...valid, id: 'a2', text: '' }, { ...valid, id: 'a3', style: 'MODAL' }] }
        : undefined,
    );
    const list = await fetchLiveAnnouncements('app');
    expect(calls[0].url).toBe('/api/v1/announcements?audience=app');
    expect(list.map((a) => a.id)).toEqual(['a1', 'a3']);
  });

  it('never lets a broken endpoint break the page', async () => {
    mockFetch(() => ({ status: 500, body: { message: 'boom' } }));
    expect(await fetchLiveAnnouncements('web')).toEqual([]);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    expect(await fetchLiveAnnouncements('web')).toEqual([]);
  });

  it('shows at most five, however many are live', async () => {
    mockFetch(() => ({ body: Array.from({ length: 9 }, (_, i) => ({ ...valid, id: `a${i}` })) }));
    expect(await fetchLiveAnnouncements('web')).toHaveLength(5);
  });
});
