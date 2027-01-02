import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { filterOrgs } from '../../app/admin/manage/tabs/OrgsTab';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * «المنشآت والفروع»: صفحة من عشرين، وفلتر نوع.
 *
 * The list was 159 cards in one scroll of 129,096 pixels. A page of twenty and a kind filter are what make it a list
 * someone can read: the same rows, cut into pages, with the count and the page number printed so nobody thinks the
 * list ends where the page does.
 */

type Reply = { status?: number; body?: unknown };

const org = (id: string, type: string, name: string) => ({
  id,
  name,
  type,
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 1 },
  createdAt: '2026-12-01T10:00:00Z',
});

const many = Array.from({ length: 45 }, (_, i) => org(`o${i + 1}`, i % 3 === 0 ? 'LABORATORY' : 'CLINIC', `منشأة ${i + 1}`));

const panel = (rows: Parameters<typeof adminPanelFetch>[0], overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(rows, overrides);

const cards = () => document.querySelectorAll('[data-admin-panel="shown"] .result-card').length;

describe('filterOrgs: kind', () => {
  it('keeps only the kind that was chosen', () => {
    const rows = [org('a', 'CLINIC', 'عيادة أ'), org('b', 'LABORATORY', 'معمل ب'), org('c', 'CLINIC', 'عيادة ج')];
    expect(filterOrgs(rows, {}, '', 'NEWEST', Date.now(), 'CLINIC').map((o) => o.id)).toEqual(['a', 'c']);
    expect(filterOrgs(rows, {}, '', 'NEWEST', Date.now(), 'LABORATORY').map((o) => o.id)).toEqual(['b']);
  });

  it('leaves the list whole when no kind is chosen', () => {
    const rows = [org('a', 'CLINIC', 'عيادة أ'), org('b', 'LABORATORY', 'معمل ب')];
    expect(filterOrgs(rows, {}, '', 'NEWEST', Date.now(), '')).toHaveLength(2);
  });

  it('searches and filters by kind together', () => {
    const rows = [org('a', 'CLINIC', 'عيادة النور'), org('b', 'LABORATORY', 'معمل النور'), org('c', 'LABORATORY', 'معمل الشرق')];
    expect(filterOrgs(rows, {}, 'النور', 'NEWEST', Date.now(), 'LABORATORY').map((o) => o.id)).toEqual(['b']);
  });
});

describe('admin panel: facilities paging', () => {
  it('shows twenty rows a page and says which page it is on', async () => {
    panel({ organizations: many });
    render(<ManagePage />);
    await screen.findByText('المنشآت (45)');

    expect(cards()).toBe(20);
    expect(inVisiblePanel().getByText('صفحة ١ من ٣')).toBeInTheDocument();
    expect(inVisiblePanel().getByText('٤٥ من ٤٥ منشأة')).toBeInTheDocument();
  });

  it('walks to the next page and back', async () => {
    panel({ organizations: many });
    render(<ManagePage />);
    await screen.findByText('المنشآت (45)');

    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'التالي' }));
    expect(inVisiblePanel().getByText('صفحة ٢ من ٣')).toBeInTheDocument();
    expect(cards()).toBe(20);

    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'التالي' }));
    expect(inVisiblePanel().getByText('صفحة ٣ من ٣')).toBeInTheDocument();
    // The last page holds what is left, not a full page of blanks.
    expect(cards()).toBe(5);

    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'السابق' }));
    expect(inVisiblePanel().getByText('صفحة ٢ من ٣')).toBeInTheDocument();
  });

  it('goes back to the first page when the kind changes', async () => {
    panel({ organizations: many });
    render(<ManagePage />);
    await screen.findByText('المنشآت (45)');

    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'التالي' }));
    expect(inVisiblePanel().getByText('صفحة ٢ من ٣')).toBeInTheDocument();

    fireEvent.change(inVisiblePanel().getByLabelText('نوع المنشأة'), { target: { value: 'LABORATORY' } });
    // Fifteen laboratories: one page, and the pager is gone with the second page it used to offer.
    expect(inVisiblePanel().getByText('١٥ من ٤٥ منشأة')).toBeInTheDocument();
    expect(inVisiblePanel().queryByText(/صفحة/)).toBeNull();
    expect(cards()).toBe(15);
  });
});
