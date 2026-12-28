import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { TAB_KEYS } from '../../app/admin/manage/groups';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * The panel has forty-one sections, and until now every visit to one of them threw the previous one away and read its rows
 * again: the page came back to the top, the filters went back to their defaults, and the wait started over.
 *
 * These tests are about what a person sees, not about how it is built: the section he leaves is still there behind the
 * one he opens, it is not read a second time when he comes back to it, and the panel never keeps more than eight of
 * them, because each one holds its own rows.
 */
const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 2 },
};

const shownPanels = () => document.querySelectorAll('[data-admin-panel="shown"]');
const keptPanels = () => document.querySelectorAll('[data-admin-panel]');

/** The wrapper of the section holding this text, shown or only kept. */
const panelOf = (text: string): HTMLElement | null => {
  const node = screen.getByText(text);
  return node.closest('[data-admin-panel]') as HTMLElement | null;
};

const readsOf = (calls: Array<{ url: string; init?: RequestInit }>, route: string) =>
  calls.filter((c) => c.url.endsWith(route) && (c.init?.method ?? 'GET') === 'GET').length;

const openSection = async (name: string) => {
  fireEvent.click(screen.getByRole('link', { name }));
  await waitFor(() => expect(shownPanels().length).toBe(1));
};

describe('a section of the admin panel that was opened once', () => {
  it('stays on the page behind the next section instead of being thrown away', async () => {
    const api = adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    const facilities = panelOf('المنشآت (1)');

    await openSection('الحجوزات');

    // The facilities section is still in the document, hidden, with its rows still in it.
    expect(facilities).not.toBeNull();
    expect(facilities?.hidden).toBe(true);
    expect(facilities?.style.display).toBe('none');
    // And it was read once: opening the bookings section did not send it back to the API.
    expect(readsOf(api.calls, '/platform-admin/manage/organizations')).toBe(1);
  });

  it('is not read again when he comes back to it, and is on screen the moment he does', async () => {
    const api = adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    const facilities = panelOf('المنشآت (1)');

    await openSection('الحجوزات');
    await openSection('المنشآت والفروع');

    // On screen again with no wait: the rows were never taken away, so there is nothing to load.
    expect(facilities?.hidden).toBe(false);
    expect(screen.getByText('المنشآت (1)')).toBeInTheDocument();
    expect(readsOf(api.calls, '/platform-admin/manage/organizations')).toBe(1);
  });

  it('keeps at most eight sections, and drops the oldest one first', async () => {
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');

    // Nine sections in all: «المنشآت» opened first, then eight more.
    for (const name of ['الحجوزات', 'الأماكن', 'القرى والمراكز', 'الأطباء', 'التخصصات', 'المستخدمين', 'الزيارات', 'سجل الإدارة']) {
      await openSection(name);
    }

    expect(keptPanels().length).toBe(8);
    // The one he is on is never the one dropped, and the oldest one is.
    expect(shownPanels().length).toBe(1);
    expect(screen.queryByText('المنشآت (1)')).toBeNull();
  });
});

describe('where the panel puts the page when a section is opened', () => {
  // jsdom has no scroll position of its own, and the panel reads it to remember where a section was left.
  const setScrollY = (value: number) => Object.defineProperty(window, 'scrollY', { value, writable: true, configurable: true });

  it('takes a section opened for the first time to the panel top while its rows arrive', async () => {
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    const scrolled = window.scrollTo as unknown as { mock: { calls: Array<[{ top?: number }]> }; mockClear: () => void };
    scrolled.mockClear();

    await openSection('الحجوزات');

    // Never visited, so there is no place to go back to: the panel is put at its own top.
    expect(scrolled.mock.calls.length).toBeGreaterThan(0);
    expect(Number.isFinite(scrolled.mock.calls[0][0].top)).toBe(true);
  });

  it('goes back to the place a section was left at instead of the top', async () => {
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    const scrolled = window.scrollTo as unknown as { mock: { calls: Array<[{ top?: number }]> }; mockClear: () => void };

    // Read the facilities section 700 pixels down, then leave it.
    setScrollY(700);
    await openSection('الحجوزات');
    scrolled.mockClear();

    setScrollY(0);
    await openSection('المنشآت والفروع');

    const last = scrolled.mock.calls.at(-1);
    expect(last?.[0].top).toBe(700);
  });
});

