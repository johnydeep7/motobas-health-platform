import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookingCodeCard from '../../app/_components/BookingCodeCard';

/**
 * «كود واتساب للحجز» on the patient's side: the six digits, the one button that opens the clinic's own WhatsApp, and the
 * replacement code the tracking page can ask for when the first one was lost.
 */
const inTen = () => new Date(Date.now() + 10 * 60_000).toISOString();

describe('the WhatsApp code on the booking receipt', () => {
  it('shows the six digits and one button that opens the clinic’s WhatsApp with the message already written', () => {
    render(
      <BookingCodeCard
        issued={{ code: '482913', expiresAt: inTen(), whatsapp: { phone: '+201000000001', url: 'https://wa.me/201000000001?text=%D9%83' } }}
      />,
    );
    expect(screen.getByText('482913')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'ابعت الكود واتساب' });
    expect(link.getAttribute('href')).toBe('https://wa.me/201000000001?text=%D9%83');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('says so plainly when the clinic has no WhatsApp number yet, and still shows the digits', () => {
    render(<BookingCodeCard issued={{ code: '482913', expiresAt: inTen(), whatsapp: null }} />);
    expect(screen.getByText('482913')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ابعت الكود واتساب' })).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('رقم واتساب');
  });

  it('asks the server for a replacement code and shows what came back', async () => {
    const onRequestNew = vi.fn(async () => ({
      ok: true,
      data: { code: '777111', expiresAt: inTen(), whatsapp: { phone: '+201000000001', url: 'https://wa.me/201000000001?text=x' } },
    }));
    render(<BookingCodeCard issued={null} status={{ required: true, status: 'EXPIRED' }} onRequestNew={onRequestNew} />);
    fireEvent.click(screen.getByRole('button', { name: 'اطلب كود واتساب' }));
    await waitFor(() => expect(screen.getByText('777111')).toBeInTheDocument());
    expect(onRequestNew).toHaveBeenCalledTimes(1);
  });

  it('reports the clinic’s confirmation instead of offering a button', () => {
    render(<BookingCodeCard issued={null} status={{ required: true, status: 'VERIFIED' }} />);
    expect(screen.getByText(/اتأكد عند العيادة/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('stops calling the code usable the moment its time is up, without a reload', () => {
    // A code that ran out a minute ago: the digits must be gone, and the one thing left to do is ask for a new one.
    const past = new Date(Date.now() - 60_000).toISOString();
    const onRequestNew = vi.fn(async () => ({ ok: false, data: { message: 'استنى شوية' } }));
    render(
      <BookingCodeCard
        issued={{ code: '482913', expiresAt: past, whatsapp: { phone: '+201000000001', url: 'https://wa.me/201000000001?text=x' } }}
        onRequestNew={onRequestNew}
      />,
    );
    expect(screen.queryByText('482913')).toBeNull();
    expect(screen.queryByRole('link', { name: 'ابعت الكود واتساب' })).toBeNull();
    expect(screen.getByText(/مدة الكود خلصت/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'اطلب كود واتساب' })).toBeInTheDocument();
  });

  it('counts its own clock: five seconds of code, eleven seconds later it is gone and says why', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T09:00:00Z'));
    try {
      render(
        <BookingCodeCard
          issued={{
            code: '482913',
            expiresAt: new Date(Date.now() + 5_000).toISOString(),
            whatsapp: { phone: '+201000000001', url: 'https://wa.me/201000000001?text=x' },
          }}
          onRequestNew={async () => ({ ok: false, data: { message: 'استنى شوية' } })}
        />,
      );
      expect(screen.getByText('482913')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(11_000);
      });
      expect(screen.queryByText('482913')).toBeNull();
      expect(screen.getByText(/مدة الكود خلصت/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('copies the code with its message, and says so when the clipboard refuses', async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<BookingCodeCard issued={{ code: '482913', message: 'كود 482913', expiresAt: inTen(), whatsapp: null }} />);
    fireEvent.click(screen.getByRole('button', { name: 'انسخ الكود والرسالة' }));
    await waitFor(() => expect(screen.getByText('اتنسخ')).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith('482913\nكود 482913');
  });
});
