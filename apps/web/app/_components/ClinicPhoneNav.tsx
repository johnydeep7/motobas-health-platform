'use client';

import { useState } from 'react';
import MobileSheet from './MobileSheet';
import MobileTabBar from './MobileTabBar';
import NavIcon from './NavIcon';
import { CLINIC_TABS, CLINIC_TAB_VIEW, LAB_TABS, LAB_TAB_VIEW, clinicTabFor, labTabFor } from '../_lib/clinic-nav';
import type { MobileTab } from './MobileTabBar';
import type { SheetGroup } from './MobileSheet';
import type { StaffView } from '../staff/page-title';

/**
 * The clinic panel's navigation on a phone: five tabs at the bottom of the screen, and a sheet for the rest.
 *
 * The panel has sixteen screens in five groups. On a phone the groups used to sit above the day as one control called
 * «كل الأدوات», which put the desk's first booking below a menu taller than the screen. Here the three screens the desk
 * lives in are tabs, the clinic's own screens are one tab that opens them by name, and the two remaining groups (how the
 * place looks, and the account) are a sheet that rises over the bar.
 *
 * Nothing is removed: every screen the wide layout offers is one tap from the bar. A tab only exists for a screen the
 * account can open, so a reception account is not shown a tab that would open an empty report.
 */
