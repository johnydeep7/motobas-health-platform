import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ClinicReviewsPanel from '../../app/_components/ClinicReviewsPanel';

type Reply = { ok?: boolean; status?: number; data?: unknown };

/** Records every call and answers from a table keyed on "METHOD path". */
function fakeCall(table: Record<string, Reply>) {
  const calls: Array<{ path: string; method: string }> = [];
  const call = async (path: string, method = 'GET') => {
    calls.push({ path, method });
    const entry = table[`${method} ${path}`] ?? {};
    const status = entry.status ?? 200;
    return { ok: entry.ok ?? status < 400, status, data: entry.data ?? {} };
  };
  return { call, calls };
}

const review = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 'rv1',
  rating: 5,
  comment: 'دكتورة محترمة والانتظار قصير',
  patientLabel: 'أحمد م.',
  createdAt: '2026-12-14T10:00:00Z',
  replyText: null,
  repliedAt: null,
  doctor: { id: 'd1', fullName: 'سارة أحمد' },
  booking: { branchService: { medicalService: { nameAr: 'كشف باطنة' }, branch: { name: 'الفرع الرئيسي' } } },
  ...over,
});

describe('the clinic’s own reviews panel', () => {
  it('shows the average, the count, each doctor’s share and what patients said', async () => {
    const { call } = fakeCall({
      'GET /organizations/o1/reviews': {
        data: {
          count: 3,
          average: 4.3,
          doctors: [
            { id: 'd1', fullName: 'سارة أحمد', count: 2, average: 5 },
            { id: 'd2', fullName: 'كريم فؤاد', count: 1, average: 3 },
          ],
          items: [
            review(),
            review({
              id: 'rv2',
              rating: 3,
              comment: 'الانتظار طويل',
              patientLabel: 'منى ح.',
              replyText: 'هنظبط المواعيد.',
              repliedAt: '2026-12-14T12:00:00Z',
            }),
          ],
        },
      },
    });
    render(<ClinicReviewsPanel call={call} organizationId="o1" />);

    expect(await screen.findByText('تقييمات المرضى')).toBeInTheDocument();
    expect(screen.getByText('٣')).toBeInTheDocument();
    // 4.3 is neither whole nor half, so it stays a figure beside its stars and its scale.
    expect(screen.getByText('٤.٣')).toBeInTheDocument();
    // The per-doctor averages are whole, so they are said in words rather than drawn as a circle.
    expect(screen.getByText(/خمسة من خمس/)).toBeInTheDocument();
    expect(screen.getByText(/ثلاثة من خمس/)).toBeInTheDocument();
    expect(screen.getByText('سارة أحمد')).toBeInTheDocument();
    expect(screen.getByText(/دكتورة محترمة والانتظار قصير/)).toBeInTheDocument();
    expect(screen.getByText(/رد الدكتور:/)).toBeInTheDocument();
    expect(screen.getByText(/هنظبط المواعيد/)).toBeInTheDocument();
    expect(screen.getByText(/لسه الدكتور ما ردّش/)).toBeInTheDocument();
  });

  it('says a five star average in words, so the tile cannot be read as zero', async () => {
    const { call } = fakeCall({
      'GET /organizations/o1/reviews': {
        data: {
          count: 1,
          average: 5,
          doctors: [{ id: 'd1', fullName: 'د. مني حسن سعد', count: 1, average: 5 }],
          items: [review({ doctor: { id: 'd1', fullName: 'د. مني حسن سعد' } })],
        },
      },
    });
    const { container } = render(<ClinicReviewsPanel call={call} organizationId="o1" />);
    expect(await screen.findByText('تقييمات المرضى')).toBeInTheDocument();
    // «٥» is a circle in Arabic-Indic, and a tile that showed it came back from a walkthrough as "the average shows
    // zero". The figure is the word now; the stars and the scale stay beside it.
    expect(screen.getByText('خمسة')).toBeInTheDocument();
    expect(screen.queryByText('٥')).toBeNull();
    expect(screen.getByText('المتوسط من خمس نجوم')).toBeInTheDocument();
    expect(container.querySelector('.stat-tile .stat-stars')?.textContent).toBe('★★★★★');
    expect(screen.getByText(/خمسة من خمس/)).toBeInTheDocument();
    // The doctor's name carries one «د.» in the review's line, not two.
    expect(screen.getByText(/^د\. مني حسن سعد ·/)).toBeInTheDocument();
    expect(screen.queryByText(/د\. د\./)).toBeNull();
  });

  it('says plainly that there is nothing yet instead of showing an empty list', async () => {
    const { call } = fakeCall({ 'GET /organizations/o1/reviews': { data: { count: 0, average: null, doctors: [], items: [] } } });
    render(<ClinicReviewsPanel call={call} organizationId="o1" />);
    expect(await screen.findByText(/لسه مفيش تقييمات/)).toBeInTheDocument();
  });
});
