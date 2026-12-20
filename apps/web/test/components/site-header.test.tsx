import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import SiteHeader, { PUBLIC_NAV } from '../../app/_components/SiteHeader';
import { resetNav } from '../helpers/nav';

afterEach(() => { resetNav(); vi.unstubAllEnvs(); });

describe('the header', () => {
  it('offers the staff door beside the action, pointing where the footer points', () => {
    const { container } = render(<SiteHeader />);
    const doors = [...container.querySelectorAll('a[href="/staff"]')];
    expect(doors.length).toBe(2);
    expect(doors.map((a) => a.textContent)).toEqual(['دخول الموظفين', 'دخول الموظفين']);
    // One sits in the first row beside «احجز موعدًا», the other in the narrow-phone strip above the brand row.
    expect(doors[0].closest('.header-utility')).not.toBeNull();
    expect(doors[1].classList.contains('header-staff')).toBe(true);
  });

  it('keeps the three public links alone on their own row', () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const { container } = render(<SiteHeader />);
    const links = within(container.querySelector('.top-links') as HTMLElement).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(PUBLIC_NAV.map((l) => l.label));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(PUBLIC_NAV.map((l) => l.href));
  });

  it('draws no staff door or action inside the staff and admin panels', () => {
    const { container } = render(<SiteHeader cta={false} nav="none" />);
    expect(container.querySelector('a[href="/staff"]')).toBeNull();
    expect(screen.queryByText('احجز موعدًا')).toBeNull();
  });
});
