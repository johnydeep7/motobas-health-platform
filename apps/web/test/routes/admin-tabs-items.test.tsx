import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { mockFetch } from '../helpers/fetch';

/**
 * «بنود الفروع والأسعار»: the catalogue of any branch, from the panel.
 *
 * The section exists because the panel could reach a branch's items only from inside «صفحات المنشآت», and could not
 * order them at all. These tests are about what the admin can do to a row: add it, hide it, delete it, and put it in
 * the order the page should read it, which is the one thing the API had no endpoint for.
 */
const lab = {
  id: 'o1',
  name: 'معمل النور',
  type: 'LABORATORY',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  _count: { memberships: 1 },
  branches: [
    {
      id: 'b1',
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      isActive: true,
      phone: null,
      directions: null,
      village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
      services: [],
    },
  ],
};

const item = (over: Record<string, unknown> = {}) => ({
  id: 'i1',
  nameAr: 'صورة دم كاملة',
  description: null,
  categoryAr: null,
  price: 120,
  currency: 'EGP',
  isAvailable: true,
  isVisible: true,
  position: 0,
  sampleType: 'BLOOD',
  turnaroundHours: 3,
  ...over,
});

/** One bookable service of the branch: a clinic's real rows, which live in another table than the catalogue. */
const service = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  nameAr: 'كشف باطنة',
  category: 'CONSULTATION',
  description: null,
  isActive: true,
  bookingMode: 'DIRECT',
  durationMinutes: 20,
  price: 100,
  currency: 'EGP',
  priceVerified: true,
  doctorName: null,
  sharedBranches: 1,
  ...over,
});

const panel = (extra: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) =>
  mockFetch((url, init) => {
    if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
    if (url.includes('/manage/organizations')) return { body: [lab] };
    if (url.includes('/branches/b1/page'))
      return {
        body: {
          items: [item(), item({ id: 'i2', nameAr: 'سكر صايم', position: 1 })],
          services: [service(), service({ id: 's2', nameAr: 'كشف أطفال', sharedBranches: 12 })],
        },
      };
    const answer = extra(url, init);
    if (answer) return answer;
    if (url.includes('/manage/')) return { body: [] };
    return undefined;
  });

const openTab = async () => {
  fireEvent.click(await screen.findByRole('link', { name: 'بنود الفروع والأسعار' }));
  fireEvent.change(await screen.findByLabelText('الفرع'), { target: { value: 'b1' } });
  expect(await screen.findByText('صورة دم كاملة')).toBeInTheDocument();
};

