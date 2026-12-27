import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';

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
