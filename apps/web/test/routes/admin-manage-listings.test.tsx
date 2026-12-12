import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));

    expect(await screen.findByRole('heading', { name: 'الأماكن (1)' })).toBeInTheDocument();
    expect(screen.getByText('الإجمالي 1 · ظاهر على الموقع 1 · مخفي 0 · غير متأكد 1')).toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل الأماكن (502)');
    expect(screen.queryByRole('heading', { name: 'الأماكن (0)' })).not.toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));
    await screen.findByRole('heading', { name: 'الأماكن (2)' });

    fireEvent.change(screen.getByLabelText('بحث في الأماكن'), { target: { value: 'صيدلية' } });
    expect(screen.getByText('ظاهر 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الأماكن (2)' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('بحث في الأماكن'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('فلتر الحالة'), { target: { value: 'UNVERIFIED' } });
    expect(screen.getByText('ظاهر 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'توثيق 1' })).toBeInTheDocument();
  });

  it('hides a place from the public pages and shows it again, one click each way', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/directory-listings/l1/visibility')) return { body: { id: 'l1', verificationStatus: 'SUSPENDED' } };
      if (url.includes('/directory-listings/l2/visibility')) return { body: { id: 'l2', verificationStatus: 'VERIFIED' } };
      if (url.includes('/manage/directory-listings') && (init?.method ?? 'GET') === 'GET') return { body: { items: [
        listing({ verificationStatus: 'VERIFIED' }),
        listing({ id: 'l2', nameAr: 'صيدلية الشفاء', specialtyAr: 'صيدلية', verificationStatus: 'SUSPENDED' }),
      ] } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));
    await screen.findByRole('heading', { name: 'الأماكن (2)' });

    expect(screen.getByText('الإجمالي 2 · ظاهر على الموقع 1 · مخفي 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء من الموقع' }));
    expect(await screen.findByText('اتخفى عيادة النور من الموقع، وصفحته بقت مش متاحة.')).toBeInTheDocument();
    const hide = fetchMock.calls.find((c) => c.url.endsWith('/directory-listings/l1/visibility'))!;
    expect(hide.init?.method).toBe('POST');
    expect(JSON.parse(String(hide.init?.body))).toEqual({ active: false });

    fireEvent.click(screen.getByRole('button', { name: 'إظهار على الموقع' }));
    expect(await screen.findByText('ظهر صيدلية الشفاء على الموقع.')).toBeInTheDocument();
    const show = fetchMock.calls.find((c) => c.url.endsWith('/directory-listings/l2/visibility'))!;
    expect(JSON.parse(String(show.init?.body))).toEqual({ active: true });
  });

  it('edits a place from the button next to its name, sending only what changed', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (init?.method === 'PATCH' && url.endsWith('/manage/directory-listings/l1')) return { body: { id: 'l1' } };
      if (url.includes('/manage/directory-listings') && (init?.method ?? 'GET') === 'GET') return { body: { items: [listing({ verificationStatus: 'VERIFIED' })] } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));
    await screen.findByRole('heading', { name: 'الأماكن (1)' });

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    // The add-place form above carries the same labels, so edit inside the row's own form.
    const editForm = screen.getByLabelText('سبب التعديل').closest('span') as HTMLElement;
    fireEvent.change(within(editForm).getByLabelText('التليفون'), { target: { value: '01001112223' } });
    fireEvent.change(within(editForm).getByLabelText('سبب التعديل'), { target: { value: 'رقم جديد من المصدر' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('اتحفظ التعديل.')).toBeInTheDocument();
    const patch = fetchMock.calls.find((c) => c.init?.method === 'PATCH' && c.url.endsWith('/manage/directory-listings/l1'))!;
    expect(JSON.parse(String(patch.init?.body))).toEqual({ phone: '01001112223', reason: 'رقم جديد من المصدر' });
  });

  it('never bulk-verifies a hidden place back into the public pages', async () => {
    mockFetch((url, init) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/manage/directory-listings') && (init?.method ?? 'GET') === 'GET') return { body: { items: [
        listing({ verificationStatus: 'UNVERIFIED' }),
        listing({ id: 'l2', nameAr: 'صيدلية الشفاء', specialtyAr: 'صيدلية', verificationStatus: 'SUSPENDED' }),
      ] } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: /الأماكن/ }));
    await screen.findByRole('heading', { name: 'الأماكن (2)' });

    expect(screen.getByRole('button', { name: 'توثيق 1' })).toBeInTheDocument();
  });
});
