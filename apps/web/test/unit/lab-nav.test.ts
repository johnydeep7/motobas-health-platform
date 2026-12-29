import { describe, expect, it } from 'vitest';
import { labTabFor, LAB_TAB_VIEW, LAB_TABS } from '../../app/_lib/clinic-nav';

/**
 * «المعمل»: the lab's own bar.
 *
 * A laboratory has no day, no bookings and no reports, so it does not read the clinic's five tabs: it reads three
 * queues and the catalogue, and everything else is one sheet away. A lab screen that lit a clinic tab would put the
 * lab's technician in front of a list that can never fill, so each lab view is tested against its own bar.
 */
describe('the lab tab bar mapping', () => {
  it('has the three queues and the catalogue, in the order the work moves', () => {
    expect(LAB_TABS.map((t) => t.label)).toEqual([
      'طلبات واردة',
      'شغال عليها',
      'جاهزة',
      'التحاليل',
      'المزيد',
    ]);
  });

  it('lights the queue a request is in, and keeps a walk-in on the incoming queue', () => {
    expect(labTabFor('labInbox')).toBe('inbox');
    expect(labTabFor('labNew')).toBe('inbox');
    expect(labTabFor('labWorking')).toBe('working');
    expect(labTabFor('labReady')).toBe('ready');
    expect(labTabFor('facility')).toBe('catalog');
    expect(labTabFor('profile')).toBe('catalog');
  });

  it('sends every other screen to «المزيد», so no lab screen is left with nothing lit', () => {
    for (const view of ['reviews', 'payments', 'password', 'modules', 'today'] as const) {
      expect(labTabFor(view)).toBe('more');
    }
  });

  it('opens a real screen from each tab that opens one', () => {
    expect(LAB_TAB_VIEW.inbox).toBe('labInbox');
    expect(LAB_TAB_VIEW.working).toBe('labWorking');
    expect(LAB_TAB_VIEW.ready).toBe('labReady');
    expect(LAB_TAB_VIEW.catalog).toBe('facility');
    expect(Object.keys(LAB_TAB_VIEW)).toHaveLength(4);
  });
});
