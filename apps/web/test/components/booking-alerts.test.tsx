import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import BookingAlerts from '../../app/_components/BookingAlerts';

/** A loader that answers the way the admin API does, and remembers what was asked. */
const loader = (body: unknown, ok = true) => {
  const asked: string[] = [];
  return {
    asked,
    api: async (path: string) => {
      asked.push(path);
      return { ok, status: ok ? 200 : 500, data: body };
    },
  };
};

const device = (extra: Record<string, unknown> = {}) => ({
  endpoint: 'https://push.example/abc',
  createdAt: '2026-12-13T00:00:00Z',
  lastSeenAt: '2026-12-13T00:00:00Z',
  lastAttemptAt: '2026-12-13T00:00:00Z',
  lastError: null,
  ...extra,
});

describe("the owner's booking alerts", () => {
  it('says so plainly when the server cannot send at all', async () => {
    const { api } = loader({ enabled: false, publicKey: null, devices: [] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(container.textContent).toContain('مش متظبط'));
  });

  it('reads the key from the server and says this browser cannot take alerts when it cannot', async () => {
    const { api, asked } = loader({ enabled: true, publicKey: 'BPublic', devices: [] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(asked).toContain('/push'));
    expect(container.textContent).toContain('مش بيدعم الإشعارات');
    expect(container.textContent).toContain('0');
  });

  it('shows a device whose last attempt failed instead of pretending it is fine', async () => {
    const { api } = loader({ enabled: true, publicKey: 'BPublic', devices: [device({ lastError: 'connect ECONNREFUSED' })] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(container.textContent).toContain('ECONNREFUSED'));
    expect(container.textContent).toContain('الأجهزة المسجّلة: 1');
  });
});
