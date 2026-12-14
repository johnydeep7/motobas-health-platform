import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FacilityCard from '../../app/_components/FacilityCard';

const place = {
  id: 'p1', kind: 'CLINIC', nameAr: 'عيادة درغام لطب الأسنان', specialtyAr: 'أسنان', villageNameAr: 'السعادة',
  addressText: 'قرية السعادة', phone: '+201027736901', verification: 'VERIFIED' as const, openNow: 'OPEN' as const,
  nextSlotAt: '2026-12-14T08:00:00.000Z',
  nearestSlot: { id: 'slot-1', startsAt: '2026-12-14T08:00:00.000Z', serviceId: 'svc-1', serviceNameAr: 'كشف أسنان', price: null, currency: 'EGP' },
  nextSlots: [{ id: 'slot-1', startsAt: '2026-12-14T08:00:00.000Z', serviceId: 'svc-1', serviceNameAr: 'كشف أسنان', price: null, currency: 'EGP' }],
};

describe('the card’s booking sheet', () => {
  it('opens on the nearest time with the place, the service and the time, and no price line', () => {
    render(<FacilityCard place={place} showPhoto={false} bookSheet />);
    fireEvent.click(document.querySelector('[data-card-slot]') as HTMLElement);
    const sheet = screen.getByRole('dialog');
    expect(sheet.textContent).toContain('عيادة درغام لطب الأسنان');
    expect(sheet.textContent).toContain('السعادة');
    expect(sheet.textContent).toContain('كشف أسنان');
    // The clinic never verified a price, so the sheet says nothing about money at all.
    expect(sheet.querySelector('[data-sheet-price]')).toBeNull();
    expect(sheet.textContent).not.toContain('جنيه');
  });

  it('carries the exact slot into the booking page, so the patient lands on that time', () => {
    render(<FacilityCard place={place} showPhoto={false} bookSheet />);
    fireEvent.click(document.querySelector('[data-card-slot]') as HTMLElement);
    const confirm = screen.getByRole('link', { name: 'كمّل الحجز' });
    const href = confirm.getAttribute('href') ?? '';
    expect(href).toContain('service=svc-1');
    expect(href).toContain('slot=slot-1');
    expect(href).toContain('date=2026-12-14');
  });

  it('shows a verified price, and only when the clinic published one', () => {
    const priced = {
      ...place,
      nearestSlot: { ...place.nearestSlot, price: 100 },
      nextSlots: place.nextSlots.map((slot) => ({ ...slot, price: 100 })),
    };
    render(<FacilityCard place={priced} showPhoto={false} bookSheet />);
    fireEvent.click(document.querySelector('[data-card-slot]') as HTMLElement);
    expect(screen.getByRole('dialog').textContent).toContain('١٠٠ جنيه');
  });

  it('closes on Escape', () => {
    render(<FacilityCard place={place} showPhoto={false} bookSheet />);
    fireEvent.click(document.querySelector('[data-card-slot]') as HTMLElement);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('links straight to the booking page when the owner has the sheet switched off', () => {
    render(<FacilityCard place={place} showPhoto={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const link = screen.getByRole('link', { name: /اليوم|اليوم/ });
    expect(link.getAttribute('href')).toContain('mode=DIRECT');
  });

  it('opens from «أقرب موعد» on a place that only takes requests, so the sheet is not dead where there are no slot buttons', () => {
    const requestOnly = { ...place, nextSlots: [], bookingMode: 'REQUEST' as const };
    render(<FacilityCard place={requestOnly} showPhoto={false} bookSheet />);
    fireEvent.click(document.querySelector('[data-card-nearest]') as HTMLElement);
    expect(screen.getByRole('dialog').textContent).toContain('كشف أسنان');
    // A request is a day the clinic confirms, and the sheet says so rather than promising a time.
    expect(screen.getByRole('dialog').textContent).toContain('تأكد الساعة');
  });

  it('offers only the chosen day’s times when the visitor filtered to a day', () => {
    const twoDays = {
      ...place,
      nextSlots: [
        { id: 'slot-1', startsAt: '2026-12-14T08:00:00.000Z', serviceId: 'svc-1', serviceNameAr: 'كشف أسنان' },
        { id: 'slot-2', startsAt: '2026-12-16T09:00:00.000Z', serviceId: 'svc-1', serviceNameAr: 'كشف أسنان' },
      ],
    };
    render(<FacilityCard place={twoDays} showPhoto={false} bookSheet day="2026-12-16" />);
    const chips = document.querySelectorAll('[data-card-slot]');
    expect(chips.length).toBe(1);
  });
});

describe('the suggestion list and the results under it', () => {
  it('closes when the visitor scrolls on to the places, so the first card is not covered by a row', async () => {
    const { default: DirectoryFilterBar } = await import('../../app/_components/DirectoryFilterBar');
    const { render: r } = await import('@testing-library/react');
    const { fireEvent: f, screen: s } = await import('@testing-library/react');
    r(<DirectoryFilterBar
      value={{ kind: '', specialty: '', village: '', openOnly: false, q: 'أسن' }}
      onChange={() => undefined} onReset={() => undefined}
      kinds={[]} specialties={[]} villages={[]} openCount={0} shown={1} total={1}
      suggestions={() => [{ patch: { specialty: 'أسنان', q: '' }, label: 'أسنان', hint: 'تخصص' }]} />);
    f.focus(s.getByRole('combobox'));
    expect(s.getByRole('listbox')).toBeTruthy();
    f.scroll(window);
    expect(s.queryByRole('listbox')).toBeNull();
  });
});
