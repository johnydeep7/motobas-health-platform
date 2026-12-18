import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HomeStats } from '../../app/_components/HomeSections';
import type { HomepageStats } from '../../app/_lib/homepage';

/**
 * «الأرقام الحقيقية»: the four directory figures, and the one line that can be made untrue by test bookings.
 *
 * The API owns the switch: it sends a number only when the owner turned the line on and the count is above his
 * minimum, and null otherwise. The page draws what it is given, so the two cases below are the whole of its job.
 */
const tiles = [
  { key: 'places', labelAr: 'مكانًا في الدليل', value: 154 },
  { key: 'villages', labelAr: 'قرية ومنطقة', value: 35 },
  { key: 'hours', labelAr: 'مكانًا بمواعيد عمل منشورة', value: 26 },
  { key: 'bookable', labelAr: 'عيادات بمواعيد حجز أونلاين', value: 1 },
];

const stats = (overrides: Partial<HomepageStats> = {}): HomepageStats => ({
  places: 154,
  villages: 35,
  phones: 120,
  publishedHours: 26,
  bookableClinics: 1,
  bookingsThisMonth: null,
  minBookings: 5,
  tiles,
  ...overrides,
});

const TRUST = 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة.';

describe('the home page numbers and the booking line inside them', () => {
  it('draws the four directory figures and no booking line while the switch is off', () => {
    render(<HomeStats stats={stats()} trustLine={TRUST} />);

    for (const tile of tiles) expect(screen.getByText(tile.labelAr)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByText(/حجزًا مؤكدًا هذا الشهر/)).not.toBeInTheDocument();
  });

  it('draws the line the API handed it once the switch is on, and nothing when the figure is withheld', () => {
    const { rerender } = render(<HomeStats stats={stats({ bookingsThisMonth: 6 })} trustLine={TRUST} />);
    expect(screen.getByText(/حجزًا مؤكدًا هذا الشهر/)).toBeInTheDocument();
    expect(screen.getByText(/يتجاوز ٥ حجوزات/)).toBeInTheDocument();

    // Below his minimum, or with the switch off, the API sends null and the page does not put a zero in its place.
    rerender(<HomeStats stats={stats({ bookingsThisMonth: null })} trustLine={TRUST} />);
    expect(screen.queryByText(/حجزًا مؤكدًا هذا الشهر/)).not.toBeInTheDocument();
    for (const tile of tiles) expect(screen.getByText(tile.labelAr)).toBeInTheDocument();
  });
});
