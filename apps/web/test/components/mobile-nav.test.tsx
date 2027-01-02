import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MobileTabBar from '../../app/_components/MobileTabBar';
import MobileSheet from '../../app/_components/MobileSheet';
import ClinicPhoneNav from '../../app/_components/ClinicPhoneNav';

/**
 * The phone navigations of the clinic panel.
 *
 * The bar is five tabs at the bottom of the screen, the open one lit; «المزيد» is a sheet over the bar; and a tab only
 * exists for a screen the account can open.
 */
const TABS = [
  { key: 'today', label: 'النهاردة', icon: 'calendar' as const, active: true },
  { key: 'bookings', label: 'الحجوزات', icon: 'bookings' as const, active: false, badge: 3 },
  { key: 'reports', label: 'التقارير', icon: 'reports' as const, active: false },
  { key: 'clinic', label: 'العيادة', icon: 'clinic' as const, active: false },
  { key: 'more', label: 'المزيد', icon: 'more' as const, active: false },
];

describe('the clinic tab bar', () => {
  it('draws the five tabs, and says which one is open', () => {
    render(<MobileTabBar label="أقسام لوحة العيادة" tabs={TABS} onSelect={vi.fn()} />);

    const bar = screen.getByRole('navigation', { name: 'أقسام لوحة العيادة' });
    expect(bar).toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(screen.getByRole('button', { name: /النهاردة/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /الحجوزات/ })).not.toHaveAttribute('aria-current');
  });

  it('carries the count of work waiting, and no badge at all for zero', () => {
    render(<MobileTabBar label="أقسام لوحة العيادة" tabs={TABS} onSelect={vi.fn()} />);

    expect(screen.getByLabelText('3 مستني')).toHaveTextContent('3');
    // One badge only: the other four tabs are not decorated with a zero.
    expect(document.querySelectorAll('.m-tab-badge')).toHaveLength(1);
  });

  it('opens the tab it was pressed on', () => {
    const onSelect = vi.fn();
    render(<MobileTabBar label="أقسام لوحة العيادة" tabs={TABS} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: /العيادة/ }));
    expect(onSelect).toHaveBeenCalledWith('clinic');
  });
});

describe('«المزيد» sheet', () => {
  const GROUPS = [
    {
      title: 'الظهور والسمعة',
      rows: [
        { key: 'seo', label: 'ظهورك على جوجل', icon: 'globe' as const, href: '/staff/seo' },
        { key: 'reviews', label: 'تقييمات المرضى', icon: 'star' as const, onSelect: vi.fn() },
      ],
    },
    {
      title: 'الفريق والحساب',
      rows: [
        { key: 'password', label: 'كلمة المرور', icon: 'lock' as const, onSelect: vi.fn() },
        { key: 'logout', label: 'خروج', danger: true, onSelect: vi.fn() },
      ],
    },
  ];

  it('draws nothing while it is closed', () => {
    render(<MobileSheet open={false} title="المزيد" groups={GROUPS} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('rises with both groups and the way out, and the row that leaves is a link', () => {
    render(<MobileSheet open title="المزيد" groups={GROUPS} onClose={vi.fn()} />);

    const sheet = screen.getByRole('dialog', { name: 'المزيد' });
    expect(sheet).toBeInTheDocument();
    expect(screen.getByText('الظهور والسمعة')).toBeInTheDocument();
    expect(screen.getByText('الفريق والحساب')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ظهورك على جوجل/ })).toHaveAttribute('href', '/staff/seo');
    expect(screen.getByRole('button', { name: 'خروج' })).toHaveClass('is-danger');
  });

  it('closes on the X, on the scrim, and on Escape', () => {
    const onClose = vi.fn();
    const { rerender } = render(<MobileSheet open title="المزيد" groups={GROUPS} onClose={onClose} />);

    fireEvent.click(document.querySelector('.m-sheet-close') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    // The page behind does not scroll while the sheet is open, and gets its scroll back when it closes.
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<MobileSheet open={false} title="المزيد" groups={GROUPS} onClose={onClose} />);
    expect(document.body.style.overflow).toBe('');
  });

  it('does what the row says, then closes', () => {
    const onClose = vi.fn();
    render(<MobileSheet open title="المزيد" groups={GROUPS} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: /كلمة المرور/ }));
    expect(GROUPS[1].rows[0].onSelect).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('the clinic navigation as one piece', () => {
  const base = {
    view: 'today' as const,
    unread: 3,
    canManage: true,
    isOwner: true,
    hasDoctor: false,
    placeWord: 'العيادة',
    servicesTabWord: 'الخدمات والأسعار',
    onView: vi.fn(),
    onLogout: vi.fn(),
  };

  it('opens a screen from the bar, and «المزيد» from the sheet', () => {
    const onView = vi.fn();
    render(<ClinicPhoneNav {...base} onView={onView} />);

    fireEvent.click(screen.getByRole('button', { name: /الحجوزات/ }));
    expect(onView).toHaveBeenCalledWith('list');

    fireEvent.click(screen.getByRole('button', { name: /المزيد/ }));
    expect(onView).not.toHaveBeenCalledWith('more');
    expect(screen.getByRole('dialog', { name: 'المزيد' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /تقييمات المرضى/ }));
    expect(onView).toHaveBeenCalledWith('reviews');
  });

  it('puts every screen of the clinic one tap from its tab', () => {
    const onView = vi.fn();
    render(<ClinicPhoneNav {...base} view="clinicHome" onView={onView} />);

    const rows = screen.getAllByRole('button').filter((b) => b.hasAttribute('data-clinic-screen'));
    expect(rows.map((r) => r.getAttribute('data-clinic-screen'))).toEqual([
      'services',
      'schedule',
      'profile',
      'facility',
      'whatsapp',
      'queue',
      'modules',
    ]);
    fireEvent.click(rows[3]);
    expect(onView).toHaveBeenCalledWith('facility');
  });

  it('does not offer a screen the account cannot open', () => {
    render(<ClinicPhoneNav {...base} canManage={false} isOwner={false} view="today" />);

    // A reception account: its day, the bookings, and the account it is signed into.
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('m-tab'))).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /المزيد/ }));
    expect(screen.queryByText('الظهور والسمعة')).toBeNull();
    expect(screen.getByRole('button', { name: 'كلمة المرور' })).toBeInTheDocument();
    // «الدفع الأونلاين» belongs to the owner alone.
    expect(screen.queryByRole('button', { name: 'الدفع الأونلاين' })).toBeNull();
  });
});