describe('the catalogue section', () => {
  it('lists the branch items with their price, sample and visibility', async () => {
    panel();
    render(<ManagePage />);
    await openTab();

    expect(screen.getByText('بنود الكتالوج (2)')).toBeInTheDocument();
    // The price is written the way every price on the site is: Arabic-Indic digits and the currency in words.
    expect(screen.getAllByText(/١٢٠/).length).toBeGreaterThan(0);
    // A laboratory's row carries the two facts a test needs, in the same words the patient's page uses.
    expect(screen.getAllByText(/دم/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ظاهر/)).toHaveLength(2);
  });

  it('moves a row up by sending the whole list, in its new order, to the reorder endpoint', async () => {
    const api = panel((url) => (url.includes('/items/reorder') ? { body: { reordered: 2 } } : undefined));
    render(<ManagePage />);
    await openTab();

    // The second row moves up: the whole catalogue goes back, first to last, so the API can refuse a stale screen.
    fireEvent.click(screen.getByRole('button', { name: 'طلّع سكر صايم فوق' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/items/reorder'))).toBe(true));
    const call = api.calls.find((c) => c.url.includes('/branches/b1/items/reorder'))!;
    expect(call.init?.method).toBe('POST');
    expect(String(call.init?.body)).toBe(JSON.stringify({ ids: ['i2', 'i1'] }));
    // The first row has nowhere to go up to, and the last nowhere to go down to.
    expect(screen.getByRole('button', { name: 'طلّع صورة دم كاملة فوق' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'نزّل سكر صايم تحت' })).toBeDisabled();
  });

  it('drops a dragged row in the place it was dropped on', async () => {
    const api = panel((url) => (url.includes('/items/reorder') ? { body: { reordered: 2 } } : undefined));
    render(<ManagePage />);
    await openTab();

    const rows = document.querySelectorAll('[data-item]');
    fireEvent.dragStart(rows[0]);
    fireEvent.dragOver(rows[1]);
    fireEvent.drop(rows[1]);

    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/items/reorder'))).toBe(true));
    const call = api.calls.find((c) => c.url.includes('/branches/b1/items/reorder'))!;
    expect(String(call.init?.body)).toBe(JSON.stringify({ ids: ['i2', 'i1'] }));
  });

  it('lists the bookable services in the same tab, edits them where they live, and never deletes them from here', async () => {
    const api = panel((url, init) =>
      url.includes('/branches/b1/services/s2') && init?.method === 'PATCH' ? { body: { id: 's2' } } : undefined,
    );
    render(<ManagePage />);
    await openTab();

    // A clinic's services are in the tab now, so it no longer says «٠ بند» over a page the patient can book from.
    expect(screen.getByText('الخدمات القابلة للحجز (2)')).toBeInTheDocument();
    expect(screen.getByText('كشف أطفال')).toBeInTheDocument();
    expect(screen.getAllByText('خدمة قابلة للحجز')).toHaveLength(2);

    const serviceRows = document.querySelectorAll('[data-service]');
    expect(serviceRows).toHaveLength(2);
    // A service is not deleted from here: its row has no delete button, because its bookings and slots belong to it.
    expect(within(serviceRows[0] as HTMLElement).queryByRole('button', { name: 'حذف' })).toBeNull();
    // And the name is one catalogue row, so the panel says how many branches a rename reaches before he saves.
    expect(screen.getByText(/الاسم مستخدم في ١٢ فرع|الاسم مستخدم في 12 فرع/)).toBeInTheDocument();

    const row = serviceRows[1] as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }));
    // The name is one catalogue row shared by every branch that offers the service, so it is shown, not edited here.
    expect(within(row).queryByLabelText('الاسم')).toBeNull();
    expect(within(row).getByRole('link', { name: 'عدّل الاسم في «الخدمات»' })).toBeInTheDocument();
    fireEvent.change(within(row).getByLabelText('السعر'), { target: { value: '150' } });
    fireEvent.click(within(row).getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/services/s2'))).toBe(true));
    const saved = api.calls.find((c) => c.url.includes('/branches/b1/services/s2'))!;
    expect(saved.init?.method).toBe('PATCH');
    // The write goes to the branch's own row: the price as a number, and nothing about the shared name.
    expect(String(saved.init?.body)).toBe(JSON.stringify({ price: 150 }));
  });

  it('clears a service price when he empties the box, so a price can be removed and not only set', async () => {
    const api = panel((url, init) =>
      url.includes('/branches/b1/services/s2') && init?.method === 'PATCH' ? { body: { id: 's2' } } : undefined,
    );
    render(<ManagePage />);
    await openTab();

    const row = document.querySelectorAll('[data-service]')[1] as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }));
    fireEvent.change(within(row).getByLabelText('السعر'), { target: { value: '' } });
    fireEvent.click(within(row).getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/services/s2'))).toBe(true));
    const saved = api.calls.find((c) => c.url.includes('/branches/b1/services/s2'))!;
    expect(saved.init?.method).toBe('PATCH');
    // null, not 0 and not an empty string: the API reads it as «امسح السعر» and clears the confirmation with it.
    expect(String(saved.init?.body)).toBe(JSON.stringify({ price: null }));
  });

  it('hides an item, adds one, and deletes one with the reason the API records', async () => {
    const api = panel((url, init) => {
      if (url.includes('/branches/b1/items') && (init?.method ?? 'GET') === 'POST') return { body: { id: 'i3' } };
      if (url.includes('/branches/b1/items/i1') && init?.method === 'PATCH') return { body: { id: 'i1', updated: true } };
      if (url.includes('/branches/b1/items/i2') && init?.method === 'DELETE') return { body: { id: 'i2', deleted: true } };
      return undefined;
    });
    render(<ManagePage />);
    await openTab();

    fireEvent.click(screen.getAllByRole('button', { name: 'إخفاء' })[0]);
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/items/i1'))).toBe(true));
    expect(String(api.calls.find((c) => c.url.includes('/branches/b1/items/i1'))!.init?.body)).toContain('"isVisible":false');

    fireEvent.change(screen.getByLabelText('اسم البند'), { target: { value: 'وظائف كبد' } });
    fireEvent.change(screen.getByLabelText('السعر'), { target: { value: '75' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/branches/b1/items') && c.init?.method === 'POST')).toBe(true));
    const created = api.calls.find((c) => c.url.endsWith('/branches/b1/items') && c.init?.method === 'POST')!;
    expect(String(created.init?.body)).toContain('"nameAr":"وظائف كبد"');
    expect(String(created.init?.body)).toContain('"price":75');

    // Deleting asks for the reason and for the name, the same as every other delete in the panel.
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[1]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'التحليل اتوقف' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'سكر صايم' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/branches/b1/items/i2') && c.init?.method === 'DELETE')).toBe(true));
    const removed = api.calls.find((c) => c.url.includes('/branches/b1/items/i2') && c.init?.method === 'DELETE')!;
    expect(String(removed.init?.body)).toContain('التحليل اتوقف');
  });
});
