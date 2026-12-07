import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { mockFetch } from '../helpers/fetch';

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1', kind: 'CLINIC', nameAr: 'عيادة النور', specialtyAr: 'أسنان', villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية', phone: '01000000000', notes: null, verificationStatus: 'UNVERIFIED',
  organizationId: null, organization: null, hours: null,
  sources: [{ url: 'https://example.test/clinic', label: 'دليل تجريبي' }], ...over,
});

describe('admin directory section', () => {
  it('lists the places with their status, sources and hours, and reviews one through the API', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/manage/directory-listings') && (init?.method ?? 'GET') === 'GET') return { body: { items: [listing()] } };
      if (url.includes('/manage/')) return { body: [] };
      if (url.includes('/directory-listings/l1/review')) return { body: { id: 'l1', verificationStatus: 'VERIFIED' } };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الدليل/ }));

    expect(await screen.findByRole('heading', { name: 'الدليل (1)' })).toBeInTheDocument();
    expect(screen.getByText('الإجمالي 1 · موثق 0 · غير موثق 1')).toBeInTheDocument();
    expect(screen.getByText(/https:\/\/example\.test\/clinic/)).toBeInTheDocument();
    expect(screen.getByText('المواعيد: المواعيد مش منشورة')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'تأكيد من صاحب المنصة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(fetchMock.calls.some((c) => c.url.includes('/directory-listings/l1/review'))).toBe(true));
    const review = fetchMock.calls.find((c) => c.url.includes('/directory-listings/l1/review'))!;
    expect(review.init?.method).toBe('POST');
    expect(String(review.init?.body)).toContain('"decision":"VERIFIED"');
    expect(String(review.init?.body)).toContain('تأكيد من صاحب المنصة');
  });

  it('says the list failed to load instead of showing an empty directory', async () => {
    mockFetch((url) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/manage/directory-listings')) return { status: 502, body: { message: 'Bad gateway' } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الدليل/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل الدليل (502)');
    expect(screen.queryByRole('heading', { name: 'الدليل (0)' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'جرّب تاني' })).toBeInTheDocument();
  });

  it('filters by status and searches, and offers to verify only what is shown', async () => {
    mockFetch((url) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/manage/directory-listings')) return { body: { items: [listing(), listing({ id: 'l2', nameAr: 'صيدلية الشفاء', specialtyAr: 'صيدلية', verificationStatus: 'VERIFIED' })] } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الدليل/ }));
    await screen.findByRole('heading', { name: 'الدليل (2)' });

    fireEvent.change(screen.getByLabelText('بحث في الدليل'), { target: { value: 'صيدلية' } });
    expect(screen.getByText('ظاهر 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الدليل (2)' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('بحث في الدليل'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('فلتر الحالة'), { target: { value: 'UNVERIFIED' } });
    expect(screen.getByText('ظاهر 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'توثيق 1' })).toBeInTheDocument();
  });
});
