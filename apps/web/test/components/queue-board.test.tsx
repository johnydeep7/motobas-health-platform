import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import QueueBoard from '../../app/_components/QueueBoard';

/**
 * الشاشة اللي على باب العيادة: قايمة واحدة يقراها الاستقبال والمريض. المهم فيها إنها بتقول «مقفول» لما العيادة مش
 * شغالة بطابور (بدل قايمة فاضية)، وبتعرض الدور الحالي والمستنيين لما تكون شغالة، وبتقول إن القراءة فشلت بدل ما تسكت.
 */
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const board = {
  enabled: true,
  branch: { id: 'b1', name: 'الفرع الرئيسي', organizationName: 'عيادة النور' },
  now: { position: 1, label: 'محمد ع.', startsAt: '2026-12-27T08:00:00.000Z' },
  waiting: 1,
  list: [
    { position: 1, label: 'محمد ع.', startsAt: '2026-12-27T08:00:00.000Z', state: 'NOW' },
    { position: 2, label: 'سارة إ.', startsAt: '2026-12-27T08:30:00.000Z', state: 'WAITING' },
  ],
  updatedAt: '2026-12-27T08:05:00.000Z',
};

describe('the wall screen', () => {
  it('says the clinic does not run a queue instead of an empty list', async () => {
    fetchMock.mockResolvedValue(json({ enabled: false, branch: board.branch, now: null, waiting: 0, list: [], updatedAt: '' }));
    render(<QueueBoard branchId="b1" mode="screen" />);

    expect(await screen.findByText(/العيادة دي مش شغالة بالطابور الحي/)).toBeInTheDocument();
    expect(screen.queryByText('محمد ع.')).toBeNull();
  });

  it('shows who is being seen and who is waiting, with short names only', async () => {
    fetchMock.mockResolvedValue(json(board));
    render(<QueueBoard branchId="b1" mode="screen" />);

    expect(await screen.findByText('محمد ع.')).toBeInTheDocument();
    expect(screen.getByText('سارة إ.')).toBeInTheDocument();
    expect(screen.getByText('١')).toBeInTheDocument();
    expect(screen.getByText(/في الانتظار/)).toBeInTheDocument();
  });

  it('marks the patient’s own turn when this phone made the booking', async () => {
    fetchMock.mockResolvedValue(json(board));
    render(<QueueBoard branchId="b1" mode="patient" ownPosition={2} />);

    expect(await screen.findByText(/دورك في القايمة رقم ٢/)).toBeInTheDocument();
  });

  it('says the list could not be read, and says nothing about the clinic', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as unknown as Response);
    render(<QueueBoard branchId="b1" mode="screen" />);

    expect(await screen.findByText(/مقدرناش نجيب القايمة/)).toBeInTheDocument();
  });

  it('reads the queue from the branch it was given', async () => {
    fetchMock.mockResolvedValue(json(board));
    render(<QueueBoard branchId="branch-9" mode="screen" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/bookings/queue/branch-9'), expect.anything()));
  });
});
