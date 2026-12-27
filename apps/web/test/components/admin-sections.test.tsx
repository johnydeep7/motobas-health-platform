import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AdminSections from '../../app/admin/manage/AdminSections';

/**
 * The admin panel on a phone: a screen of sections, not a drawer and not a strip of tabs.
 *
 * What has to hold: every section is one tap from this screen, the search filters as he types, and a number only ever
 * appears beside a section that really has that much waiting.
 */
const COUNTS = { inbox: 5, bookings: 3, claims: 2, review: 0 };

describe('the admin sections screen', () => {
  it('puts the work that is waiting first, with its own count', () => {
    render(<AdminSections counts={COUNTS} onSelect={vi.fn()} />);

    const pending = screen.getByRole('heading', { name: 'مستني شغلك' }).parentElement as HTMLElement;
    expect(within(pending).getByText('3 أقسام')).toBeInTheDocument();
    const cards = screen.getAllByRole('link').filter((a) => a.hasAttribute('data-section') && a.className.includes('admin-pending-row'));
    expect(cards.map((c) => c.getAttribute('data-section'))).toEqual(['inbox', 'bookings', 'claims']);
    expect(cards[0]).toHaveTextContent('5');
    // «طلبات تعديل المنشآت» has nothing waiting, so it is not a card and carries no zero.
    expect(cards.some((c) => c.getAttribute('data-section') === 'review')).toBe(false);
  });

  it('holds every section of the panel, in its groups', () => {
    render(<AdminSections counts={COUNTS} onSelect={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'كل الأقسام' })).toBeInTheDocument();
    expect(screen.getByText('37 قسم')).toBeInTheDocument();
    for (const group of ['تحكم الموقع', 'الصفحة الرئيسية', 'المنشآت والخدمات', 'الأماكن', 'الحجوزات والناس والمدفوعات']) {
      expect(screen.getByRole('heading', { name: group })).toBeInTheDocument();
    }
    // Every one of the thirty-seven is a link on this screen: one tap to the section, never two.
    const rows = screen.getAllByRole('link').filter((a) => a.className.includes('admin-row'));
    expect(rows).toHaveLength(37);
  });

  it('opens the section it was asked for', () => {
    const onSelect = vi.fn();
    render(<AdminSections counts={COUNTS} onSelect={onSelect} />);

    fireEvent.click(document.querySelector('[data-section="bookings"].admin-pending-row') as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith('bookings');

    const rows = screen.getAllByRole('link').filter((a) => a.className.includes('admin-row'));
    fireEvent.click(rows[0]);
    expect(onSelect).toHaveBeenCalledWith('site');
  });

  it('filters as he types, and leaves the waiting list aside while he looks for one section', () => {
    render(<AdminSections counts={COUNTS} onSelect={vi.fn()} />);

    fireEvent.change(screen.getByRole('searchbox', { name: 'دوّر على قسم' }), { target: { value: 'المدفوعات' } });

    const rows = screen.getAllByRole('link').filter((a) => a.className.includes('admin-row'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('المدفوعات');
    expect(screen.getByRole('heading', { name: 'نتايج البحث' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'مستني شغلك' })).toBeNull();
  });

  it('says there is no such section rather than showing a blank screen', () => {
    render(<AdminSections counts={COUNTS} onSelect={vi.fn()} />);

    fireEvent.change(screen.getByRole('searchbox', { name: 'دوّر على قسم' }), { target: { value: 'ززززز' } });

    expect(screen.getByRole('status')).toHaveTextContent('مفيش قسم بالاسم ده');
    expect(screen.getAllByRole('link').filter((a) => a.className.includes('admin-row'))).toHaveLength(0);
  });

  it('draws no number before the counts arrive', () => {
    render(<AdminSections counts={null} onSelect={vi.fn()} />);

    expect(screen.queryByRole('heading', { name: 'مستني شغلك' })).toBeNull();
    expect(document.querySelector('.admin-count')).toBeNull();
    // The sections themselves are there at once: the screen does not wait for a number to be useful.
    expect(screen.getByRole('heading', { name: 'كل الأقسام' })).toBeInTheDocument();
  });
});
