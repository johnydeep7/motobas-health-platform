import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import BookingModeNote from '../../app/_components/BookingModeNote';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';

// «إزاي الميعاد بيتأكد»: two words, and the mode comes from the place's own data. The badge is what makes the
// homepage's sentence true, so the three cases are pinned here: direct, request, and a place with no booking at all.

describe('«إزاي الميعاد بيتأكد»', () => {
  it('says a direct place confirms on the spot', () => {
    render(<BookingModeNote mode="DIRECT" />);
    expect(screen.getByText('ميعاد مؤكد على طول')).toBeInTheDocument();
    expect(document.querySelector('[data-book-mode]')).toHaveAttribute('data-book-mode', 'DIRECT');
  });

  it('says a reviewing place confirms the request, in its own words and its own colour', () => {
    render(<BookingModeNote mode="REQUEST" />);
    const badge = screen.getByText('العيادة بتأكد الطلب');
    expect(badge).toHaveClass('is-request');
    expect(badge).not.toHaveClass('is-direct');
    expect(badge).toHaveAttribute('data-book-mode', 'REQUEST');
  });

  it('draws nothing for a place that takes no bookings at all', () => {
    const { container } = render(<BookingModeNote mode={null} />);
    expect(container.textContent).toBe('');
    expect(document.querySelector('[data-book-mode]')).toBeNull();
  });

  it('takes the words from the text table, so the owner can reword them', () => {
    render(<BookingModeNote mode="DIRECT" texts={{ 'book.mode.badge.direct': 'بيتأكد فورًا' }} />);
    expect(screen.getByText('بيتأكد فورًا')).toBeInTheDocument();
  });

  // The shipped words and the homepage sentence are the two things the badge promises; a missing key would leave the
  // badge blank and the sentence empty.
  it('ships the three keys the badge and the homepage read', () => {
    expect(SITE_TEXT_DEFAULTS['book.mode.badge.direct']).toBe('ميعاد مؤكد على طول');
    expect(SITE_TEXT_DEFAULTS['book.mode.badge.request']).toBe('العيادة بتأكد الطلب');
    expect(SITE_TEXT_DEFAULTS['home.bookMode']).toContain('احجز من غير حساب');
  });
});
