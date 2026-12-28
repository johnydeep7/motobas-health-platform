import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WHATSAPP_TEMPLATE_DEFAULTS, renderWhatsappMessage, whatsappLink } from '@motobas/contracts';
import BookingPrint from '../../app/_components/BookingPrint';
import PlaceView from '../../app/_components/PlaceView';
import ClinicView from '../../app/_components/ClinicView';
import type { ClinicPageData } from '../../app/_lib/facility-data';
import type { SeoPlace } from '../../app/_lib/seo';
import { mergeSiteTexts } from '../../app/_lib/texts';

// «واتساب مباشر»: every link the patient sees opens a chat with the message already written, built from the place's own
// record — and a place with no number WhatsApp can open shows no button at all.

const pageUrl = 'https://motobas.test/directory/place/l1';
const place: SeoPlace = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'الروس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  verification: 'VERIFIED',
  hours: null,
  latitude: 31.3,
  longitude: 30.6,
};

const templates = {
  ...WHATSAPP_TEMPLATE_DEFAULTS,
  clinicIntro: ['السلام عليكم، عايز أحجز في {clinic}', '{specialty}', '{village}', '{link}'].join('\n'),
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the WhatsApp link on a place page', () => {
  it('opens the place chat with the name, the section, the village and the page link already written', () => {
    render(<PlaceView listing={place} booking={null} pageUrl={pageUrl} texts={mergeSiteTexts({})} whatsapp={templates} />);

    const link = screen.getByRole('link', { name: 'واتساب' });
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/201004419520?text=')).toBe(true);
    const text = decodeURIComponent(href.split('?text=')[1]);
    expect(text).toContain('عيادة النور');
    expect(text).toContain('باطنة');
    expect(text).toContain('الروس');
    expect(text).toContain(pageUrl);
    expect(text).not.toContain('{clinic}');
  });

  it('falls back to the plain chat when the panel wrote nothing', () => {
    render(
      <PlaceView
        listing={place}
        booking={null}
        pageUrl={pageUrl}
        texts={mergeSiteTexts({})}
        whatsapp={{ ...templates, clinicIntro: '' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', 'https://wa.me/201004419520');
  });
});

describe('the WhatsApp link on a clinic page', () => {
  const clinic = {
    id: 'b1',
    name: 'الفرع الرئيسي',
    addressLine: 'شارع الجمهورية',
    phone: '0472721221',
    whatsapp: '201001234567',
    latitude: null,
    longitude: null,
    directions: null,
    photoUrls: [],
    village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
    organization: {
      id: 'o1',
      name: 'عيادة النور',
      type: 'CLINIC',
      description: null,
      logoUrl: null,
      verifiedAt: '2026-01-01T00:00:00.000Z',
    },
    hours: [],
    doctors: [],
    services: [],
  } as unknown as ClinicPageData;

  it('opens the clinic number, not the landline, with the clinic named in the message', () => {
    render(<ClinicView clinic={clinic} pageUrl="https://motobas.test/clinic/b1" whatsapp={templates} />);
    const link = screen.getByRole('link', { name: 'واتساب' });
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/201001234567?text=')).toBe(true);
    expect(decodeURIComponent(href.split('?text=')[1])).toContain('عيادة النور');
  });

  it('draws no button when the branch has no number WhatsApp can open', () => {
    render(<ClinicView clinic={{ ...clinic, whatsapp: null }} pageUrl="https://motobas.test/clinic/b1" whatsapp={templates} />);
    expect(screen.queryByRole('link', { name: 'واتساب' })).toBeNull();
  });
});

const TOKEN = 'x'.repeat(40);

describe('the printed confirmation', () => {
  it('prints the booking number, the code, the clinic and the appointment', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <BookingPrint
        reference="MTB-9F2A7C4E10"
        token={TOKEN}
        patientName="محمد"
        clinicName="عيادة النور"
        branchName="الفرع الرئيسي"
        when="الثلاثاء ٣٠ ديسمبر، ٥:٣٠ م"
        status="حجز مؤكد"
        serviceName="كشف باطنة"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'نسخة للطباعة' }));
    const sheet = screen.getByRole('dialog', { name: 'تأكيد الحجز للطباعة' });
    expect(sheet.textContent).toContain('MTB-9F2A7C4E10');
    expect(sheet.textContent).toContain(TOKEN);
    expect(sheet.textContent).toContain('عيادة النور');
    expect(sheet.textContent).toContain('الثلاثاء ٣٠ ديسمبر');
    fireEvent.click(screen.getByRole('button', { name: 'اطبع' }));
    expect(print).toHaveBeenCalled();
  });
});

describe('the confirmation message itself', () => {
  it('carries the booking number and the appointment, and no empty labels', () => {
    const text = renderWhatsappMessage(WHATSAPP_TEMPLATE_DEFAULTS.bookingConfirm, {
      clinic: 'عيادة النور',
      reference: 'MTB-1',
      service: '',
      when: 'الثلاثاء ٥:٣٠ م',
    });
    expect(text).toContain('رقم الحجز: MTB-1');
    expect(text).not.toContain('الخدمة');
    expect(whatsappLink('201001234567', text)).toContain('https://wa.me/201001234567?text=');
  });
});
