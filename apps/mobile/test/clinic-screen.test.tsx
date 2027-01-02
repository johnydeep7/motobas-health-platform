import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClinicScreen from '../src/screens/ClinicScreen';

/**
 * A laboratory's test card, a clinic's consultation card and a pharmacy's item card on the phone.
 *
 * «تواصل مع العيادة» under a laboratory's test is the same mistake the web page made: the booking mode is the same,
 * the place is not. The words now come from the shared contracts package, and this reads them off a rendered screen,
 * because that is where the person sees them.
 */

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

/** One published place of a given kind, with the one service a patient can act on from here. */
const place = (type: string) => ({
  id: 'b1',
  name: 'فرع اختبار',
  addressLine: 'شارع ١',
  phone: '01000000000',
  directions: null,
  latitude: null,
  longitude: null,
  photoUrls: [],
  village: { nameAr: 'مطوبس', district: { nameAr: 'كفر الشيخ' } },
  organization: { id: 'o1', name: 'منشأة اختبار', type, description: null, logoUrl: null },
  hours: [],
  doctors: [],
  services: [
    {
      id: 's1',
      bookingMode: 'CONTACT_ONLY',
      durationMinutes: null,
      price: null,
      priceVerifiedAt: null,
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'تحليل طبي', category: 'LAB_TEST', description: null },
      doctor: null,
    },
  ],
});

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)));

async function open(type: string) {
  vi.mocked(fetch).mockResolvedValue({ ok: true, status: 200, json: async () => place(type) } as unknown as Response);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<ClinicScreen branchId="b1" onBack={() => {}} onBook={() => {}} />);
  });
  await settle();
  return host.textContent ?? '';
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe('the place word under a service on the phone', () => {
  it('names a laboratory in the card, not the clinic', async () => {
    const shown = await open('LABORATORY');
    expect(shown).toContain('تواصل مع المعمل');
    expect(shown).not.toContain('تواصل مع العيادة');
  });

  it('leaves a clinic saying «العيادة», letter for letter', async () => {
    const shown = await open('CLINIC');
    expect(shown).toContain('تواصل مع العيادة');
  });

  it('names a pharmacy in the card', async () => {
    const shown = await open('PHARMACY');
    expect(shown).toContain('تواصل مع الصيدلية');
  });
});
