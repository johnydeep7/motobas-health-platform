import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ClinicView from '../../app/_components/ClinicView';
import PlaceView from '../../app/_components/PlaceView';
import type { ClinicPageData } from '../../app/_lib/facility-data';
import type { PlaceBooking, SeoPlace } from '../../app/_lib/seo';

// The page counts a view when it opens; the counter must never be the reason a render test fails.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({}) })),
  );
});

const lab: ClinicPageData = {
  id: 'br-lab',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع المحكمة',
  phone: '01000000000',
  latitude: null,
  longitude: null,
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: {
    id: 'org-lab',
    name: 'معمل المرشدي',
    type: 'LABORATORY',
    description: null,
    logoUrl: null,
    verifiedAt: '2026-12-01T00:00:00.000Z',
  },
  hours: [],
  doctors: [],
  directions: null,
  photoUrls: [],
  services: [
    {
      id: 'svc-slot',
      bookingMode: 'DIRECT',
      bookingState: 'BOOKABLE',
      durationMinutes: 20,
      price: 100,
      currency: 'EGP',
      nextSlotAt: '2026-12-10T08:00:00.000Z',
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'تحليل دم شامل', category: 'LAB_TEST', description: null },
      doctor: null,
    },
    {
      id: 'svc-noslot',
      bookingMode: 'DIRECT',
      bookingState: 'NO_SLOTS',
      durationMinutes: 20,
      price: 120,
      currency: 'EGP',
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'وظائف كبد', category: 'LAB_TEST', description: null },
      doctor: null,
    },
    {
      id: 'svc-request',
      bookingMode: 'REQUEST',
      bookingState: 'REQUEST',
      durationMinutes: 20,
      price: null,
      currency: 'EGP',
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'سحب عينة من البيت', category: 'LAB_TEST', description: null },
      doctor: null,
    },
    {
      id: 'svc-contact',
      bookingMode: 'CONTACT_ONLY',
      bookingState: 'CONTACT_ONLY',
      durationMinutes: null,
      price: null,
      currency: 'EGP',
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'استشارة نتائج', category: 'OTHER', description: null },
      doctor: null,
    },
  ],
};
const pageUrl = 'https://motobas.test/clinic/br-lab';

const listing: SeoPlace = {
  id: 'l-lab',
  kind: 'LAB',
  nameAr: 'معمل المرشدي',
  specialtyAr: 'تحاليل',
  villageNameAr: 'مطوبس',
  addressText: 'شارع المحكمة',
  phone: '01000000000',
  verification: 'VERIFIED',
  hours: null,
};

describe('a facility page books only what the API would accept', () => {
  it('links a direct service that has an open slot', () => {
    const { container } = render(<ClinicView clinic={lab} pageUrl={pageUrl} />);
    expect(container.querySelector('a[href="/book?service=svc-slot&mode=DIRECT"]')).not.toBeNull();
  });

  it('sends a direct service with no published time to a request instead of the phone', () => {
    const { container } = render(<ClinicView clinic={lab} pageUrl={pageUrl} />);
    expect(container.querySelector('a[href="/book?service=svc-noslot&mode=REQUEST"]')).not.toBeNull();
    expect(
      screen.getByText('مفيش مواعيد منشورة للحجز المباشر دلوقتي. ابعت طلب حجز واختار اليوم، والمكان هيأكدلك الميعاد.'),
    ).toBeInTheDocument();
  });

  it('lets a request-based service take a request without any hours', () => {
    const { container } = render(<ClinicView clinic={lab} pageUrl={pageUrl} />);
    expect(container.querySelector('a[href="/book?service=svc-request&mode=REQUEST"]')).not.toBeNull();
  });

  it('never opens a booking form for a contact-only service', () => {
    const { container } = render(<ClinicView clinic={lab} pageUrl={pageUrl} />);
    expect(container.querySelector('a[href^="/book?service=svc-contact"]')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'اتصل بالمكان' })[0]).toHaveAttribute('href', 'tel:01000000000');
  });
});

describe('a directory place books only what the API would accept', () => {
  const booking = (services: PlaceBooking['services']): PlaceBooking => ({
    linked: true,
    organization: { id: 'org-lab', name: 'معمل المرشدي', verification: 'VERIFIED' },
    branches: [{ id: 'br-lab', name: 'الفرع الرئيسي' }],
    services,
  });

  it('shows a slot chip for a service that has one', () => {
    render(
      <PlaceView
        listing={listing}
        booking={booking([
          {
            id: 'svc-slot',
            name: 'تحليل دم شامل',
            doctor: null,
            bookingMode: 'DIRECT',
            bookingState: 'BOOKABLE',
            price: 100,
            currency: 'EGP',
            durationMinutes: 20,
            slots: [{ id: 'sl1', startsAt: '2026-12-10T08:00:00.000Z', remaining: 1 }],
          },
        ])}
        pageUrl={pageUrl}
      />,
    );
    expect(screen.getByRole('link', { name: /ديسمبر/ })).toHaveAttribute('href', '/book?service=svc-slot&mode=DIRECT');
  });

  it('offers no booking link for a contact-only service', () => {
    const { container } = render(
      <PlaceView
        listing={listing}
        booking={booking([
          {
            id: 'svc-contact',
            name: 'استشارة نتائج',
            doctor: null,
            bookingMode: 'CONTACT_ONLY',
            bookingState: 'CONTACT_ONLY',
            price: null,
            currency: 'EGP',
            durationMinutes: null,
            slots: [],
          },
        ])}
        pageUrl={pageUrl}
      />,
    );
    expect(container.querySelector('a[href^="/book"]')).toBeNull();
    expect(screen.getByText('تُقدَّم هذه الخدمة بالتواصل مع المكان، ولا يوجد حجز إلكتروني.')).toBeInTheDocument();
  });

  it('offers a request for a direct service with no slot, and says what it is', () => {
    const { container } = render(
      <PlaceView
        listing={listing}
        booking={booking([
          {
            id: 'svc-noslot',
            name: 'وظائف كبد',
            doctor: null,
            bookingMode: 'DIRECT',
            bookingState: 'NO_SLOTS',
            price: 120,
            currency: 'EGP',
            durationMinutes: 20,
            slots: [],
          },
        ])}
        pageUrl={pageUrl}
      />,
    );
    expect(container.querySelector('a[href="/book?service=svc-noslot&mode=REQUEST"]')).not.toBeNull();
    expect(
      screen.getByText('مفيش مواعيد منشورة للحجز المباشر دلوقتي. ابعت طلب حجز واختار اليوم، والمكان هيأكدلك الميعاد.'),
    ).toBeInTheDocument();
  });
});
