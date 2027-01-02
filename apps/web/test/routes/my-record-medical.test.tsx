import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MyRecordPage from '../../app/my-record/page';
import { mockFetch } from '../helpers/fetch';

// «ملفك الطبي» on the patient's own page: the section is its own switch, it never asks for anything required, and it
// only draws the questions the owner wrote in the panel.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const me = {
  fullName: 'منى حسن',
  phone: '+201004419520',
  verified: true,
  verifiedAt: '2026-12-19T10:00:00.000Z',
  verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
  createdAt: '2026-12-18T10:00:00.000Z',
};

const record = {
  verified: true,
  verifiedAt: '2026-12-19T10:00:00.000Z',
  verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
  count: 0,
  clinics: 0,
  firstVisitAt: null,
  lastVisitAt: null,
  visits: [],
};

const medical = {
  enabled: true,
  verified: true,
  fields: [
    { key: 'blood_type', labelAr: 'فصيلة الدم', fieldType: 'SELECT', options: ['A+', 'O+'], helpAr: null },
    { key: 'allergies', labelAr: 'الحساسية', fieldType: 'LONG_TEXT', options: [], helpAr: null },
  ],
  values: { blood_type: 'O+' },
  filled: 1,
  updatedAt: '2026-12-28T10:00:00.000Z',
};

function api(routes: Record<string, { status?: number; body?: unknown }>) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    for (const [key, reply] of Object.entries(routes)) if (path === key) return reply;
    return { body: {} };
  });
}

const signedIn = (extra: Record<string, { status?: number; body?: unknown }> = {}) => ({
  '/patient/status': { body: { enabled: true, emailEnabled: false } },
  '/patient/me': { body: me },
  '/patient/record': { body: record },
  '/patient/devices': { body: { count: 0, devices: [] } },
  '/patient/identities': { body: { count: 0, identities: [] } },
  '/patient/medical-record': { body: medical },
  ...extra,
});

describe('«ملفك الطبي» على صفحة المريض', () => {
  it('draws the questions the owner wrote, with the answers already stored', async () => {
    api(signedIn());
    render(<MyRecordPage />);
    expect(await screen.findByRole('heading', { name: 'ملفك الطبي' })).toBeInTheDocument();
    expect(screen.getByLabelText('فصيلة الدم')).toHaveValue('O+');
    expect(screen.getByLabelText('الحساسية')).toHaveValue('');
  });

  it('saves the file and follows the answer the server stored', async () => {
    const { calls } = mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
      if (path === '/patient/medical-record' && init?.method === 'PUT') {
        return { body: { ...medical, values: { blood_type: 'O+', allergies: 'بنسلين' }, filled: 2 } };
      }
      if (path === '/patient/medical-record') return { body: medical };
      if (path === '/patient/me') return { body: me };
      if (path === '/patient/record') return { body: record };
      if (path === '/patient/status') return { body: { enabled: true } };
      return { body: { count: 0 } };
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('الحساسية'), { target: { value: 'بنسلين' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الملف الطبي' }));
    await waitFor(() => expect(screen.getByText(/اتحفظ الملف/)).toBeInTheDocument());
    const sent = calls.find((c) => c.url.endsWith('/patient/medical-record') && c.init?.method === 'PUT');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ values: { blood_type: 'O+', allergies: 'بنسلين' } });
    // The stored answer the server sent back is what the form shows afterwards.
    expect(screen.getByLabelText('الحساسية')).toHaveValue('بنسلين');
  });

  it('draws nothing at all when the file is closed, so the page is exactly what it was', async () => {
    api(signedIn({ '/patient/medical-record': { status: 404, body: { code: 'MEDICAL_RECORD_OFF' } } }));
    render(<MyRecordPage />);
    expect(await screen.findByRole('heading', { name: 'ملفك عند ميعاد' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ملفك الطبي' })).toBeNull();
  });
});
