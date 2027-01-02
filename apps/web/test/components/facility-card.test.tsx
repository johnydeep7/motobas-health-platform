import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import FacilityCard from '../../app/_components/FacilityCard';
import AdBanner from '../../app/_components/AdBanner';
import { clearMemo } from '../../app/_lib/ttl-cache';
import { getFeatures, FEATURES_OFF } from '../../app/_lib/features';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = {
  id: 'p1',
  kind: 'DOCTOR',
  nameAr: 'د. منى عبد الله',
  specialtyAr: 'أطفال',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجيش',
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow: 'OPEN' as const,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the card's actions on a phone", () => {
  it('gives the secondary links a full tap target, not the height of their own text', () => {
    // The WhatsApp and details links sit beside the main button and were 24px tall, half a fingertip. The rule is
    // read from the stylesheet because the size lives in CSS; jsdom cannot lay it out.
    // Read from the app root: `import.meta.url` is an http URL under the test runner, so `new URL(..., import.meta.url)`
    // produced a non-file URL and readFileSync threw, which failed this test on main and with it the Sonar job.
    const css = readFileSync(path.resolve(process.cwd(), 'app/globals.css'), 'utf8');
    const rule = css.match(/\.facility-card-actions a:not\(\.cta\)\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain('min-height:44px');
  });
});

describe('the facility card', () => {
  it('puts up to three real times on the card, each one straight into booking', () => {
    const nextSlots = [
      { startsAt: '2026-12-12T08:00:00.000Z', serviceId: 'sv1' },
      { startsAt: '2026-12-12T09:30:00.000Z', serviceId: 'sv2' },
      { startsAt: '2026-12-12T11:00:00.000Z', serviceId: 'sv1' },
      { startsAt: '2026-12-12T12:00:00.000Z', serviceId: 'sv1' },
    ];
    const { container } = render(<FacilityCard place={{ ...place, nextSlots, bookingServiceId: 'sv1' }} showPhoto={false} />);

    const buttons = container.querySelectorAll('.card-slot');
    expect(buttons).toHaveLength(3);
    // The time carries the service it belongs to, so a tap books the right one.
    expect(buttons[0]).toHaveAttribute('href', '/book?service=sv1&mode=DIRECT');
    expect(buttons[1]).toHaveAttribute('href', '/book?service=sv2&mode=DIRECT');
  });

  it('draws only the fields the place actually has', () => {
    const { container } = render(<FacilityCard place={{ ...place, photoUrl: '/photo', photoThumbUrl: '/photo?size=thumb' }} showPhoto />);
    // The photo is a small, lazily loaded picture inside a fixed frame, so it cannot shift the page.
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/api/v1/photo?size=thumb');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('480');
    // The facts that exist.
    expect(screen.getByText('د. منى عبد الله')).toBeInTheDocument();
    expect(screen.getByText(/أطفال/)).toBeInTheDocument();
    expect(screen.getByText('مفتوح الآن')).toBeInTheDocument();
    // No slot is stored for this place, so the card says nothing about a time.
    expect(screen.queryByText(/أقرب موعد/)).toBeNull();
    // No rating, no review count: nothing is invented to fill the card.
    expect(container.textContent).not.toMatch(/تقييم|نجوم|review/i);
  });

  it('hides the photo when the owner turned that switch off, and when there is none', () => {
    const { container } = render(<FacilityCard place={{ ...place, photoThumbUrl: '/photo' }} showPhoto={false} />);
    expect(container.querySelector('img')).toBeNull();
    const { container: empty } = render(<FacilityCard place={place} showPhoto />);
    expect(empty.querySelector('img')).toBeNull();
  });

  it('offers «احجز» only when there is a service a booking would reach', () => {
    const { rerender } = render(
      <FacilityCard
        place={{ ...place, bookingServiceId: 'svc-1', bookingMode: 'DIRECT', nextSlotAt: '2030-01-01T09:00:00.000Z' }}
        showPhoto={false}
      />,
    );
    expect(screen.getByRole('link', { name: 'احجز' }).getAttribute('href')).toBe('/book?service=svc-1&mode=DIRECT');
    expect(screen.getByText(/أقرب موعد/)).toBeInTheDocument();
    // A request-mode service asks for a confirmation, and the card says so instead of promising a time.
    rerender(<FacilityCard place={{ ...place, bookingServiceId: 'svc-2', bookingMode: 'REQUEST' }} showPhoto={false} />);
    expect(screen.getByRole('link', { name: 'اطلب حجز' }).getAttribute('href')).toBe('/book?service=svc-2&mode=REQUEST');
    // Nothing bookable: the one action is the phone, and never a form that cannot be sent.
    rerender(<FacilityCard place={place} showPhoto={false} />);
    expect(screen.queryByRole('link', { name: /احجز/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'اتصل' }).getAttribute('href')).toBe('tel:+201004419520');
  });

  // A featured place bought a position in the order, not a banner: the label says «مميز», and the line under it says
  // why the card is above the others. «إعلان» belongs to the bought spaces, not to a ranked result.
  it('marks a pinned place «مميز» and says why it is up here', () => {
    const { container } = render(<FacilityCard place={{ ...place, isFeatured: true }} showPhoto={false} />);
    expect(screen.getByText('مميز')).toBeInTheDocument();
    expect(screen.queryByText('إعلان')).toBeNull();
    const reason = container.querySelector('[data-paid-reason]');
    expect(reason).not.toBeNull();
    expect(reason!.textContent).toBe('مكان مدفوع، بيظهر في أول التخصص');
    const plain = render(<FacilityCard place={place} showPhoto={false} />);
    expect(plain.container.textContent).not.toContain('مميز');
    expect(plain.container.querySelector('[data-paid-reason]')).toBeNull();
    expect(container.querySelector('[data-dir-card]')).not.toBeNull();
  });
});