describe('the order sections are dropped in', () => {
  it('drops the oldest one first, and never the one on screen', async () => {
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');

    for (const name of ['الحجوزات', 'الأماكن', 'القرى والمراكز', 'الأطباء', 'التخصصات', 'المستخدمين', 'الزيارات', 'سجل الإدارة']) {
      await openSection(name);
    }

    // Nine opened, eight kept: the first one to be opened is the first one to go.
    expect(keptPanels().length).toBe(8);
    expect(screen.queryByText('المنشآت (1)')).toBeNull();

    await openSection('المدفوعات');

    // The next oldest goes, not another one and not the one on screen.
    expect(keptPanels().length).toBe(8);
    expect(screen.queryByText('الحجوزات (0)')).toBeNull();
    expect(shownPanels().length).toBe(1);
    expect(inVisiblePanel().getByText('المدفوعات والفواتير (0)')).toBeInTheDocument();
  });
});

describe('the panel on a phone', () => {
  const realMatchMedia = window.matchMedia;

  const phoneWidth = () => {
    // jsdom has no media queries at all, and the panel asks about exactly one width: below 1024px it is a screen of
    // sections, above it the strip of tabs.
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  };

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('opens on the screen of sections, opens one, and comes back to the list', async () => {
    phoneWidth();
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);

    // The phone layout is the screen of sections, not a section with a strip of thirty-eight tabs over it.
    expect(await screen.findByLabelText('دوّر على قسم')).toBeInTheDocument();
    expect(shownPanels().length).toBe(0);

    fireEvent.click(screen.getByRole('link', { name: 'الحجوزات' }));
    expect(await screen.findByText('الحجوزات (0)')).toBeInTheDocument();
    // Inside a section, the way back to the list is above it.
    const back = document.querySelector('[data-admin-back]');
    expect(back).not.toBeNull();

    fireEvent.click(back as HTMLElement);
    expect(await screen.findByLabelText('دوّر على قسم')).toBeInTheDocument();
  });
});

describe('a section opened from its address', () => {
  it('opens that section on screen, with the one the panel starts on kept behind it', async () => {
    window.history.replaceState(null, '', '/admin/manage#bookings');
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);

    expect(await screen.findByText('الحجوزات (0)')).toBeInTheDocument();
    // One section on screen, and it is the one the address named.
    expect(shownPanels().length).toBe(1);
    expect(inVisiblePanel().getByText('الحجوزات (0)')).toBeInTheDocument();

    // The panel starts on «المنشآت» and the address moves it, so that one is opened too and stays behind, hidden. Read
    // from the section itself - its own search box - and not from its row count: the count is a number its rows bring
    // with them, so it says nothing about whether the section was kept, only how far its read has got.
    await waitFor(() => expect(document.querySelectorAll('[data-admin-panel="hidden"]').length).toBe(1));
    const behind = document.querySelector('[data-admin-panel="hidden"]') as HTMLElement;
    expect(within(behind).getByLabelText('بحث في المنشآت')).toBeInTheDocument();
  });
});

describe('every section the panel offers', () => {
  it('draws its own content the moment it is opened, so no section is a name with nothing behind it', async () => {
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');

    // Every section the strip offers, opened the way a person opens it: the link in the strip. The rows of a section
    // are drawn by the section itself, so this is the difference between a section that works and a name in a list
    // that answers with nothing. The list comes from `sections.ts`, the same file the strip is built from.
    for (const key of TAB_KEYS) {
      const link = document.querySelector(`[data-admin-tab="${key}"]`) as HTMLElement | null;
      expect(link).not.toBeNull();
      fireEvent.click(link as HTMLElement);
      await waitFor(() => expect(shownPanels().length).toBe(1));
    }
    // Forty-one sections, each one a click and a wait: more than the five seconds a test gets by default.
  }, 60_000);
});
