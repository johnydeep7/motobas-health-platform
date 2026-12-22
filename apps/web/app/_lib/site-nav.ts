import { cache } from 'react';
import { apiBase } from './api-base';
import { SITE_SETTINGS_TAG } from './site-settings-tag';

/**
 * The header's links, as the owner set them in the panel.
 *
 * He writes the words, the order and which ones show; the destination of each item is a page of this site and stays in
 * the code. The defaults below are what a fresh database, a rollback or an unreachable API renders, so the header is
 * never empty: the same four links and the same order he asked for.
 */
export type NavItem = { id: string; label: string; href: string };

/** The order he asked for on 20 December, in his words. */
export const DEFAULT_NAV: NavItem[] = [
  { id: 'know-your-turn', label: 'اعرف دورك', href: '/#know-your-turn' },
  { id: 'register-clinic', label: 'سجل منشاتك', href: '/register-clinic' },
  { id: 'staff', label: 'دخول الموظفين', href: '/staff' },
  { id: 'contact', label: 'تواصل', href: '#contact' },
];

/** The item that opens the ways to reach him instead of a page. */
export const CONTACT_ITEM_ID = 'contact';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

export const getSiteNav = cache(async (): Promise<NavItem[]> => {
  try {
    // A minute: long enough that the free instance is not asked on every page view, short enough that a word he
    // changes shows up while he is still looking at the header.
    const response = await fetch(`${apiBase}/public/site-nav`, { next: { revalidate: 60, tags: [SITE_SETTINGS_TAG] } });
    if (!response.ok) return DEFAULT_NAV;
    const data = (await response.json()) as { items?: unknown };
    if (!Array.isArray(data.items)) return DEFAULT_NAV;
    const items: NavItem[] = [];
    for (const row of data.items) {
      if (!row || typeof row !== 'object') continue;
      const item = row as Partial<NavItem>;
      const id = text(item.id);
      const label = text(item.label);
      const href = text(item.href);
      if (!id || !label || !href) continue;
      items.push({ id, label, href });
      if (items.length === 6) break;
    }
    return items.length ? items : DEFAULT_NAV;
  } catch {
    return DEFAULT_NAV;
  }
});
