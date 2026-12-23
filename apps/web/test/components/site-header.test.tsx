import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SiteHeader from '../../app/_components/SiteHeader';
import { SiteChromeProvider } from '../../app/_components/SiteChrome';
import { DEFAULT_NAV } from '../../app/_lib/site-nav';

/**
 * The header draws what he kept in the panel: the words, the order and the switches. The defaults are the four links
 * and the order he asked for on 20 December, and «تواصل» is a menu of his channels rather than a page.
 */
const CHANNELS = [
  { id: 'whatsapp', type: 'whatsapp' as const, label: 'واتساب', value: '201012345678', enabled: true },
  { id: 'telegram', type: 'telegram' as const, label: 'تليجرام', value: '@motobas', enabled: true },
  { id: 'phone', type: 'phone' as const, label: 'اتصال', value: '01012345678', enabled: false },
];

const draw = (props: Parameters<typeof SiteHeader>[0] = {}) =>
  render(
    <SiteChromeProvider nav={DEFAULT_NAV} channels={CHANNELS}>
      <SiteHeader {...props} />
    </SiteChromeProvider>,
  );

describe('the header', () => {
  it('draws his links in his order, and «الدليل» is not one of them', () => {
    const { container } = draw();
    const row = container.querySelector('.top-links') as HTMLElement;
    const words = [...row.children].map((child) =>
      child.tagName === 'DETAILS' ? child.querySelector('summary')?.textContent : child.textContent,
    );
    expect(words).toEqual(['اعرف دورك', 'سجل منشاتك', 'دخول الموظفين', 'تواصل']);
    expect(screen.queryByRole('link', { name: 'الدليل' })).toBeNull();
  });

  it('keeps the staff door in the links row, so the first row is the brand and the action alone', () => {
    const { container } = draw();
    expect(container.querySelector('.top-links a[href="/staff"]')).not.toBeNull();
    expect(container.querySelector('.header-staff')).toBeNull();
    expect(container.querySelector('.header-utility')).toBeNull();
    expect(container.querySelector('.header-cta')?.textContent).toBe('احجز موعدًا');
  });

  it('opens the ways to reach him from «تواصل», and leaves out a channel he switched off', () => {
    const { container } = draw();
    const menu = container.querySelector('.nav-contact') as HTMLElement;
    expect(menu.querySelector('summary')?.textContent).toBe('تواصل');
    const hrefs = [...menu.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/contact', 'https://wa.me/201012345678', 'https://t.me/motobas']);
    expect(hrefs.some((href) => href?.startsWith('tel:'))).toBe(false);
  });

  it('draws only the links he switched on, in the order he put them', () => {
    const nav = [
      { id: 'staff', label: 'دخول الفريق', href: '/staff' },
      { id: 'know-your-turn', label: 'دورك', href: '/#know-your-turn' },
    ];
    const { container } = render(
      <SiteChromeProvider nav={nav} channels={CHANNELS}>
        <SiteHeader />
      </SiteChromeProvider>,
    );
    const row = container.querySelector('.top-links') as HTMLElement;
    expect([...row.children].map((child) => child.textContent)).toEqual(['دخول الفريق', 'دورك']);
  });

  it('draws his own logo when he set one in «تحكم الموقع», and the built-in mark when he did not', () => {
    const withLogo = render(
      <SiteChromeProvider nav={DEFAULT_NAV} channels={CHANNELS} logoUrl="https://example.test/logo.png">
        <SiteHeader />
      </SiteChromeProvider>,
    );
    expect(withLogo.container.querySelector('img.brand-logo')?.getAttribute('src')).toBe('https://example.test/logo.png');
    withLogo.unmount();
    const { container } = draw();
    expect(container.querySelector('img.brand-logo')).toBeNull();
    expect(container.querySelector('.brand-lockup')).not.toBeNull();
  });

  it('draws no staff door or action inside the staff and admin panels', () => {
    const { container } = draw({ cta: false, nav: 'none' });
    expect(container.querySelector('a[href="/staff"]')).toBeNull();
    expect(screen.queryByText('احجز موعدًا')).toBeNull();
  });
});
