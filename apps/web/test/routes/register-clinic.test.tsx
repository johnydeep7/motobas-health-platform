import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RegisterClinicPage from '../../app/register-clinic/page';
import { mockFetch, urls } from '../helpers/fetch';

// «سجّل عيادتك»: the public signup form. It reads the villages and sections the directory already has, refuses a weak
// password before it reaches the server, and tells the owner what happened in words he can act on.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));

const AREAS = {
  items: [
    { id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس' },
    { id: 'v2', nameAr: 'سيدي سالم', districtNameAr: 'كفر الشيخ' },
  ],
};

const SPECIALTIES = {
  items: [
    { key: 'pediatrics', nameAr: 'أطفال', kind: 'SPECIALITY' },
    { key: 'dentistry', nameAr: 'أسنان', kind: 'SPECIALITY' },
    { key: 'lab', nameAr: 'معمل', kind: 'SERVICE' },
  ],
};

function directory(opts: { signup?: (body: Record<string, unknown>) => { status?: number; body?: unknown } } = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    const method = init?.method ?? 'GET';
    if (method === 'POST' && path === '/public/clinic-signup') {
      return opts.signup?.(JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    }
    if (path === '/directory/areas') return { body: AREAS };
    if (path === '/directory/specialties') return { body: SPECIALTIES };
    return { body: {} };
  });
}

/** Submits the form itself: a click on the button would be stopped by the browser's own required-field checks. */
function submit() {
  fireEvent.submit(screen.getByRole('button', { name: 'إرسال الطلب' }).closest('form')!);
}

function fill(over: Record<string, string> = {}) {
  const values = {
    ownerName: 'أحمد سعيد',
    identifier: '01000000000',
    password: 'Miaadpass2026',
    clinicName: 'عيادة النور',
    addressLine: 'شارع المستشفى',
    ...over,
  };
  fireEvent.change(screen.getByLabelText('اسمك'), { target: { value: values.ownerName } });
  fireEvent.change(screen.getByLabelText('البريد الإلكتروني أو رقم الموبايل (للدخول)'), { target: { value: values.identifier } });
  fireEvent.change(screen.getByLabelText('كلمة المرور (12 حرف على الأقل، أرقام وحروف)'), { target: { value: values.password } });
  fireEvent.change(screen.getByLabelText('اسم المكان'), { target: { value: values.clinicName } });
  fireEvent.change(screen.getByLabelText('العنوان بالتفصيل'), { target: { value: values.addressLine } });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('«سجّل عيادتك» - what the form offers', () => {
  it('offers the villages the directory has, with the district when it differs', async () => {
    directory();
    render(<RegisterClinicPage />);

    await screen.findByRole('option', { name: 'مطوبس' });
    expect(screen.getByRole('option', { name: 'سيدي سالم (كفر الشيخ)' })).toBeInTheDocument();
  });

  it('offers only the directory sections, and hides them for a pharmacy', async () => {
    directory();
    render(<RegisterClinicPage />);

    await screen.findByRole('option', { name: 'أطفال' });
    expect(screen.queryByRole('option', { name: 'معمل' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('النوع'), { target: { value: 'PHARMACY' } });

    expect(screen.queryByLabelText('التخصص')).not.toBeInTheDocument();
    expect(screen.getByText(/الصيدلية مش بمواعيد حجز/)).toBeInTheDocument();
  });
});

describe('«سجّل عيادتك» - what it refuses before sending', () => {
  it('refuses a short password, and one with no numbers', async () => {
    const { calls } = directory();
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill({ password: 'Miaadpass' });
    submit();
    expect(await screen.findByText(/كلمة المرور 12 حرفًا على الأقل/)).toBeInTheDocument();

    fill({ password: '012345678901' });
    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('التخصص'), { target: { value: 'أطفال' } });
    submit();
    await screen.findByText(/كلمة المرور 12 حرفًا على الأقل/);

    expect(urls(calls).some((u) => u.includes('clinic-signup'))).toBe(false);
  });

  it('refuses without a village, and without a section while the directory offers one', async () => {
    const { calls } = directory();
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill();
    submit();
    expect(await screen.findByText('اختر البلد.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    submit();
    expect(await screen.findByText('اختر التخصص.')).toBeInTheDocument();

    expect(urls(calls).some((u) => u.includes('clinic-signup'))).toBe(false);
  });
});

describe('«سجّل عيادتك» - what it sends and what it says back', () => {
  it('sends the form, trims the identifier, and drops the section for a pharmacy', async () => {
    const sent: Array<Record<string, unknown>> = [];
    directory({
      signup: (body) => {
        sent.push(body);
        return { body: {} };
      },
    });
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill({ identifier: '  sara@example.com  ' });
    fireEvent.change(screen.getByLabelText('النوع'), { target: { value: 'PHARMACY' } });
    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('هاتف المكان (اختياري)'), { target: { value: '  ' } });
    submit();

    await waitFor(() => expect(sent.length).toBe(1));
    expect(sent[0]).toMatchObject({
      ownerName: 'أحمد سعيد',
      identifier: 'sara@example.com',
      clinicName: 'عيادة النور',
      type: 'PHARMACY',
      villageId: 'v1',
      addressLine: 'شارع المستشفى',
    });
    expect(sent[0]).not.toHaveProperty('phone');
    expect(sent[0]).not.toHaveProperty('specialtyAr');
  });

  it('shows the request landed, and what the owner can prepare while he waits', async () => {
    directory();
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill();
    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('التخصص'), { target: { value: 'أطفال' } });
    submit();

    expect(await screen.findByRole('heading', { name: 'وصلنا طلبك' })).toBeInTheDocument();
    expect(screen.getByText(/ستراجع الإدارة البيانات/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'دخول الموظفين' })).toHaveAttribute('href', '/staff');
  });

  it('tells a registered email apart from too many attempts, and from data it could not read', async () => {
    let status = 409;
    directory({ signup: () => ({ status, body: {} }) });
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill();
    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('التخصص'), { target: { value: 'أطفال' } });
    submit();
    expect(await screen.findByText(/مسجل من قبل/)).toBeInTheDocument();

    status = 429;
    submit();
    expect(await screen.findByText('محاولات كثيرة. حاول بعد ساعة.')).toBeInTheDocument();

    status = 400;
    submit();
    expect(await screen.findByText(/راجع البيانات/)).toBeInTheDocument();
  });

  it('says the connection failed instead of pretending the request went through', async () => {
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
      if ((init?.method ?? 'GET') === 'POST' && path === '/public/clinic-signup') throw new Error('offline');
      if (path === '/directory/areas') return { body: AREAS };
      if (path === '/directory/specialties') return { body: SPECIALTIES };
      return { body: {} };
    });
    render(<RegisterClinicPage />);
    await screen.findByRole('option', { name: 'مطوبس' });

    fill();
    fireEvent.change(screen.getByLabelText('البلد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('التخصص'), { target: { value: 'أطفال' } });
    submit();

    expect(await screen.findByText(/حدثت مشكلة في الاتصال/)).toBeInTheDocument();
  });
});