export default function ClinicPhoneNav({
  view,
  unread,
  canManage,
  isOwner,
  hasDoctor,
  placeWord,
  servicesTabWord,
  lab = false,
  labCounts,
  onView,
  onLogout,
}: {
  view: StaffView | 'clinicHome';
  /** Unread notifications, from the bell's own count: the same number the bell shows, never a second one. */
  unread: number;
  canManage: boolean;
  isOwner: boolean;
  hasDoctor: boolean;
  placeWord: string;
  servicesTabWord: string;
  /** «المعمل»: the bar is the three queues and the catalogue, not the clinic's five. */
  lab?: boolean;
  /** The number in each of the lab's three queues, so a tab says how much work is behind it. */
  labCounts?: Record<string, number>;
  onView: (view: StaffView | 'clinicHome') => void;
  onLogout: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const current = lab ? labTabFor(view as StaffView) : clinicTabFor(view);

  const tabs: MobileTab[] = lab
    ? LAB_TABS.map((tab) => ({
        key: tab.key,
        label: tab.label,
        icon:
          tab.key === 'inbox'
            ? 'bookings'
            : tab.key === 'working'
              ? 'reports'
              : tab.key === 'ready'
                ? 'calendar'
                : tab.key === 'catalog'
                  ? 'clinic'
                  : 'more',
        active: current === tab.key,
        // The incoming queue carries its own count: a request nobody has looked at is the one number a lab must see.
        badge: tab.key === 'inbox' ? (labCounts?.REQUESTED ?? 0) || undefined : undefined,
      }))
    : CLINIC_TABS.filter((tab) => (tab.key === 'reports' || tab.key === 'clinic' ? canManage : true)).map((tab) => ({
        key: tab.key,
        label: tab.label,
        icon:
          tab.key === 'today'
            ? 'calendar'
            : tab.key === 'bookings'
              ? 'bookings'
              : tab.key === 'reports'
                ? 'reports'
                : tab.key === 'clinic'
                  ? 'clinic'
                  : 'more',
        active: current === tab.key,
        // The bookings tab carries the count of what the bell is holding: a new booking, a cancellation, a reschedule.
        badge: tab.key === 'bookings' ? unread : undefined,
      }));

  // The clinic's own screens, by the names the panel already uses for them.
  const clinicScreens: { key: StaffView; label: string }[] = [
    { key: 'services', label: servicesTabWord },
    { key: 'schedule', label: 'مواعيد العمل' },
    { key: 'profile', label: `بيانات ${placeWord}` },
    { key: 'facility', label: 'صفحة المكان' },
    { key: 'whatsapp', label: 'واتساب' },
    { key: 'queue', label: 'كود الباب والشاشة' },
    { key: 'modules', label: 'وحدات العيادة' },
  ];

  const groups: SheetGroup[] = [];
  // A laboratory's sheet is the account and nothing else: its queues and its catalogue are the four tabs, and every
  // clinic screen behind «المزيد» is a screen it does not have.
  if (lab) {
    groups.push({
      title: 'الحساب',
      rows: [
        ...(canManage ? [{ key: 'team', label: 'فريق العمل', icon: 'team' as const, href: '/staff/team' }] : []),
        { key: 'password', label: 'كلمة المرور', icon: 'lock' as const, onSelect: () => onView('password') },
        {
          key: 'logout',
          label: 'خروج',
          danger: true,
          detail: {
            title: 'خروج من الحساب',
            body: (close) => (
              <div className="m-sheet-confirm">
                <p>هترجع لشاشة الدخول، وهتحتاج تكتب كلمة المرور تاني لما تدخل.</p>
                <div className="m-sheet-confirm-actions">
                  <button type="button" className="btn btn-ghost" onClick={close}>
                    سيبها
                  </button>
                  <button type="button" className="btn btn-danger" onClick={onLogout}>
                    خروج
                  </button>
                </div>
              </div>
            ),
          },
        },
      ],
    });
  }
  if (canManage && !lab) {
    groups.push({
      title: 'الظهور والسمعة',
      rows: [
        { key: 'seo', label: 'ظهورك على جوجل', icon: 'globe', href: '/staff/seo' },
        { key: 'reviews', label: 'تقييمات المرضى', icon: 'star', onSelect: () => onView('reviews') },
      ],
    });
  }
  groups.push({
    title: 'الفريق والحساب',
    rows: [
      ...(canManage ? [{ key: 'team', label: 'فريق العمل', icon: 'team' as const, href: '/staff/team' }] : []),
      ...(isOwner ? [{ key: 'payments', label: 'الدفع الأونلاين', icon: 'card' as const, onSelect: () => onView('payments') }] : []),
      ...(hasDoctor ? [{ key: 'me', label: 'صفحتي', icon: 'person' as const, href: '/staff/me' }] : []),
      { key: 'password', label: 'كلمة المرور', icon: 'lock' as const, onSelect: () => onView('password') },
      {
        key: 'logout',
        label: 'خروج',
        danger: true,
        // The way out is the one row here that cannot be undone by coming back, so it asks inside the sheet instead of
        // ending the session the moment a thumb lands on the last row.
        detail: {
          title: 'خروج من الحساب',
          body: (close) => (
            <div className="m-sheet-confirm">
              <p>هترجع لشاشة الدخول، وهتحتاج تكتب كلمة المرور تاني لما تدخل.</p>
              <div className="m-sheet-confirm-actions">
                <button type="button" className="btn btn-ghost" onClick={close}>
                  سيبها
                </button>
                <button type="button" className="btn btn-danger" onClick={onLogout}>
                  خروج
                </button>
              </div>
            </div>
          ),
        },
      },
    ],
  });

  return (
    <>
      {!lab && view === 'clinicHome' && canManage && (
        <div className="m-list-card" aria-label="شاشات العيادة">
          {clinicScreens.map((screen) => (
            <button
              key={screen.key}
              type="button"
              className="m-list-row"
              data-clinic-screen={screen.key}
              onClick={() => onView(screen.key)}
            >
              <span className="m-list-row-label">{screen.label}</span>
              <NavIcon name="chevron" size={18} className="m-list-row-chevron" />
            </button>
          ))}
        </div>
      )}
      <MobileTabBar
        label={lab ? 'أقسام لوحة المعمل' : 'أقسام لوحة العيادة'}
        tabs={tabs}
        onSelect={(key) => {
          if (key === 'more') {
            setMoreOpen(true);
            return;
          }
          if (lab) {
            onView(LAB_TAB_VIEW[key as 'inbox' | 'working' | 'ready' | 'catalog']);
            return;
          }
          onView(CLINIC_TAB_VIEW[key as 'today' | 'bookings' | 'reports' | 'clinic']);
        }}
      />
      <MobileSheet open={moreOpen} title="المزيد" groups={groups} onClose={() => setMoreOpen(false)} />
    </>
  );
}