describe('an ad space', () => {
  const ad = {
    id: 'a1',
    placement: 'SEARCH_TOP',
    titleAr: 'صيدلية النور',
    linkUrl: 'https://example.test/offer',
    imageUrl: '/public/ads/a1/image?v=1',
    width: 1200,
    height: 300,
    smallUrl: '/public/ads/a1/image?v=1&size=small',
    smallWidth: 640,
    smallHeight: 160,
  };

  it('says «إعلان», opens in a new tab, and reserves its space before the picture loads', () => {
    const { container } = render(<AdBanner ad={ad} space="search" />);
    const link = container.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://example.test/offer');
    expect(link.getAttribute('rel')).toContain('sponsored');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('target')).toBe('_blank');
    const img = container.querySelector('img')!;
    // Width and height on the element plus an aspect ratio in CSS: no layout shift while it loads.
    expect(img.getAttribute('width')).toBe('1200');
    expect(img.getAttribute('height')).toBe('300');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('srcset')).toContain('size=small');
    expect(screen.getByText('إعلان')).toBeInTheDocument();
  });
});

describe('the switches', () => {
  it('reads the API answer, and treats a failure as everything off', async () => {
    mockFetch((url) =>
      url.includes('/public/features') ? { body: { switches: { FACILITY_CARD: true, ADS_SEARCH_TOP: true, NOPE: true } } } : undefined,
    );
    const on = await getFeatures();
    expect(on.FACILITY_CARD).toBe(true);
    expect(on.ADS_SEARCH_TOP).toBe(true);
    // A key the page does not know cannot switch anything on.
    expect(Object.keys(on).sort()).toEqual(Object.keys(FEATURES_OFF).sort());

    // The switches are kept for a minute, so the two failures below are read after that minute is over. Within it the
    // page is answered from what it already has, which is the point of keeping them.
    clearMemo();
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await getFeatures()).toEqual(FEATURES_OFF);
    clearMemo();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    expect(await getFeatures()).toEqual(FEATURES_OFF);
  });

  it('asks the API once for two pages drawn in the same minute', async () => {
    const { calls } = mockFetch((url) => (url.includes('/public/features') ? { body: { switches: { FACILITY_CARD: true } } } : undefined));
    await getFeatures();
    await getFeatures();
    expect(urls(calls).filter((url) => url.includes('/public/features'))).toHaveLength(1);
  });
});
