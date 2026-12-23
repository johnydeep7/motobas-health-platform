import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReviewsTab } from '../../app/admin/manage/tabs/ReviewsTab';
import { mockFetch } from '../helpers/fetch';

const review = (over: Record<string, unknown> = {}) => ({
  id: 'rv1',
  rating: 2,
  comment: 'كلام خارج الموضوع خالص',
  patientLabel: 'أحمد م.',
  createdAt: '2026-12-14T10:00:00Z',
  replyText: null,
  repliedAt: null,
  hiddenAt: null,
  hiddenReason: null,
  doctor: { id: 'd1', fullName: 'سارة أحمد' },
  booking: {
    publicReference: 'MTB-AAA111',
    branchService: {
      medicalService: { nameAr: 'كشف باطنة' },
      branch: { name: 'الفرع الرئيسي', organization: { id: 'o1', name: 'عيادة النور' } },
    },
  },
  ...over,
});

describe('review moderation in the control panel', () => {
  it('lists a review with its doctor, clinic and words, and hides it with a reason', async () => {
    const api = mockFetch((url, init) => {
      if (url.includes('/manage/reviews?status=') && (init?.method ?? 'GET') === 'GET') return { body: [review()] };
      if (url.includes('/manage/reviews/rv1/hide') && init?.method === 'POST') return { body: { hidden: true } };
      return { body: [] };
    });
    render(<ReviewsTab setMsg={() => undefined} />);

    expect(await screen.findByText(/كلام خارج الموضوع خالص/)).toBeInTheDocument();
    expect(screen.getByText(/د\. سارة أحمد/)).toBeInTheDocument();
    expect(screen.getByText(/عيادة النور - الفرع الرئيسي/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء التقييم' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'كلام خارج الموضوع' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/reviews/rv1/hide') && c.init?.method === 'POST')).toBe(true));
    const hide = api.calls.find((c) => c.url.includes('/reviews/rv1/hide'));
    expect(JSON.parse(String(hide?.init?.body))).toEqual({ reason: 'كلام خارج الموضوع' });
  });

  it('shows a hidden review marked, with the reason and a way back', async () => {
    mockFetch((url) => {
      if (url.includes('/manage/reviews?status='))
        return { body: [review({ hiddenAt: '2026-12-14T11:00:00Z', hiddenReason: 'كلام خارج الموضوع' })] };
      return { body: {} };
    });
    render(<ReviewsTab setMsg={() => undefined} />);

    expect(await screen.findByText(/مخفي/)).toBeInTheDocument();
    expect(screen.getByText(/مخفي بسبب:/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرجاع التقييم' })).toBeInTheDocument();
  });
});
