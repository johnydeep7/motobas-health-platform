import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { TAB_KEYS } from '../../app/admin/manage/groups';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * The panel has forty-three sections, and until now every visit to one of them threw the previous one away and read its rows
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
  // «الحجز بقائمة انتظار» reads the limits a save is checked against and draws them as the floor and the ceiling of a
  // number field: `settings.limits.offerMinutesMin`. It throws while drawing if the answer is an empty body. The answer
  // below is the one the panel really gets, from `waitlist.service.ts` `readForAdmin` and the numbers in
  // `waitlist.settings.ts`.
  const waitlistSettings = {
    enabled: true,
    notifyCount: 3,
    pushTitleAr: 'الميعاد اللي كنت مستنيه فتح',
    pushBodyAr: '{clinic} · {service}\n{when}\nعندك {minutes} دقيقة تحجزه من هنا.',
    offerMinutes: 15,
    defaults: { enabled: true, notifyCount: 3, pushTitleAr: '', pushBodyAr: '', offerMinutes: 15 },
    limits: { notifyCountMin: 1, notifyCountMax: 5, titleMax: 120, bodyMax: 300, offerMinutesMin: 5, offerMinutesMax: 120 },
    updatedAt: null,
  };

  // What a section gets from a route this stub does not know. An empty body is not a quiet answer for a section that
  // reads a list straight off it - `settings.awaiting.map`, `settings.messages.map`, `next.groups.flatMap`,
  // `next.stages.map`, `data.revenue.perStage.map` - it is a throw while drawing. So every key the panel's own sections
  // read is here, each in the shape the section expects: a list where it maps, an object where it reads a field of one.
  const emptyPanelBody = {
    items: [],
    rows: [],
    list: [],
    entries: [],
    values: [],
    fields: [],
    options: [],
    levels: [],
    keys: [],
    hidden: [],
    rules: [],
    pages: [],
    groups: [],
    stages: [],
    features: [],
    clinics: [],
    aliases: [],
    villages: [],
    specialties: [],
    channels: [],
    topSearches: [],
    perOrganization: [],
    perListing: [],
    bookingsPerOrganization: [],
    awaiting: [],
    messages: [],
    templates: {},
    counts: {},
    totals: {},
    filters: {},
    revenue: { perStage: [], missingPrice: [] },
    limits: waitlistSettings.limits,
    defaults: waitlistSettings.defaults,
  };

  // The routes the shared stub answers itself, with rows these tests read. Everything else gets the empty shape above.
  const stubRoutes = [
    '/platform-admin/health',
    '/manage/organizations',
    '/manage/places',
    '/manage/medical-services',
    '/manage/doctors',
    '/manage/specialties',
    '/manage/directory-listings',
    '/manage/payments',
    '/manage/bookings',
    '/manage/analytics',
    '/audit-log',
    '/manage/users',
    '/manage/section-counts',
  ];

  const panelApi = () =>
    adminPanelFetch({ organizations: [org], bookings: { count: 0, bookings: [] } }, (url) => {
      if (url.includes('/manage/waitlist/settings')) return { body: waitlistSettings };
      // Five sections read an answer whose shape is their own rather than a list under a key: two read the body as the
      // list itself (`setItems(r.data as AdminReview[])`), one reads two lists by name, one counts its rows by status and
      // kind, and the security section reads what tripped and what the second factor is doing.
      if (url.includes('/manage/reviews')) return { body: [] };
      if (url.includes('/manage/diagnosis-tags')) return { body: [] };
      if (url.includes('/manage/home-blocks')) return { body: { highlights: [], testimonials: [] } };
      if (url.includes('/manage/inbox')) return { body: { items: [], counts: { byStatus: {}, byKind: {}, new: 0 } } };
      if (url.includes('/security/status'))
        return {
          body: {
            generatedAt: '2026-12-28T10:00:00.000Z',
            windowMinutes: 15,
            thresholds: {},
            counts: {},
            last24h: {},
            topRoutes: [],
            tripped: [],
            totp: { enabled: false, enabledAt: null, pending: false, recoveryCodesLeft: 0 },
          },
        };
      if (stubRoutes.some((route) => url.includes(route))) return undefined;
      return { body: emptyPanelBody };
    });

  // One test per section rather than one loop over all of them: a section that throws while drawing takes its own test
  // down and names itself, instead of hiding the ones after it. The list is `sections.ts` - the file the strip is built
  // from - so a section added there is covered here without anyone remembering to add it.
  it.each([...TAB_KEYS])(
    'draws its own content when «%s» is opened',
    async (key) => {
      panelApi();
      render(<ManagePage />);
      await screen.findByText('المنشآت (1)');

      const link = document.querySelector(`[data-admin-tab="${key}"]`) as HTMLElement | null;
      expect(link).not.toBeNull();
      fireEvent.click(link as HTMLElement);
      await waitFor(() => expect(shownPanels().length).toBe(1));
    },
    20_000,
  );
});
