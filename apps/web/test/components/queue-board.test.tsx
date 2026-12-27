import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import QueueBoard from '../../app/_components/QueueBoard';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const board = {
  // The clinic runs a queue: the read carries the two switches' answer with the list, and a clinic that has not opened
  // them answers `enabled: false` and no rows at all.
  enabled: true,
  branch: { id: 'b1', name: 'الفرع الرئيسي', organizationName: 'عيادة أمان' },
  now: { position: 1, label: 'محمد ع.', startsAt: '2026-12-21T08:00:00.000Z' },
  waiting: 1,
  list: [
    { position: 1, label: 'محمد ع.', startsAt: '2026-12-21T08:00:00.000Z', state: 'NOW' },
    { position: 2, label: 'سارة إ.', startsAt: '2026-12-21T09:00:00.000Z', state: 'WAITING' },
  ],
  updatedAt: '2026-12-21T08:05:00.000Z',
};

const mock = (payload: unknown, ok = true) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok, json: async () => payload })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('شاشة الانتظار', () => {
  it('shows the current turn and who is waiting', async () => {
    mock(board);
    render(<QueueBoard branchId="b1" mode="patient" />);
    await waitFor(() => expect(screen.getByText('محمد ع.')).toBeTruthy());
    expect(screen.getByText('الدور الحالي')).toBeTruthy();
    expect(screen.getByText('سارة إ.')).toBeTruthy();
    expect(screen.getByText('١ في الانتظار')).toBeTruthy();
  });

  it('never speaks to «you»: the same board hangs on a wall and opens from a printed code', async () => {
    mock(board);
    render(<QueueBoard branchId="b1" mode="patient" />);
    await waitFor(() => expect(screen.getByText('الدور الحالي')).toBeTruthy());
    expect(screen.queryByText(/دورك/)).toBeNull();
    expect(screen.queryByText(/قبلك/)).toBeNull();
  });

  it('says nobody is waiting instead of drawing an empty list', async () => {
    mock({ ...board, now: null, waiting: 0, list: [] });
    render(<QueueBoard branchId="b1" mode="screen" />);
    await waitFor(() => expect(screen.getByText('مفيش حد مستني دلوقتي.')).toBeTruthy());
  });

  it('tells the visitor when the list cannot be read, rather than showing an old one', async () => {
    mock({}, false);
    render(<QueueBoard branchId="b1" mode="patient" />);
    await waitFor(() => expect(screen.getByText(/مقدرناش نجيب القايمة/)).toBeTruthy());
  });

  it('says the clinic does not run a queue instead of an empty list that looks quiet', async () => {
    mock({ enabled: false, branch: board.branch, now: null, waiting: 0, list: [], updatedAt: '' });
    render(<QueueBoard branchId="b1" mode="screen" />);
    await waitFor(() => expect(screen.getByText(/العيادة دي مش شغالة بالطابور الحي/)).toBeTruthy());
    expect(screen.queryByText('محمد ع.')).toBeNull();
  });
});
