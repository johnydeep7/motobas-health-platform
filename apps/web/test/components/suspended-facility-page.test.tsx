import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ClinicView from '../../app/_components/ClinicView';
import type { ClinicPageData } from '../../app/_lib/facility-data';

// «الإيقاف مش إخفاء»: صفحة المنشأة الموقوفة بتفضل شغالة، واللي بيختفي هو زرار الحجز. تست الـAPI بيثبت إن السيرفر
// بيرفض الحجز؛ ده بيثبت إن الشاشة بطلت تعرضه أصلاً، وبدّله «تواصل مع المكان» وسطر بيقول ليه.

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({}) })),
  );
});

const clinic = (over: Partial<ClinicPageData> = {}): ClinicPageData => ({
  id: 'br-1',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع المحكمة',
  phone: '01000000000',
  whatsapp: '201000000000',
  latitude: null,
  longitude: null,
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: {
    id: 'org-1',
    name: 'عيادة النور',
    type: 'CLINIC',
    description: null,
    logoUrl: null,
    verifiedAt: '2026-12-01T00:00:00.000Z',
  },
  hours: [],
  doctors: [],
  directions: null,
  photoUrls: [],
  acceptsBookings: true,
  services: [
    {
      id: 'svc-1',
      bookingMode: 'REQUEST',
      bookingState: 'REQUEST',
      durationMinutes: 20,
      price: 100,
      currency: 'EGP',
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'كشف باطنة', category: 'CONSULTATION', description: null },
      doctor: null,
    },
  ],
  ...over,
});

describe('a facility the platform suspended', () => {
  it('keeps its page, and the booking button becomes «تواصل مع المكان»', () => {
    render(
      <ClinicView
        clinic={clinic({
          acceptsBookings: false,
          services: [
            {
              id: 'svc-1',
              bookingMode: 'REQUEST',
              bookingState: 'PAUSED',
              durationMinutes: 20,
              price: 100,
              currency: 'EGP',
              nextSlotAt: null,
              onlinePaymentAvailable: false,
              medicalService: { nameAr: 'كشف باطنة', category: 'CONSULTATION', description: null },
              doctor: null,
            },
          ],
        })}
        pageUrl="https://motobas.test/provider?id=br-1"
      />,
    );

    expect(screen.queryByRole('link', { name: 'احجز' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'تواصل مع المكان' }).length).toBeGreaterThan(0);
    // The line appears twice on purpose: under the title, and as the note beside the service. Both are the same fact.
    expect(screen.getAllByText(/المكان مش بيستقبل حجز إلكتروني حاليًا/).length).toBeGreaterThan(0);
    // Its service is still described: a suspended place is still a place.
    expect(screen.getByRole('heading', { name: /كشف باطنة/ })).toBeInTheDocument();
  });

  it('a running facility still offers «احجز»', () => {
    render(<ClinicView clinic={clinic()} pageUrl="https://motobas.test/provider?id=br-1" />);
    expect(screen.getByRole('link', { name: 'احجز' })).toBeInTheDocument();
    expect(screen.queryByText(/المكان مش بيستقبل حجز إلكتروني حاليًا/)).not.toBeInTheDocument();
  });
});
