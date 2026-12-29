import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AdBanner from '../../app/_components/AdBanner';
import type { PublicAd } from '../../app/_lib/ads';

/**
 * The picture in an ad space.
 *
 * The banner is drawn on the server, where the API's address is its loopback port. On 20 December 2026 a banner uploaded
 * in the panel reached the live page with `http://127.0.0.1:4000/...` in its src and drew nothing on a visitor's phone:
 * that address is the visitor's own machine. The picture has to come from the site's own origin, the same `/api/v1`
 * path every other browser call on the site uses.
 */
const ad: PublicAd = {
  id: 'ad-1',
  placement: 'HOME_CHIPS_BANNER',
  titleAr: 'بانر العروض',
  linkUrl: 'https://example.test/offer',
  imageUrl: '/public/ads/ad-1/image?v=1',
  width: 1200,
  height: 300,
  smallUrl: '/public/ads/ad-1/image?v=1&size=small',
  smallWidth: 640,
  smallHeight: 160,
};

describe('an ad banner', () => {
  it('loads the picture from the site itself, never from the API port the server happens to use', () => {
    render(<AdBanner ad={ad} space="home" />);

    const img = screen.getByRole('img', { name: 'بانر العروض' });
    expect(img).toHaveAttribute('src', '/api/v1/public/ads/ad-1/image?v=1');
    expect(img.getAttribute('src')).not.toContain('127.0.0.1');
    expect(img).toHaveAttribute('width', '1200');
    expect(img).toHaveAttribute('height', '300');
    // The phone-sized copy comes first in the srcset, and the wide one after it, both from the same origin.
    expect(img).toHaveAttribute('srcset', '/api/v1/public/ads/ad-1/image?v=1&size=small 640w, /api/v1/public/ads/ad-1/image?v=1 1200w');
    expect(img).toHaveAttribute('loading', 'lazy');
  });

  it('opens the link he wrote, marked as an ad', () => {
    render(<AdBanner ad={ad} space="home" />);

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://example.test/offer');
    expect(link).toHaveAttribute('rel', expect.stringContaining('sponsored'));
    expect(screen.getByText('إعلان')).toBeInTheDocument();
    // The label says it was paid for; the line under it says what was bought.
    expect(document.querySelector('[data-paid-reason]')?.textContent).toBe('مساحة إعلانية مدفوعة، مش نتيجة بحث');
  });

  it('keeps the same address when there is no phone-sized copy', () => {
    render(<AdBanner ad={{ ...ad, smallUrl: null }} space="search" />);

    const img = screen.getByRole('img', { name: 'بانر العروض' });
    expect(img).toHaveAttribute('src', '/api/v1/public/ads/ad-1/image?v=1');
    expect(img).not.toHaveAttribute('srcset');
  });
});
