import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DeleteAccountPage, { generateMetadata } from '../../app/delete-account/page';
import EraseForm from '../../app/delete-account/EraseForm';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const SITE = 'https://motobas-web.onrender.com';
const ERASE_URL = 'http://api.test/api/v1/bookings/manage/erase';

function fillForm(reference = 'MTB-4F7K2Q9XZ1', token = 'tok-123456') {
  fireEvent.change(screen.getByLabelText('رقم الحجز'), { target: { value: reference } });
  fireEvent.change(screen.getByLabelText('رمز الإدارة'), { target: { value: token } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: /امسح بياناتي من الحجز ده|بنمسح/ }));
}

describe('the delete-account page', () => {
  it('names the product and is indexable at its own address, because the store links straight to it', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch((url) => {
      if (new URL(url, 'http://x').pathname.endsWith('/public/texts')) return { body: { texts: {} } };
      return { body: {} };
    });
    const metadata = await generateMetadata();
    expect(metadata.title).toBe('حذف بياناتك');
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/delete-account`);
    vi.unstubAllEnvs();
  });

  it('gives the three real ways to delete, not a promise of a self-service delete the product cannot do', async () => {
    mockFetch();
    render(await DeleteAccountPage());

    expect(screen.getByRole('heading', { level: 1, name: 'حذف بياناتك' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /من جوه التطبيق/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /امسح بنفسك من هنا/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /لو مش معاك رقم الحجز أو الرمز/ })).toBeInTheDocument();
    // The self-service route is the form itself: the pair the manage-booking page uses.
    expect(screen.getByLabelText('رقم الحجز')).toBeInTheDocument();
    expect(screen.getByLabelText('رمز الإدارة')).toBeInTheDocument();
  });

  it('says what is erased and what stays, so nobody expects the clinic appointment to disappear', async () => {
    mockFetch();
    render(await DeleteAccountPage());

    expect(screen.getByText(/بيتحول لـ«محذوف»/)).toBeInTheDocument();
    expect(screen.getByText(/أقصاها ٢٤ شهر/)).toBeInTheDocument();
    expect(screen.getByText(/الحجز نفسه بيفضل عند العيادة/)).toBeInTheDocument();
    expect(screen.getByText(/الحجز الجاي مش بيتلغي بمسح البيانات/)).toBeInTheDocument();
  });

  it('offers a request email already written, so a patient without the code does not have to guess what to send', async () => {
    mockFetch();
    render(await DeleteAccountPage());

    const cta = screen.getByRole('link', { name: 'افتح رسالة طلب الحذف جاهزة' });
    const href = cta.getAttribute('href') ?? '';
    expect(href.startsWith('mailto:')).toBe(true);
    expect(decodeURIComponent(href)).toContain('طلب حذف بيانات - ميعاد');
    expect(decodeURIComponent(href)).toContain('رقم الموبايل اللي حجزت بيه');
  });
});

describe('erasing from the page without the app', () => {
  it('sends the booking number and the code to the server, and says the details are gone when it agrees', async () => {
    const { calls } = mockFetch((url) => (url === ERASE_URL ? { body: { erased: true, publicReference: 'MTB-4F7K2Q9XZ1' } } : undefined));
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(urls(calls)).toContain(ERASE_URL);
    const eraseCall = calls.find((c) => c.url === ERASE_URL)!;
    expect(eraseCall.init?.method).toBe('POST');
    expect(JSON.parse(String(eraseCall.init?.body))).toEqual({ publicReference: 'MTB-4F7K2Q9XZ1', manageToken: 'tok-123456' });
    expect(screen.getByRole('status')).toHaveTextContent('اتمسحت بياناتك من الحجز MTB-4F7K2Q9XZ1');
    // The pair is single use here: the page stops inviting another try with the same code.
    expect((screen.getByLabelText('رقم الحجز') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('رمز الإدارة') as HTMLInputElement).value).toBe('');
  });

  it('tells a patient who comes back a second time that nothing changed, instead of implying a second erase', async () => {
    mockFetch((url) =>
      url === ERASE_URL ? { body: { erased: true, alreadyErased: true, publicReference: 'MTB-4F7K2Q9XZ1' } } : undefined,
    );
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('كانت متمسحة خلاص، ومفيش حاجة اتغيرت'));
  });

  it('refuses a wrong or expired code by pointing at the email route, and keeps what was typed', async () => {
    mockFetch((url) => (url === ERASE_URL ? { status: 401, body: { message: 'unauthorized' } } : undefined));
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('رقم الحجز أو رمز الإدارة غلط'));
    expect((screen.getByLabelText('رقم الحجز') as HTMLInputElement).value).toBe('MTB-4F7K2Q9XZ1');
  });

  it('says there is no booking with that number rather than pretending it was deleted', async () => {
    mockFetch((url) => (url === ERASE_URL ? { status: 404, body: {} } : undefined));
    render(<EraseForm />);
    fillForm('MTB-0000000000');
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('مفيش حجز بالرقم ده'));
  });

  it('asks someone hammering the form to wait a minute instead of failing silently', async () => {
    mockFetch((url) => (url === ERASE_URL ? { status: 429, body: {} } : undefined));
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('طلبات كتير من نفس المكان'));
  });

  it('says the request failed when the server errors, and keeps the form usable', async () => {
    mockFetch((url) => (url === ERASE_URL ? { status: 500, body: {} } : undefined));
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('مقدرناش تنفيذ الطلب دلوقتي'));
    expect(screen.getByRole('button', { name: 'امسح بياناتي من الحجز ده' })).toBeEnabled();
  });

  it('says there is no connection when the request never leaves the phone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    render(<EraseForm />);
    fillForm();
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('مفيش اتصال'));
  });

  it('will not send an empty pair: the button stays off until both fields carry something', () => {
    mockFetch();
    render(<EraseForm />);
    const button = screen.getByRole('button', { name: 'امسح بياناتي من الحجز ده' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('رقم الحجز'), { target: { value: 'MTB-4F7K2Q9XZ1' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('رمز الإدارة'), { target: { value: 'tok-123456' } });
    expect(button).toBeEnabled();
  });

  it('trims what was pasted before it goes to the server, because a trailing space would read as a wrong code', async () => {
    const { calls } = mockFetch((url) => (url === ERASE_URL ? { body: { erased: true } } : undefined));
    render(<EraseForm />);
    fillForm('  MTB-4F7K2Q9XZ1 ', ' tok-123456 ');
    submit();

    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    const eraseCall = calls.find((c) => c.url === ERASE_URL)!;
    expect(JSON.parse(String(eraseCall.init?.body))).toEqual({ publicReference: 'MTB-4F7K2Q9XZ1', manageToken: 'tok-123456' });
  });
});
