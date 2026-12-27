import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';

/**
 * The panel on a phone: it opens on the screen of sections, a section opens on itself, and «كل الأقسام» brings the
 * screen back.
 *
 * The width is the whole subject here. `matchMedia` is what tells the page it is a phone, so each test hands the page
 * its own answer, and the one that changes its mind while the panel is open is testing the listener as much as the
 * first reading: a phone that is turned, or a window that is narrowed, is the same page.
 */
function viewport(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    media: '(max-width: 1023px)',
    onchange: null,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    addListener: (fn: () => void) => listeners.add(fn),
    removeListener: (fn: () => void) => listeners.delete(fn),
    dispatchEvent: () => false,
  };
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => query });
  return {
    resize(next: boolean) {
      query.matches = next;
      for (const fn of listeners) fn();
    },
  };
}

const sectionsScreen = () => document.querySelector('.admin-sections');
const backToSections = () => document.querySelector('[data-admin-back]');

afterEach(() => {
  window.history.replaceState(null, '', '/admin/manage');
});

describe('the panel on a phone', () => {
  it('opens on the sections screen, opens a section on itself, and comes back to the list', async () => {
    viewport(true);
    adminPanelFetch({ sectionCounts: { inbox: 3, bookings: 0, claims: 1, review: 0 } });
    render(<ManagePage />);

    // What is waiting comes first, and only the queues that have something in them.
    expect(await screen.findByText('مستني شغلك')).toBeInTheDocument();
    expect(document.querySelector('[data-section="inbox"]')).not.toBeNull();
    expect(document.querySelector('[data-section="bookings"] .admin-count')).toBeNull();
    // On the screen of sections there is nothing to go back to.
    expect(backToSections()).toBeNull();

    // A section: the screen of sections goes, and the way back to it takes its place.
    fireEvent.click(document.querySelector('[data-section="bookings"]')!);
    expect(sectionsScreen()).toBeNull();
    expect(backToSections()).not.toBeNull();

    fireEvent.click(backToSections()!);
    expect(await screen.findByText('مستني شغلك')).toBeInTheDocument();
    expect(backToSections()).toBeNull();
  });

  it('a link that names a section opens on that section, and the way back clears the address', async () => {
    viewport(true);
    window.location.hash = '#password';
    adminPanelFetch({});
    render(<ManagePage />);

    // The address wins over the phone's default: a link into the panel means that section.
    expect(await screen.findByText('كل الأقسام', { selector: '[data-admin-back]' })).toBeInTheDocument();
    expect(sectionsScreen()).toBeNull();
    expect(window.location.hash).toBe('#password');

    fireEvent.click(backToSections()!);
    expect(window.location.hash).toBe('');
    expect(sectionsScreen()).not.toBeNull();
  });

  it('a wide screen keeps the strip of tabs, and narrowing it while it is open turns it into the phone', async () => {
    const { resize } = viewport(false);
    adminPanelFetch({ sectionCounts: { inbox: 2, bookings: 0, claims: 0, review: 0 } });
    render(<ManagePage />);

    await waitFor(() => expect(document.querySelector('.admin-tabs')).not.toBeNull());
    expect(sectionsScreen()).toBeNull();
    expect(backToSections()).toBeNull();

    act(() => resize(true));
    expect(sectionsScreen()).not.toBeNull();
  });
});
