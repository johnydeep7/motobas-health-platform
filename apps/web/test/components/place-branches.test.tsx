import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PlaceView from '../../app/_components/PlaceView';
import type { PlaceBooking, SeoPlace } from '../../app/_lib/seo';

const listing: SeoPlace = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: null,
  verification: 'VERIFIED',
  hours: null,
};
const pageUrl = 'https://motobas.test/directory/place/l1';
const booking = (over: Partial<PlaceBooking> = {}): PlaceBooking => ({ linked: true, services: [], ...over });

describe('the card that opens the facility page', () => {
  it('offers one chip to the branch page when the place has one branch', () => {
    render(<PlaceView listing={listing} booking={booking({ branches: [{ id: 'br1', name: 'الفرع الرئيسي' }] })} pageUrl={pageUrl} />);
    const card = screen.getByRole('region', { name: 'صفحة المكان' });
    expect(card).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'افتح صفحة المكان' });
    expect(link).toHaveAttribute('href', '/clinic/br1');
  });

  it('offers one chip per branch when the place has several', () => {
    render(
      <PlaceView
        listing={listing}
        booking={booking({
          branches: [
            { id: 'br1', name: 'الفرع الرئيسي' },
            { id: 'br2', name: 'فرع السعادة' },
          ],
        })}
        pageUrl={pageUrl}
      />,
    );
    expect(screen.getByRole('link', { name: 'الفرع الرئيسي' })).toHaveAttribute('href', '/clinic/br1');
    expect(screen.getByRole('link', { name: 'فرع السعادة' })).toHaveAttribute('href', '/clinic/br2');
    expect(screen.queryByRole('link', { name: 'افتح صفحة المكان' })).toBeNull();
  });

  it('renders nothing new for an unlinked place, or a linked one with no branch', () => {
    const { rerender } = render(<PlaceView listing={listing} booking={booking({ linked: false })} pageUrl={pageUrl} />);
    expect(screen.queryByRole('region', { name: 'صفحة المكان' })).toBeNull();
    expect(document.querySelector('a[href^="/clinic/"]')).toBeNull();
    rerender(<PlaceView listing={listing} booking={booking({ branches: [] })} pageUrl={pageUrl} />);
    expect(screen.queryByRole('region', { name: 'صفحة المكان' })).toBeNull();
    rerender(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    expect(screen.queryByRole('region', { name: 'صفحة المكان' })).toBeNull();
  });
});
