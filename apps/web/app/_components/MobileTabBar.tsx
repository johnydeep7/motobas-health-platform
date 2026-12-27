'use client';

import NavIcon from './NavIcon';
import type { NavIconName } from './NavIcon';

/**
 * The phone's five tabs, fixed to the bottom of the screen.
 *
 * The desk's day is worked with one thumb, so the five things it does are always in reach instead of under a menu at the
 * top of the page. A tab is a real button: the open one is announced as the current page, and a tab with work waiting
 * carries the number of it. The number is the caller's, never a guess here: a tab without a count draws no badge, so a
 * zero is never printed as if it were work.
 */
export type MobileTab = {
  key: string;
  label: string;
  icon: NavIconName;
  active: boolean;
  /** Work waiting on this tab. 0, or absent, draws no badge. */
  badge?: number;
};

export default function MobileTabBar({
  tabs,
  onSelect,
  label,
}: {
  tabs: MobileTab[];
  onSelect: (key: string) => void;
  label: string;
}) {
  return (
    <nav className="m-tabbar" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={`m-tab${tab.active ? ' is-active' : ''}`}
          aria-current={tab.active ? 'page' : undefined}
          data-tab={tab.key}
          onClick={() => onSelect(tab.key)}
        >
          <span className="m-tab-icon">
            <NavIcon name={tab.icon} size={24} />
            {tab.badge ? (
              <span className="m-tab-badge" aria-label={`${tab.badge} مستني`}>
                {tab.badge}
              </span>
            ) : null}
          </span>
          <span className="m-tab-label">{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
