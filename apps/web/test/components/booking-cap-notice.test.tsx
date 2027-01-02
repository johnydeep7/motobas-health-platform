import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import BookingCapNotice from '../../app/_components/BookingCapNotice';

// «وصلت للسقف»: the free plan's monthly booking cap, said on the clinic's own dashboard before a patient is told no.

const cap = (over: Record<string, unknown> = {}) => ({
  applies: true,
  used: 305,
  cap: 300,
  limit: 330,
  action: 'STOP',
  overCap: true,
  overLimit: false,
  ...over,
});

const call = (data: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 500, data }));

describe('«وصلت للسقف»', () => {
  it('says nothing while the clinic is under its cap, or when it is on a paid stage', async () => {
    const under = call(cap({ used: 10, overCap: false, overLimit: false }));
    const { container, unmount } = render(<BookingCapNotice call={under} organizationId="o1" />);
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    unmount();

    const paid = call(cap({ applies: false }));
    const second = render(<BookingCapNotice call={paid} organizationId="o1" />);
    await Promise.resolve();
    expect(second.container).toBeEmptyDOMElement();
  });

  it('warns once the cap is reached and still lets bookings through inside the margin', async () => {
    const notice = call(cap());
    render(<BookingCapNotice call={notice} organizationId="o1" />);
    expect(await screen.findByText(/وصلت لسقف الباقة المجانية \(305 من 300 حجز الشهر ده\) — الترقية تكمّل\./)).toBeInTheDocument();
    expect(notice).toHaveBeenCalledWith('/organizations/o1/booking-cap');
  });

  it('says the new booking is stopped when the cap acts on «إيقاف عند السقف»', async () => {
    render(<BookingCapNotice call={call(cap({ used: 331, overLimit: true }))} organizationId="o1" />);
    expect(await screen.findByText(/الحجز الجديد موقوف دلوقتي/)).toBeInTheDocument();
  });

  it('stays quiet when the read fails', async () => {
    const { container } = render(<BookingCapNotice call={call({}, false)} organizationId="o1" />);
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });
});
