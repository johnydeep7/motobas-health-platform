import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BranchServices } from '../../app/admin/manage/tabs/OrgsTab';
import { mockFetch } from '../helpers/fetch';

const branch = {
  id: 'b1', name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', isActive: true, phone: null, directions: null,
  village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
  services: [{
    id: 's1', isActive: true, bookingMode: 'REQUEST', price: 100, currency: 'EGP', durationMinutes: 20, capacity: 1,
    bufferMinutes: 0, homeCollectionAvailable: false, acceptsOnlinePayment: false, preparationInstructions: null,
    medicalService: { id: 'm1', nameAr: 'كشف أسنان' }, doctor: null, _count: { bookings: 0 },
  }],
};

describe('the owner changes how a service is booked', () => {
  it('says the current mode on the row, in Arabic', () => {
    mockFetch(() => ({ body: {} }));
    const { container } = render(<BranchServices branch={branch} medSvcs={[]} doctors={[]} reload={() => {}} setMsg={() => {}} />);
    expect(container.textContent).toContain('طلب حجز يأكده الاستقبال');
  });

  it('offers the mode in the same edit button that changes the doctor and the price, and sends only what changed', async () => {
    const api = mockFetch(() => ({ body: {} }));
    render(<BranchServices branch={branch} medSvcs={[]} doctors={[]} reload={() => {}} setMsg={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    // Two selects carry that label: the edit form in the row, and the add-service form below it.
    const mode = (await screen.findAllByLabelText('طريقة الحجز'))[0];
    fireEvent.change(mode, { target: { value: 'DIRECT' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const sent = api.calls.find((c) => c.init?.method === 'PATCH');
    expect(sent?.url).toContain('/platform-admin/manage/branches/b1/services/s1');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ bookingMode: 'DIRECT' });
  });
});
