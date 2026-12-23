import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrgsTab } from '../../app/admin/manage/tabs/OrgsTab';
import { adminPanelFetch } from '../helpers/admin-panel';

const svc = (id: string, mode: string) => ({
  id,
  isActive: true,
  bookingMode: mode,
  price: 100,
  currency: 'EGP',
  durationMinutes: 20,
  capacity: 1,
  bufferMinutes: 0,
  homeCollectionAvailable: false,
  acceptsOnlinePayment: false,
  preparationInstructions: null,
  medicalService: { id: `m-${id}`, nameAr: `خدمة ${id}` },
  doctor: null,
  _count: { bookings: 0 },
});

const org = (id: string, name: string, modes: string[]) => ({
  id,
  name,
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [
    {
      id: `b-${id}`,
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      isActive: true,
      phone: null,
      directions: null,
      village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
      services: modes.map((mode, i) => svc(`${id}-${i}`, mode)),
    },
  ],
  _count: { memberships: 1 },
});

const panel = (orgs: unknown[], overrides?: Parameters<typeof adminPanelFetch>[1]) => adminPanelFetch({ organizations: orgs }, overrides);

const control = async (id: string) => {
  const el = document.querySelector(`[data-booking-acceptance="${id}"]`);
  return el as HTMLElement;
};

describe('the organisation booking switch', () => {
  it('shows a facility whose services all confirm as «يحتاج تأكيد من العيادة»', async () => {
    panel([org('o1', 'عيادة النور', ['REQUEST', 'REQUEST'])]);
    render(<OrgsTab setMsg={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-booking-acceptance="o1"]')).not.toBeNull());
    const box = await control('o1');
    const buttons = [...box.querySelectorAll('button')];
    expect(buttons.find((b) => b.textContent === 'تلقائي')?.getAttribute('aria-pressed')).toBe('false');
    expect(buttons.find((b) => b.textContent === 'يحتاج تأكيد من العيادة')?.getAttribute('aria-pressed')).toBe('true');
    expect(box.textContent).toContain('المريض بيبعت طلب، والاستقبال يأكد الميعاد.');
  });

  it('shows services that disagree as disagreement, not as one of the two states', async () => {
    panel([org('o1', 'عيادة النور', ['DIRECT', 'REQUEST'])]);
    render(<OrgsTab setMsg={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-booking-acceptance="o1"]')).not.toBeNull());
    const box = await control('o1');
    expect([...box.querySelectorAll('button')].every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(box.textContent).toContain('الخدمات مختلفة دلوقتي');
  });

  it('ignores contact-only services, which are not bookings at all', async () => {
    panel([org('o1', 'عيادة النور', ['CONTACT_ONLY', 'REQUEST'])]);
    render(<OrgsTab setMsg={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-booking-acceptance="o1"]')).not.toBeNull());
    const box = await control('o1');
    expect([...box.querySelectorAll('button')].find((b) => b.textContent === 'يحتاج تأكيد من العيادة')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('sends the choice for the whole facility in one call', async () => {
    const api = panel([org('o1', 'عيادة النور', ['REQUEST', 'REQUEST'])], (url, init) =>
      init?.method === 'PATCH' && url.includes('/booking-acceptance') ? { body: { acceptance: 'AUTO', servicesChanged: 2 } } : undefined,
    );
    render(<OrgsTab setMsg={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-booking-acceptance="o1"]')).not.toBeNull());
    fireEvent.click([...(await control('o1')).querySelectorAll('button')].find((b) => b.textContent === 'تلقائي')!);

    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const sent = api.calls.find((c) => c.init?.method === 'PATCH');
    expect(sent?.url).toContain('/platform-admin/manage/organizations/o1/booking-acceptance');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ acceptance: 'AUTO' });
  });
});
