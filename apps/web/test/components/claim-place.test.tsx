import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlaceView from '../../app/_components/PlaceView';
import type { SeoPlace } from '../../app/_lib/seo';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const listing: SeoPlace = {
  id: 'l1', kind: 'DOCTOR', nameAr: 'د. منى السيد', specialtyAr: 'أطفال', villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية', phone: null, verification: 'VERIFIED', hours: null,
};
const pageUrl = 'https://motobas.test/directory/place/l1';
const areas = { items: [{ id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس' }, { id: 'v2', nameAr: 'سيدي سالم' }] };

const fill = () => {
  fireEvent.change(screen.getByLabelText(/اسمك/), { target: { value: 'منى السيد' } });
  fireEvent.change(screen.getByLabelText(/الإيميل أو رقم الموبايل/), { target: { value: 'mona@example.test' } });
  fireEvent.change(screen.getByLabelText(/كلمة المرور/), { target: { value: 'Strong-Pass-12' } });
  fireEvent.change(screen.getByLabelText(/تليفون المكان/), { target: { value: '01000000002' } });
};

describe('«هل دي عيادتك؟ استلم الصفحة»', () => {
  it('offers the claim on a place nobody owns, and hides it once a clinic owns the place', () => {
    const { rerender } = render(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    expect(screen.getByRole('button', { name: 'استلم الصفحة' })).toBeInTheDocument();
    rerender(<PlaceView listing={listing} booking={{ linked: true, services: [] }} pageUrl={pageUrl} />);
    expect(screen.queryByRole('button', { name: 'استلم الصفحة' })).toBeNull();
  });

  it('opens the form prefilled from the place and reads the villages only then', async () => {
    const api = mockFetch((url) => (url.endsWith('/directory/areas') ? { body: areas } : undefined));
    render(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    expect(api.calls.some((c) => c.url.endsWith('/directory/areas'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'استلم الصفحة' }));

    await waitFor(() => expect(screen.getByLabelText('البلد')).toHaveValue('v1'));
    expect(api.calls.filter((c) => c.url.endsWith('/directory/areas'))).toHaveLength(1);
    expect(screen.getByLabelText('اسم المكان')).toHaveValue('د. منى السيد');
    expect(screen.getByLabelText('العنوان بالتفصيل')).toHaveValue('شارع الجمهورية');
    expect(screen.getByLabelText('النوع')).toHaveValue('INDIVIDUAL_PRACTICE');
    expect(screen.getByText(/الصفحة ملهاش رقم/)).toBeInTheDocument();
  });

  it('sends the claim through the clinic sign-up endpoint with the place id', async () => {
    const api = mockFetch((url, init) => {
      if (url.endsWith('/directory/areas')) return { body: areas };
      if (url.endsWith('/public/clinic-signup') && init?.method === 'POST') return { status: 201, body: { ok: true, claim: true } };
      return undefined;
    });
    render(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    fireEvent.click(screen.getByRole('button', { name: 'استلم الصفحة' }));
    await waitFor(() => expect(screen.getByLabelText('البلد')).toHaveValue('v1'));
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'إرسال طلب الاستلام' }));

    await waitFor(() => expect(screen.getByText('وصلنا طلبك')).toBeInTheDocument());
    const post = api.calls.find((c) => c.url.endsWith('/public/clinic-signup'));
    const body = JSON.parse(String(post?.init?.body));
    expect(body.directoryListingId).toBe('l1');
    expect(body.specialtyAr).toBe('أطفال');
    expect(body.villageId).toBe('v1');
    expect(body.phone).toBe('01000000002');
    expect(body.type).toBe('INDIVIDUAL_PRACTICE');
  });

  it('shows the API Arabic message when the place already has an open claim', async () => {
    mockFetch((url, init) => {
      if (url.endsWith('/directory/areas')) return { body: areas };
      if (url.endsWith('/public/clinic-signup') && init?.method === 'POST') {
        return { status: 409, body: { messageAr: 'فيه طلب استلام للمكان ده تحت المراجعة بالفعل. الإدارة هترد على صاحبه.' } };
      }
      return undefined;
    });
    render(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    fireEvent.click(screen.getByRole('button', { name: 'استلم الصفحة' }));
    await waitFor(() => expect(screen.getByLabelText('البلد')).toHaveValue('v1'));
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'إرسال طلب الاستلام' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('تحت المراجعة بالفعل'));
  });

  it('refuses a weak password before it reaches the API', async () => {
    const api = mockFetch((url) => (url.endsWith('/directory/areas') ? { body: areas } : undefined));
    render(<PlaceView listing={listing} booking={null} pageUrl={pageUrl} />);
    fireEvent.click(screen.getByRole('button', { name: 'استلم الصفحة' }));
    await waitFor(() => expect(screen.getByLabelText('البلد')).toHaveValue('v1'));
    fill();
    fireEvent.change(screen.getByLabelText(/كلمة المرور/), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال طلب الاستلام' }));

    expect(screen.getByRole('alert')).toHaveTextContent('12 حرف');
    expect(api.calls.some((c) => c.url.endsWith('/public/clinic-signup'))).toBe(false);
  });
});
