import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import InstallPrompt, { BOOKED_EVENT } from '../../app/_components/InstallPrompt';
import { dismissedAnnouncementIds, markBookedNow, rememberAnnouncementDismissed } from '../../app/_lib/announcements';
import { mockFetch } from '../helpers/fetch';

/** A phone as the component sees one: a small screen and a finger instead of a mouse. */
const phone = () => {
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
  Object.defineProperty(window.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    configurable: true,
  });
};
const desktop = () => {
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
  Object.defineProperty(window.navigator, 'userAgent', { value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', configurable: true });
};

const announcements = (body: unknown[]) => mockFetch((url) => (url.includes('/announcements') ? { body } : undefined));
const DEFAULT_TEXT = 'ثبّت ميعاد على شاشتك الرئيسية، وافتحه كأي تطبيق دون تنزيل شيء.';
const offer = {
  id: 'ann-9',
  text: 'نزّل التطبيق وتابع حجوزاتك',
  style: 'BAR',
  trigger: 'AFTER_BOOKING',
  dismissible: true,
  button: { label: 'شوف التطبيق', url: 'https://example.com/app' },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('the install offer', () => {
  it('never appears to a desktop visitor, even one who has booked', async () => {
    desktop();
    markBookedNow();
    const { calls } = announcements([offer]);
    render(<InstallPrompt />);
    await Promise.resolve();
    expect(screen.queryByRole('region', { name: 'تثبيت التطبيق' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('/announcements'))).toBe(false);
  });

  it('never appears to a phone that has not booked anything yet', async () => {
    phone();
    announcements([offer]);
    render(<InstallPrompt />);
    await Promise.resolve();
    expect(screen.queryByRole('region', { name: 'تثبيت التطبيق' })).not.toBeInTheDocument();
  });

  it('appears on a phone after a real booking, in the owner words when he wrote some', async () => {
    phone();
    markBookedNow();
    announcements([offer]);
    render(<InstallPrompt />);
    expect(await screen.findByText(offer.text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'شوف التطبيق' })).toHaveAttribute('href', offer.button.url);
  });

  it('falls back to its own sentence when the owner published nothing', async () => {
    phone();
    markBookedNow();
    announcements([]);
    render(<InstallPrompt />);
    expect(await screen.findByText(DEFAULT_TEXT)).toBeInTheDocument();
  });

  it('appears in the same visit when a booking goes through, without a reload', async () => {
    phone();
    announcements([]);
    render(<InstallPrompt />);
    await Promise.resolve();
    expect(screen.queryByRole('region', { name: 'تثبيت التطبيق' })).not.toBeInTheDocument();
    markBookedNow();
    window.dispatchEvent(new Event(BOOKED_EVENT));
    expect(await screen.findByText(DEFAULT_TEXT)).toBeInTheDocument();
  });

  it('stays closed for good once dismissed, and says how to install on a phone without a prompt', async () => {
    phone();
    markBookedNow();
    const { calls } = announcements([]);
    const { unmount } = render(<InstallPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'إغلاق' }));
    await waitFor(() => expect(screen.queryByText(DEFAULT_TEXT)).not.toBeInTheDocument());
    expect(dismissedAnnouncementIds()).toContain('pwa-install');
    unmount();

    // A new visit, same device: the offer stays closed even though it asks the endpoint again.
    sessionStorage.clear();
    const before = calls.length;
    render(<InstallPrompt />);
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    expect(screen.queryByText(DEFAULT_TEXT)).not.toBeInTheDocument();
  });

  it('counts the tap and shows where the button is when the browser offers no prompt', async () => {
    phone();
    markBookedNow();
    const { calls } = announcements([]);
    render(<InstallPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'ثبّت التطبيق' }));
    expect(await screen.findByText(/من سفاري: زر المشاركة/)).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.some((c) => c.url.includes('/analytics/track') && JSON.parse(String(c.init?.body)).type === 'INSTALL_TAP')).toBe(true),
    );
  });

  it('dismissing an announcement the owner wrote closes that one, not the built-in offer', async () => {
    phone();
    markBookedNow();
    announcements([offer]);
    render(<InstallPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'إغلاق' }));
    await waitFor(() => expect(screen.queryByText(offer.text)).not.toBeInTheDocument());
    expect(dismissedAnnouncementIds()).toEqual(['ann-9']);
    expect(dismissedAnnouncementIds()).not.toContain('pwa-install');
  });

  it('does not come back in the same visit after being closed with the built-in words', async () => {
    phone();
    markBookedNow();
    rememberAnnouncementDismissed('pwa-install');
    announcements([]);
    render(<InstallPrompt />);
    await Promise.resolve();
    expect(screen.queryByText(DEFAULT_TEXT)).not.toBeInTheDocument();
  });
});
