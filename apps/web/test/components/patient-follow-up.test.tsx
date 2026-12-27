import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientFollowUp from '../../app/_components/PatientFollowUp';
import { mockFetch } from '../helpers/fetch';

// «تذكير المتابعة» على صفحة المريض: اليوم اللي العيادة حددته، وإلغاء بكلمة واحدة. القفل بيخفي البلوك بدل ما يقول
// للمريض إن فيه حاجة اتكسرت، والقراءة والإلغاء بيبعتوا رقم الحجز ورمز الإدارة مع كل طلب.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const reminder = {
  dueOn: '2027-01-03',
  intervalDays: 14,
  noteAr: 'تعالى نطمن على الضغط',
  clinicName: 'عيادة النور',
  serviceName: 'كشف باطنة',
};

describe('the patient follow-up reminder', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws nothing, and logs nothing, when the clinic has the feature closed', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(() => ({ status: 404, body: { code: 'VISIT_FOLLOW_UP_CLOSED_FOR_CLINIC' } }));
    const { container } = render(<PatientFollowUp reference="REF1" token="t" />);
    await waitFor(() => expect(container.querySelector('.patient-follow-up')).toBeNull());
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('hides but writes a fault to the log when the answer is broken', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(() => ({ status: 500, body: { statusCode: 500, message: 'Internal server error' } }));
    const { container } = render(<PatientFollowUp reference="REF1" token="t" />);
    await waitFor(() => expect(log).toHaveBeenCalled());
    expect(container.querySelector('.patient-follow-up')).toBeNull();
    log.mockRestore();
  });

  it('draws nothing when the visit has no reminder', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => null, headers: new Headers() }) as unknown as Response),
    );
    const { container } = render(<PatientFollowUp reference="REF1" token="t" />);
    await waitFor(() => expect(container.querySelector('.patient-follow-up')).toBeNull());
  });

  it('shows the day, the clinic and the doctor note', async () => {
    mockFetch(() => ({ body: reminder }));
    render(<PatientFollowUp reference="REF1" token="t" />);
    expect(await screen.findByRole('heading', { name: 'تذكير المتابعة' })).toBeInTheDocument();
    expect(screen.getByText(/عيادة النور/)).toBeInTheDocument();
    expect(screen.getByText(/تعالى نطمن على الضغط/)).toBeInTheDocument();
  });

  it('sends the cancel with the booking pair the page already holds', async () => {
    const { calls } = mockFetch((url, init) => {
      if (init?.method === 'PUT' && url.endsWith('/cancel')) return { body: { cancelled: true } };
      if (url.includes('/public/patient-follow-up')) return { body: reminder };
      return { body: reminder };
    });
    render(<PatientFollowUp reference="REF1" token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء التذكير' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/cancel'))).toBe(true));
    const post = calls.find((c) => c.url.endsWith('/cancel'));
    expect(JSON.parse(String(post?.init?.body))).toEqual({ publicReference: 'REF1', manageToken: 't' });
  });
});
