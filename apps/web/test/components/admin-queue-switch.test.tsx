import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueueSwitch } from '../../app/admin/manage/tabs/OrgsTab';
import { mockFetch } from '../helpers/fetch';

// «الطابور الحي» في تبويب المنشآت: مفتاح واحد لكل عيادة، والضغطة بتروح على النقطة اللي بتحفظه، والسطر تحتها بيقول
// إيه اللي بيحصل دلوقتي. المفتاح العام (LIVE_QUEUE) أعلى منه، عشان كده الرسالة بتقول له يتأكد منه كمان.
vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  isFeatured: false,
  queueEnabled: false,
  branches: [],
  memberships: [],
  _count: { memberships: 0 },
  ...over,
});

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, path: string) => {
  const call = calls.find((c) => c.init?.method === method && c.url.endsWith(path));
  return call ? JSON.parse(String(call.init?.body ?? '{}')) : null;
};

describe('the queue switch on one facility', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the queue for a clinic the owner has not opened it for', async () => {
    const { calls } = mockFetch();
    const reload = vi.fn();
    const setMsg = vi.fn();
    render(<QueueSwitch org={org() as unknown as never} reload={reload} setMsg={setMsg} />);

    expect(screen.getByRole('button', { name: 'مقفول' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'مقفول' }));

    await waitFor(() => expect(sent(calls, 'PATCH', '/manage/organizations/o1/queue')).toEqual({ enabled: true }));
    expect(setMsg).toHaveBeenCalledWith(expect.stringContaining('اتفتح الطابور الحي'));
    expect(reload).toHaveBeenCalled();
  });

  it('closes it again, and says the screen will stop showing any names', async () => {
    const { calls } = mockFetch();
    const reload = vi.fn();
    const setMsg = vi.fn();
    render(<QueueSwitch org={org({ queueEnabled: true }) as unknown as never} reload={reload} setMsg={setMsg} />);

    fireEvent.click(screen.getByRole('button', { name: 'مفتوح للعيادة دي' }));

    await waitFor(() => expect(sent(calls, 'PATCH', '/manage/organizations/o1/queue')).toEqual({ enabled: false }));
    expect(setMsg).toHaveBeenCalledWith(expect.stringContaining('اتقفل الطابور الحي'));
  });

  it('tells the owner the save failed instead of flipping the button on its own', async () => {
    mockFetch((url) => (url.includes('/queue') ? { status: 500, body: { message: 'حصلت مشكلة' } } : undefined));
    const reload = vi.fn();
    const setMsg = vi.fn();
    render(<QueueSwitch org={org() as unknown as never} reload={reload} setMsg={setMsg} />);

    fireEvent.click(screen.getByRole('button', { name: 'مقفول' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(reload).not.toHaveBeenCalled();
  });
});
