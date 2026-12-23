import { vi } from 'vitest';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import InboundForm from '../../app/_components/InboundForm';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const contact = { kind: 'contact' as const, submitLabel: 'ابعت الرسالة', successTitle: 'وصلتنا رسالتك', successLines: ['هنرد عليك.'] };
const partner = { kind: 'partner' as const, submitLabel: 'ابعت طلب الشراكة', successTitle: 'وصلنا طلب الشراكة', successLines: ['هنكلمك.'] };

const fill = (name = 'أحمد', phone = '01012345678', message = 'الحجز مش ظاهر عندي') => {
  fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/رقم الموبايل/), { target: { value: phone } });
  fireEvent.change(screen.getByLabelText(/رسالتك|ملاحظات/), { target: { value: message } });
  fireEvent.click(screen.getByRole('checkbox'));
};

const sent = (calls: Array<{ url: string; init?: RequestInit }>) => calls.find((c) => c.init?.method === 'POST');

describe('the spam trap on the public forms', () => {
  it('keeps the hidden trap field from widening the page, so a phone cannot swipe into blank space', () => {
    const { container } = render(<InboundForm {...contact} />);
    const trap = container.querySelector('input[name="website"]')!.parentElement as HTMLElement;
    // A negative left offset inside a static parent stretches the document: the visitor can scroll sideways onto
    // nothing. The trap is clipped in place instead.
    expect(trap.style.left).toBe('');
    expect(trap.style.clipPath || trap.style.clip).toBeTruthy();
    expect(trap.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('input[name="website"]')).toHaveAttribute('tabindex', '-1');
  });
});

describe('the contact form', () => {
  it('sends what the person typed to the contact endpoint and shows the confirmation with a reference', async () => {
    const { calls } = mockFetch((url) =>
      url.includes('/public/contact')
        ? { status: 201, body: { reference: 'TB-1A2B3C4D', receivedAt: '2026-12-10T16:00:00.000Z' } }
        : undefined,
    );
    render(<InboundForm {...contact} />);

    fill();
    fireEvent.change(screen.getByLabelText('نوع المشكلة'), { target: { value: 'BOOKING' } });
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));

    expect(await screen.findByText('وصلتنا رسالتك')).toBeInTheDocument();
    expect(screen.getByText('TB-1A2B3C4D')).toBeInTheDocument();

    const body = JSON.parse(String(sent(calls)?.init?.body));
    expect(sent(calls)?.url).toBe('http://api.test/api/v1/public/contact');
    expect(body).toMatchObject({
      name: 'أحمد',
      phone: '01012345678',
      message: 'الحجز مش ظاهر عندي',
      topic: 'BOOKING',
      consent: true,
      honeypot: '',
    });
    // The time on screen is sent too: it is one of the two free spam checks.
    expect(typeof body.elapsedMs).toBe('number');
  });

  it('refuses to send a message with no phone or no agreement, before it ever reaches the API', async () => {
    const { calls } = mockFetch();
    render(<InboundForm {...contact} />);

    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'أحمد' } });
    fireEvent.change(screen.getByLabelText(/رقم الموبايل/), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('رسالتك'), { target: { value: 'مشكلة' } });
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));
    expect(screen.getByRole('alert')).toHaveTextContent('رقم موبايل صحيح');
    expect(calls.length).toBe(0);

    fireEvent.change(screen.getByLabelText(/رقم الموبايل/), { target: { value: '01012345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));
    expect(screen.getByRole('alert')).toHaveTextContent('يجب الموافقة');
    expect(calls.length).toBe(0);
  });

  it('says what to do when the address has written too many messages, and keeps the words on screen', async () => {
    mockFetch((url) => (url.includes('/public/contact') ? { status: 429, body: { messageAr: 'محاولات كتير' } } : undefined));
    render(<InboundForm {...contact} />);

    fill();
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('حاول بعد ساعة');
    expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد');
  });

  it('does not show a confirmation when the API refuses the message', async () => {
    mockFetch((url) => (url.includes('/public/contact') ? { status: 400, body: { message: 'bad' } } : undefined));
    render(<InboundForm {...contact} />);

    fill();
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('لم تصل الرسالة');
    expect(screen.queryByText('وصلتنا رسالتك')).toBeNull();
  });

  it('sends the hidden field a person never sees, so a bot that fills it can be told apart', async () => {
    const { calls } = mockFetch((url) => (url.includes('/public/contact') ? { status: 201, body: { reference: 'TB-999' } } : undefined));
    render(<InboundForm {...contact} />);

    fireEvent.change(screen.getByLabelText('الموقع'), { target: { value: 'http://spam.example' } });
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'ابعت الرسالة' }));
    await waitFor(() => expect(sent(calls)).toBeTruthy());
    expect(JSON.parse(String(sent(calls)?.init?.body)).honeypot).toBe('http://spam.example');
  });
});

describe('the partner form', () => {
  it('asks for the city, sends the partner type, and confirms with the words of a partner request', async () => {
    const { calls } = mockFetch((url) =>
      url.includes('/public/partner') ? { status: 201, body: { reference: 'TB-PARTNER1' } } : undefined,
    );
    render(<InboundForm {...partner} />);

    fill('صيدلية النور', '01111111111', 'صيدلية في السعادة وعايزين ننضم');
    fireEvent.change(screen.getByLabelText('نوع الشريك'), { target: { value: 'PHARMACY' } });
    fireEvent.change(screen.getByLabelText('المدينة أو القرية'), { target: { value: 'السعادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'ابعت طلب الشراكة' }));

    expect(await screen.findByText('وصلنا طلب الشراكة')).toBeInTheDocument();
    const body = JSON.parse(String(sent(calls)?.init?.body));
    expect(sent(calls)?.url).toBe('http://api.test/api/v1/public/partner');
    expect(body).toMatchObject({ partnerType: 'PHARMACY', city: 'السعادة' });
    expect(body.topic).toBeUndefined();
  });

  it('will not send a partner request with no place, because he has to know where to call', async () => {
    const { calls } = mockFetch();
    render(<InboundForm {...partner} />);

    fill('معمل', '01000000000', 'معمل تحاليل');
    fireEvent.click(screen.getByRole('button', { name: 'ابعت طلب الشراكة' }));
    expect(screen.getByRole('alert')).toHaveTextContent('المدينة أو القرية');
    expect(calls.length).toBe(0);
  });
});
