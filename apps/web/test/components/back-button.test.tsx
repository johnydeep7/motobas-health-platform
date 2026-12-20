import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/**
 * The way back inside the site.
 *
 * The site had none, so a patient who installed it to the home screen had no way out of a page except the brand in the
 * header. The rules: it is on every page but the home page, it goes back through the history it came in on, and it lands
 * on the home page when there is no history to go back to.
 */
const back = vi.fn();
const push = vi.fn();
let pathname = '/directory';

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ back, push, replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), forward: vi.fn() }),
}));

const { default: BackButton } = await import('../../app/_components/BackButton');

const withHistory = (length: number) => vi.spyOn(window.history, 'length', 'get').mockReturnValue(length);

describe('the way back', () => {
  it('is not on the home page', () => {
    pathname = '/';
    const { container } = render(<BackButton />);

    expect(container).toBeEmptyDOMElement();
  });

  it('is on an inner page, and is a real link to the home page under the script', () => {
    pathname = '/directory';
    render(<BackButton />);

    expect(screen.getByRole('link', { name: 'رجوع' })).toHaveAttribute('href', '/');
  });

  it('goes back through the history it came in on', () => {
    pathname = '/directory/place/x';
    withHistory(3);
    render(<BackButton />);

    fireEvent.click(screen.getByRole('link', { name: 'رجوع' }));

    expect(back).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('lands on the home page when there is no history behind it', () => {
    pathname = '/directory/place/x';
    withHistory(1);
    render(<BackButton />);

    fireEvent.click(screen.getByRole('link', { name: 'رجوع' }));

    expect(push).toHaveBeenCalledWith('/');
    expect(back).not.toHaveBeenCalled();
  });

  it('leaves a modified click to the browser, which opens it in a new tab', () => {
    pathname = '/search';
    withHistory(3);
    render(<BackButton />);

    fireEvent.click(screen.getByRole('link', { name: 'رجوع' }), { metaKey: true });

    expect(back).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('is on every page he listed, because they all draw the one header', () => {
    for (const page of ['/directory', '/search', '/book', '/manage-booking', '/about', '/privacy']) {
      pathname = page;
      const { unmount } = render(<BackButton />);
      expect(screen.getByRole('link', { name: 'رجوع' })).toBeInTheDocument();
      unmount();
    }
  });
});
